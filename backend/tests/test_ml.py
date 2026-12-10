
import pytest
import numpy as np
from uuid import uuid4
from types import SimpleNamespace

from fastapi.testclient import TestClient

from main import app
from database import SessionLocal
from models import User, SymptomLog, AnomalyFlag
from ml.analyzer import (
    detect_anomalies,
    score_note_severity,
    _extract_valid_logs,
)

client = TestClient(app)


@pytest.fixture
def ml_user():
    email = f"ml_{uuid4().hex}@example.com"

    response = client.post(
        "/auth/register",
        json={
            "name": "ML Test User",
            "email": email,
            "password": "TestPassword123"
        }
    )

    assert response.status_code == 200
    user_id = response.json()["user_id"]

    yield user_id

    # Clean up only this test user's records
    db = SessionLocal()
    try:
        db.query(AnomalyFlag).filter(
            AnomalyFlag.user_id == user_id
        ).delete(synchronize_session=False)

        db.query(SymptomLog).filter(
            SymptomLog.user_id == user_id
        ).delete(synchronize_session=False)

        db.query(User).filter(
            User.id == user_id
        ).delete(synchronize_session=False)

        db.commit()
    finally:
        db.close()


def add_logs(user_id, rows):
    db = SessionLocal()
    try:
        for mood, sleep, stress, energy in rows:
            db.add(
                SymptomLog(
                    user_id=user_id,
                    mood=mood,
                    sleep_hours=sleep,
                    stress_level=stress,
                    energy_level=energy
                )
            )
        db.commit()
    finally:
        db.close()


def test_empty_note_severity():
    result = score_note_severity("")

    assert result == {
        "level": "none",
        "score": 0,
        "keywords": []
    }


def test_severe_note_severity():
    result = score_note_severity("I have unbearable pain")

    assert result["level"] == "severe"
    assert result["score"] == 3
    assert "unbearable" in result["keywords"]


def test_severe_keyword_has_priority():
    result = score_note_severity("Slight discomfort but unbearable pain")

    assert result["level"] == "severe"
    assert result["score"] == 3


def test_extract_valid_logs_filters_invalid_values():
    logs = [
        SimpleNamespace(
            mood=5, sleep_hours=7, stress_level=4, energy_level=6
        ),
        SimpleNamespace(
            mood=None, sleep_hours=7, stress_level=4, energy_level=6
        ),
        SimpleNamespace(
            mood=5, sleep_hours=np.nan, stress_level=4, energy_level=6
        ),
        SimpleNamespace(
            mood=True, sleep_hours=7, stress_level=4, energy_level=6
        ),
    ]

    valid_logs, features = _extract_valid_logs(logs)

    assert len(valid_logs) == 1
    assert features.shape == (1, 4)


def test_analysis_requires_at_least_seven_valid_logs(ml_user):
    rows = [(5, 7, 4, 6)] * 6
    add_logs(ml_user, rows)

    db = SessionLocal()
    try:
        result = detect_anomalies(ml_user, db)
        assert result == []
    finally:
        db.close()


def test_analysis_clears_old_flags_when_all_values_are_constant(ml_user):
    db = SessionLocal()
    try:
        db.add(
            AnomalyFlag(
                user_id=ml_user,
                feature="mood",
                score=-0.5,
                description="Old test flag"
            )
        )
        db.commit()
    finally:
        db.close()

    add_logs(ml_user, [(5, 7, 4, 6)] * 7)

    db = SessionLocal()
    try:
        result = detect_anomalies(ml_user, db)

        remaining_flags = (
            db.query(AnomalyFlag)
            .filter(AnomalyFlag.user_id == ml_user)
            .count()
        )

        assert result == []
        assert remaining_flags == 0
    finally:
        db.close()


def test_analysis_detects_anomaly_and_replaces_old_flags(ml_user):
    # Ten usual entries and one unusual entry
    rows = [(5, 7, 4, 6)] * 10
    rows.append((1, 1, 10, 1))

    add_logs(ml_user, rows)

    db = SessionLocal()
    try:
        first_result = detect_anomalies(ml_user, db)

        assert len(first_result) >= 1

        for anomaly in first_result:
            assert anomaly["feature"] in [
                "mood",
                "sleep_hours",
                "stress_level",
                "energy_level"
            ]
            assert isinstance(anomaly["score"], float)
            assert anomaly["description"]

        first_flag_count = (
            db.query(AnomalyFlag)
            .filter(AnomalyFlag.user_id == ml_user)
            .count()
        )

        assert first_flag_count == len(first_result)

        # Run analysis again to verify duplicate flags are not created
        second_result = detect_anomalies(ml_user, db)

        second_flag_count = (
            db.query(AnomalyFlag)
            .filter(AnomalyFlag.user_id == ml_user)
            .count()
        )

        assert second_flag_count == len(second_result)
    finally:
        db.close()
