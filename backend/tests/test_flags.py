
import pytest
from uuid import uuid4
from fastapi.testclient import TestClient

from main import app
from database import SessionLocal
from models import User, AnomalyFlag

client = TestClient(app)


@pytest.fixture
def flags_user():
    email = f"flags_{uuid4().hex}@example.com"

    response = client.post(
        "/auth/register",
        json={
            "name": "Flags Test User",
            "email": email,
            "password": "TestPassword123"
        }
    )

    assert response.status_code == 200

    user_id = response.json()["user_id"]
    token = response.json()["access_token"]

    yield {
        "user_id": user_id,
        "headers": {"Authorization": f"Bearer {token}"}
    }

    db = SessionLocal()
    try:
        db.query(AnomalyFlag).filter(
            AnomalyFlag.user_id == user_id
        ).delete(synchronize_session=False)

        db.query(User).filter(
            User.id == user_id
        ).delete(synchronize_session=False)

        db.commit()
    finally:
        db.close()


def test_flags_requires_authentication():
    response = client.get("/flags")

    assert response.status_code == 401


def test_get_flags_empty(flags_user):
    response = client.get(
        "/flags",
        headers=flags_user["headers"]
    )

    assert response.status_code == 200
    assert response.json() == []


def test_get_user_flags(flags_user):
    db = SessionLocal()
    try:
        db.add(
            AnomalyFlag(
                user_id=flags_user["user_id"],
                feature="mood",
                score=-0.45678,
                description="Mood dropped unusually"
            )
        )
        db.commit()
    finally:
        db.close()

    response = client.get(
        "/flags",
        headers=flags_user["headers"]
    )

    assert response.status_code == 200

    data = response.json()

    assert len(data) == 1
    assert data[0]["feature"] == "mood"
    assert data[0]["score"] == -0.457
    assert data[0]["description"] == "Mood dropped unusually"
    assert "flagged_at" in data[0]


def test_flags_returns_only_current_users_data(flags_user):
    other_email = f"other_{uuid4().hex}@example.com"

    other_response = client.post(
        "/auth/register",
        json={
            "name": "Other Test User",
            "email": other_email,
            "password": "TestPassword123"
        }
    )

    assert other_response.status_code == 200
    other_user_id = other_response.json()["user_id"]

    db = SessionLocal()
    try:
        db.add(
            AnomalyFlag(
                user_id=flags_user["user_id"],
                feature="mood",
                score=-0.5,
                description="Current user's flag"
            )
        )

        db.add(
            AnomalyFlag(
                user_id=other_user_id,
                feature="stress_level",
                score=-0.8,
                description="Other user's flag"
            )
        )

        db.commit()
    finally:
        db.close()

    try:
        response = client.get(
            "/flags",
            headers=flags_user["headers"]
        )

        data = response.json()

        assert response.status_code == 200
        assert len(data) == 1
        assert data[0]["description"] == "Current user's flag"
    finally:
        db = SessionLocal()
        try:
            db.query(AnomalyFlag).filter(
                AnomalyFlag.user_id == other_user_id
            ).delete(synchronize_session=False)

            db.query(User).filter(
                User.id == other_user_id
            ).delete(synchronize_session=False)

            db.commit()
        finally:
            db.close()


def test_flags_limit_to_ten_records(flags_user):
    db = SessionLocal()
    try:
        for i in range(12):
            db.add(
                AnomalyFlag(
                    user_id=flags_user["user_id"],
                    feature="mood",
                    score=-0.1 * i,
                    description=f"Test flag {i}"
                )
            )

        db.commit()
    finally:
        db.close()

    response = client.get(
        "/flags",
        headers=flags_user["headers"]
    )

    assert response.status_code == 200
    assert len(response.json()) == 10