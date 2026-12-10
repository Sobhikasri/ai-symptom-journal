
import os
import json
import httpx
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from pydantic import BaseModel

from auth import get_current_user, get_db
from models import User, SymptomLog, Vital, AnomalyFlag

router = APIRouter(prefix="/chat", tags=["AI Assistant"])

# Groq API Configuration
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_MODEL = "openai/gpt-oss-120b"  # Fast, free, and good for health analysis
# Other Groq models you can use:
# - "llama3-70b-8192" (most capable)
# - "llama3-8b-8192" (fastest)
# - "gemma2-9b-it" (Google's model)


class ChatRequest(BaseModel):
    message: str


def build_health_context(user: User, db: Session) -> str:
    """
    Retrieve the user's real data from MySQL and format it
    into a structured text block that the AI can reason over.
    This is the 'Retrieval' part of RAG.
    """

    # Fetch last 30 symptom logs
    logs = (
        db.query(SymptomLog)
        .filter(SymptomLog.user_id == user.id)
        .order_by(SymptomLog.created_at.desc())
        .limit(30)
        .all()
    )

    # Fetch last 10 vitals
    vitals = (
        db.query(Vital)
        .filter(Vital.user_id == user.id)
        .order_by(Vital.recorded_at.desc())
        .limit(10)
        .all()
    )

    # Fetch anomaly flags
    flags = (
        db.query(AnomalyFlag)
        .filter(AnomalyFlag.user_id == user.id)
        .order_by(AnomalyFlag.flagged_at.desc())
        .limit(10)
        .all()
    )

    # Build symptom log summary
    log_lines = []
    for log in reversed(logs):
        date = log.created_at.strftime("%Y-%m-%d") if log.created_at else "unknown"
        note_part = f' | Notes: "{log.notes}"' if log.notes else ""
        log_lines.append(
            f"  {date}: mood={log.mood}/10, sleep={log.sleep_hours}h, "
            f"stress={log.stress_level}/10, energy={log.energy_level}/10{note_part}"
        )

    # Build vitals summary
    vital_lines = []
    for v in reversed(vitals):
        date = v.recorded_at.strftime("%Y-%m-%d") if v.recorded_at else "unknown"
        vital_lines.append(
            f"  {date}: HR={v.heart_rate}bpm, BP={v.blood_pressure_sys}/{v.blood_pressure_dia}mmHg, "
            f"weight={v.weight}kg"
        )

    # Build anomaly flags summary
    flag_lines = []
    for f in flags:
        date = f.flagged_at.strftime("%Y-%m-%d") if f.flagged_at else "unknown"
        flag_lines.append(f"  {date}: [{f.feature}] {f.description} (score: {f.score:.3f})")

    # Compute averages using only available values
    if logs:
        def calculate_average(values):
            valid_values = [v for v in values if v is not None]
            if not valid_values:
                return "N/A"
            return f"{sum(valid_values) / len(valid_values):.1f}"

        avg_mood = calculate_average([log.mood for log in logs])
        avg_sleep = calculate_average([log.sleep_hours for log in logs])
        avg_stress = calculate_average([log.stress_level for log in logs])
        avg_energy = calculate_average([log.energy_level for log in logs])

        averages = (
            f"  Avg mood: {avg_mood}/10 | Avg sleep: {avg_sleep}h | "
            f"Avg stress: {avg_stress}/10 | Avg energy: {avg_energy}/10"
        )
    else:
        averages = "  No entries yet."

    context = f"""
PATIENT: {user.name}
TOTAL ENTRIES: {len(logs)} symptom logs, {len(vitals)} vital readings

=== OVERALL AVERAGES (across all entries) ===
{averages}

=== SYMPTOM LOG HISTORY (chronological, last {len(logs)} entries) ===
{chr(10).join(log_lines) if log_lines else "  No symptom logs found."}

=== VITALS HISTORY (last {len(vitals)} readings) ===
{chr(10).join(vital_lines) if vital_lines else "  No vitals recorded."}

=== ML-DETECTED ANOMALY FLAGS ===
{chr(10).join(flag_lines) if flag_lines else "  No anomalies detected yet."}
""".strip()

    return context


