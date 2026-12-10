import numpy as np
from sqlalchemy.orm import Session
from sklearn.ensemble import IsolationForest

# These are safe at top level because main.py sets sys.path before importing this file
from models import SymptomLog, AnomalyFlag

FEATURE_NAMES = ["mood", "sleep_hours", "stress_level", "energy_level"]


def _extract_valid_logs(logs: list) -> tuple[list, np.ndarray]:
    """Filter out symptom logs with NULL or non-finite feature values."""
    valid_logs = []
    rows = []
    for log in logs:
        raw = (log.mood, log.sleep_hours, log.stress_level, log.energy_level)
        if any(v is None or isinstance(v, bool) for v in raw):
            continue
        try:
            vals = [float(v) for v in raw]
        except (TypeError, ValueError):
            continue
        if not all(np.isfinite(vals)):
            continue
        valid_logs.append(log)
        rows.append(vals)

    if not rows:
        return [], np.empty((0, len(FEATURE_NAMES)), dtype=float)
    return valid_logs, np.array(rows, dtype=float)


def detect_anomalies(user_id: int, db: Session) -> list:
    logs = (
        db.query(SymptomLog)
        .filter(SymptomLog.user_id == user_id)
        .order_by(SymptomLog.created_at.asc())
        .all()
    )

    valid_logs, features = _extract_valid_logs(logs)
    if len(valid_logs) < 7:
        return []

    means = features.mean(axis=0)
    stds = features.std(axis=0)

    if np.all(stds == 0):
        db.query(AnomalyFlag).filter(AnomalyFlag.user_id == user_id).delete(synchronize_session=False)
        db.commit()
        return []

    model = IsolationForest(contamination=0.15, random_state=42)
    predictions = model.fit_predict(features)
    scores = model.score_samples(features)

    safe_stds = np.where(stds > 0, stds, 1.0)

    new_flags = []
    anomalies = []
    for i, (pred, score) in enumerate(zip(predictions, scores)):
        if pred == -1:
            log = valid_logs[i]
            z_scores = np.where(stds > 0, np.abs((features[i] - means) / safe_stds), 0.0)
            worst_feature = FEATURE_NAMES[int(np.argmax(z_scores))]
            description = _make_description(worst_feature, features[i], means)

            new_flags.append(AnomalyFlag(
                user_id=user_id,
                feature=worst_feature,
                score=float(score),
                description=description
            ))

            anomalies.append({
                "date": str(log.created_at),
                "feature": worst_feature,
                "description": description,
                "score": round(float(score), 3)
            })

    # Replace previous flags for this user so rerunning analysis never creates duplicates
    db.query(AnomalyFlag).filter(AnomalyFlag.user_id == user_id).delete(synchronize_session=False)
    if new_flags:
        db.add_all(new_flags)
    db.commit()
    return anomalies


def _make_description(feature: str, values, means=None) -> str:
    mood, sleep, stress, energy = values
    if means is None:
        mean_map = {}
    else:
        mean_map = dict(zip(FEATURE_NAMES, means))

    mean = mean_map.get(feature)

    if feature == "mood":
        if mean is not None and mood > mean:
            return f"Mood rose to {int(round(mood))}/10 — significantly higher than your {mean:.1f}/10 average"
        if mean is not None and mood < mean:
            return f"Mood dropped to {int(round(mood))}/10 — significantly lower than your {mean:.1f}/10 average"
        return f"Mood was {int(round(mood))}/10 — outside your normal range"

    if feature == "sleep_hours":
        if mean is not None and sleep > mean:
            return f"Sleep rose to {sleep:.1f} hrs — significantly higher than your {mean:.1f}h average"
        if mean is not None and sleep < mean:
            return f"Sleep dropped to {sleep:.1f} hrs — significantly lower than your {mean:.1f}h average"
        return f"Sleep was {sleep:.1f} hrs — outside your normal range"

    if feature == "stress_level":
        if mean is not None and stress > mean:
            return f"Stress spiked to {int(round(stress))}/10 — significantly higher than your {mean:.1f}/10 average"
        if mean is not None and stress < mean:
            return f"Stress dropped to {int(round(stress))}/10 — significantly lower than your {mean:.1f}/10 average"
        return f"Stress was {int(round(stress))}/10 — outside your normal range"

    if feature == "energy_level":
        if mean is not None and energy > mean:
            return f"Energy rose to {int(round(energy))}/10 — significantly higher than your {mean:.1f}/10 average"
        if mean is not None and energy < mean:
            return f"Energy dropped to {int(round(energy))}/10 — significantly lower than your {mean:.1f}/10 average"
        return f"Energy was {int(round(energy))}/10 — outside your normal range"

    return "Unusual health pattern detected"


SEVERITY_KEYWORDS = {
    "severe": [
        "unbearable", "excruciating", "worst", "terrible", "awful",
        "can't function", "cannot function", "horrible", "agonizing"
    ],
    "moderate": [
        "bad", "difficult", "struggling", "painful", "worse", "exhausted",
        "tired", "drained", "can't sleep", "cannot sleep", "hurting"
    ],
    "mild": [
        "slight", "little", "minor", "okay", "manageable",
        "bit tired", "slightly", "somewhat"
    ]
}


def score_note_severity(note: str) -> dict:
    if not note or not note.strip():
        return {"level": "none", "score": 0, "keywords": []}

    note_lower = note.lower()

    for level in ["severe", "moderate", "mild"]:
        found = [kw for kw in SEVERITY_KEYWORDS[level] if kw in note_lower]
        if found:
            level_scores = {"severe": 3, "moderate": 2, "mild": 1}
            return {
                "level": level,
                "score": level_scores[level],
                "keywords": found
            }

    return {"level": "normal", "score": 0, "keywords": []}