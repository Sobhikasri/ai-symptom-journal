from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from database import  engine, Base
from models import SymptomLog, Vital, AnomalyFlag, User
from schemas import SymptomCreate, VitalCreate
from auth import router as auth_router, get_current_user, get_db
from chat import router as chat_router
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from ml.analyzer import detect_anomalies, score_note_severity

from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

import io

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Symptom Journal API", version="1.0")

allowed_origins = ["http://localhost:5173"]

frontend_url = os.getenv("FRONTEND_URL")
if frontend_url:
    allowed_origins.append(frontend_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, tags=["Auth"])

app.include_router(chat_router)


@app.get("/")
def home():
    return {"message": "Symptom Journal API is running"}


# ── SYMPTOM ENDPOINTS ──────────────────────────────────────────────────────────

@app.post("/log", tags=["Symptoms"])
def log_symptom(
    data: SymptomCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    severity = score_note_severity(data.notes or "")

    entry = SymptomLog(
        user_id=current_user.id,
        mood=data.mood,
        sleep_hours=data.sleep_hours,
        stress_level=data.stress_level,
        energy_level=data.energy_level,
        notes=data.notes
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)

    return {
        "message": "Symptom saved",
        "id": entry.id,
        "note_severity": severity
    }


@app.get("/history", tags=["Symptoms"])
def get_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    logs = (
        db.query(SymptomLog)
        .filter(SymptomLog.user_id == current_user.id)
        .order_by(SymptomLog.created_at.desc(), SymptomLog.id.desc())
        .limit(30)
        .all()
    )
    return [
        {
            "id": log.id,
            "mood": log.mood,
            "sleep_hours": log.sleep_hours,
            "stress_level": log.stress_level,
            "energy_level": log.energy_level,
            "notes": log.notes,
            "created_at": str(log.created_at)
        }
        for log in reversed(logs)
    ]


# ── VITALS ENDPOINT ────────────────────────────────────────────────────────────

@app.post("/vitals", tags=["Vitals"])
def log_vitals(
    data: VitalCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    vital = Vital(user_id=current_user.id, **data.model_dump())
    db.add(vital)
    db.commit()
    db.refresh(vital)
    return {"message": "Vitals saved", "id": vital.id}


# ── ML ENDPOINTS ───────────────────────────────────────────────────────────────

@app.post("/analyze", tags=["ML"])
def run_analysis(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    valid_log_count = (
        db.query(SymptomLog)
        .filter(
            SymptomLog.user_id == current_user.id,
            SymptomLog.mood.isnot(None),
            SymptomLog.sleep_hours.isnot(None),
            SymptomLog.stress_level.isnot(None),
            SymptomLog.energy_level.isnot(None),
        )
        .count()
    )
    if valid_log_count < 7:
        return {"anomalies_found": 0,
                "message": "Need at least 7 entries to analyze",
                "details": []}

    result = detect_anomalies(current_user.id, db)
    return {
        "anomalies_found": len(result),
        "message": "Analysis complete — no anomalies found" if len(result) == 0
                   else "Analysis complete",
        "details": result
    }


@app.get("/flags", tags=["ML"])
def get_flags(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    flags = (
        db.query(AnomalyFlag)
        .filter(AnomalyFlag.user_id == current_user.id)
        .order_by(AnomalyFlag.flagged_at.desc())
        .limit(10)
        .all()
    )
    return [
        {
            "feature": f.feature,
            "score": round(f.score, 3),
            "description": f.description,
            "flagged_at": str(f.flagged_at)
        }
        for f in flags
    ]


# ── PDF EXPORT (ReportLab) ─────────────────────────────────────────────────────

@app.get("/export/pdf", tags=["Export"])
def export_pdf(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # FIX: actually fetch logs and flags from DB
    logs = (
        db.query(SymptomLog)
        .filter(SymptomLog.user_id == current_user.id)
        .order_by(SymptomLog.created_at.desc())
        .limit(30)
        .all()
    )
    flags = (
        db.query(AnomalyFlag)
        .filter(AnomalyFlag.user_id == current_user.id)
        .order_by(AnomalyFlag.flagged_at.desc())
        .all()
    )

    buffer = io.BytesIO()
    p = canvas.Canvas(buffer, pagesize=letter)
    width, height = letter  # 612 x 792 points

    # ── Header ──────────────────────────────────────────────────────────────
    p.setFillColorRGB(0.11, 0.62, 0.46)   # #1D9E75
    p.setFont("Helvetica-Bold", 20)
    p.drawString(50, height - 60, "Health Report")

    p.setFillColorRGB(0.4, 0.4, 0.4)
    p.setFont("Helvetica", 11)
    p.drawString(50, height - 85, f"Patient: {current_user.name}   |   Email: {current_user.email}")

    # ── Symptom log table ────────────────────────────────────────────────────
    p.setFillColorRGB(0.2, 0.2, 0.2)
    p.setFont("Helvetica-Bold", 13)
    p.drawString(50, height - 120, "Symptom Log (last 30 entries)")

    # Table header
    p.setFillColorRGB(0.96, 0.96, 0.96)
    p.rect(50, height - 145, width - 100, 20, fill=1, stroke=0)

    p.setFillColorRGB(0.2, 0.2, 0.2)
    p.setFont("Helvetica-Bold", 10)
    cols = [50, 150, 220, 295, 365, 435]
    headers = ["Date", "Mood", "Sleep", "Stress", "Energy", "Notes"]
    for col, header in zip(cols, headers):
        p.drawString(col, height - 140, header)

    # Table rows
    p.setFont("Helvetica", 9)
    y = height - 162
    for log in logs:
        if y < 100:   # Start new page if running out of space
            p.showPage()
            y = height - 60
            p.setFont("Helvetica", 9)

        date_str = log.created_at.strftime('%d %b %Y') if log.created_at else '—'
        notes_short = (log.notes[:25] + '…') if log.notes and len(log.notes) > 25 else (log.notes or '—')

        def _fmt(val, suffix=""):
          return f"{val}{suffix}" if val is not None else "—"
        
        row_data = [
         date_str,
         _fmt(log.mood, "/10"),
         _fmt(log.sleep_hours, "h"),
         _fmt(log.stress_level, "/10"),
         _fmt(log.energy_level, "/10"),
        notes_short
        ]
        for col, cell in zip(cols, row_data):
            p.drawString(col, y, str(cell))

        # Light divider line
        p.setStrokeColorRGB(0.9, 0.9, 0.9)
        p.line(50, y - 4, width - 50, y - 4)
        y -= 18

    # ── Anomaly flags section ────────────────────────────────────────────────
    y -= 20
    if y < 150:
        p.showPage()
        y = height - 60

    p.setFillColorRGB(0.2, 0.2, 0.2)
    p.setFont("Helvetica-Bold", 13)
    p.drawString(50, y, "Anomaly Flags")
    y -= 20

    if flags:
        for f in flags:
            if y < 80:
                p.showPage()
                y = height - 60

            # Orange left border effect
            p.setFillColorRGB(0.85, 0.35, 0.19)   # #D85A30
            p.rect(50, y - 6, 3, 16, fill=1, stroke=0)

            p.setFillColorRGB(0.85, 0.35, 0.19)
            p.setFont("Helvetica-Bold", 10)
            p.drawString(60, y + 4, f.feature.replace('_', ' ').title())

            p.setFillColorRGB(0.33, 0.33, 0.33)
            p.setFont("Helvetica", 9)
            p.drawString(60, y - 8, f.description)

            p.setFillColorRGB(0.6, 0.6, 0.6)
            p.setFont("Helvetica", 8)
            p.drawString(60, y - 20, str(f.flagged_at))
            y -= 40
    else:
        p.setFont("Helvetica-Oblique", 10)
        p.setFillColorRGB(0.6, 0.6, 0.6)
        p.drawString(60, y, "No anomalies detected yet.")

    p.save()
    buffer.seek(0)

    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=health_report.pdf"}
    )