def build_system_prompt(health_context: str) -> str:
    """
    Combine the persona instructions with the retrieved health data.
    This is the 'Augmented Generation' part of RAG.
    """
    return f"""You are a personal health assistant integrated into a symptom tracking app.
You have access to the user's real health data shown below.
Your role is to help them understand their health patterns, spot concerning trends,
and offer supportive, evidence-based guidance.

IMPORTANT RULES:
- Always refer to the actual data provided. Don't make up numbers.
- Be warm, supportive, and clear — not clinical or alarming.
- If you spot a concerning trend, mention it gently and suggest they speak with a doctor.
- You are NOT a medical professional. Never diagnose. Always recommend professional consultation for serious concerns.
- Keep responses concise and actionable. Use bullet points when listing observations.
- If the user asks about something outside their health data, answer helpfully but stay health-focused.

=== USER'S HEALTH DATA ===
{health_context}
=== END OF HEALTH DATA ===

Respond to the user's question using this data as your primary reference."""


@router.post("/stream")
async def chat_stream(
    request: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Streaming RAG chat endpoint using Groq API (lightning fast!)
    """

    health_context = build_health_context(current_user, db)
    system_prompt = build_system_prompt(health_context)

    # Check if API key is configured
    if not GROQ_API_KEY:
        async def error_stream():
            yield f"data: {json.dumps({'error': 'Groq API key not configured. Please add GROQ_API_KEY to .env file'})}\n\n"
            yield f"data: {json.dumps({'done': True})}\n\n"

        return StreamingResponse(error_stream(), media_type="text/event-stream")

    async def event_stream():
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                # Groq uses OpenAI-compatible API
                async with client.stream(
                    "POST",
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {GROQ_API_KEY}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": GROQ_MODEL,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": request.message}
                        ],
                        "stream": True,
                        "max_tokens": 1024,
                        "temperature": 0.7,
                    },
                ) as response:
                    # Check if response is successful
                    if response.status_code != 200:
                        error_text = await response.aread()
                        decoded_err = error_text.decode("utf-8", errors="replace")
                        yield f"data: {json.dumps({'error': f'Groq API error {response.status_code}: {decoded_err}'})}\n\n"
                        yield f"data: {json.dumps({'done': True})}\n\n"
                        return

                    # Process the streaming response
                    async for line in response.aiter_lines():
                        if not line:
                            continue

                        if line.startswith("data: "):
                            data = line[6:].strip()  # Remove "data: " prefix

                            if data == "[DONE]":
                                break

                            try:
                                chunk = json.loads(data)
                                if not isinstance(chunk, dict):
                                    continue
                                choices = chunk.get("choices")
                                if not isinstance(choices, list) or not choices:
                                    continue
                                first_choice = choices[0] if isinstance(choices[0], dict) else {}
                                delta = first_choice.get("delta") or {}
                                if not isinstance(delta, dict):
                                    continue
                                content = delta.get("content")

                                if isinstance(content, str) and content:
                                    yield f"data: {json.dumps({'text': content})}\n\n"

                            except json.JSONDecodeError:
                                continue

            # Signal completion
            yield f"data: {json.dumps({'done': True})}\n\n"

        except httpx.TimeoutException:
            yield f"data: {json.dumps({'error': 'Request timeout. Please try again.'})}\n\n"
            yield f"data: {json.dumps({'done': True})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
            yield f"data: {json.dumps({'done': True})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# Test endpoint to verify Groq API connection
@router.get("/test")
async def test_groq():
    """Test endpoint to verify Groq API connection"""
    if not GROQ_API_KEY:
        return {"status": "error", "message": "GROQ_API_KEY not configured in .env"}

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {GROQ_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": GROQ_MODEL,
                    "messages": [
                        {"role": "user", "content": "Say 'API is working!'"}
                    ],
                    "max_tokens": 50,
                },
            )

            if response.status_code == 200:
                return {"status": "success", "message": "Groq API is configured and working!"}
            else:
                return {"status": "error", "message": f"API returned {response.status_code}: {response.text}"}
    except Exception as e:
        return {"status": "error", "message": str(e)}
