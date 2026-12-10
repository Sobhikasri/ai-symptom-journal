
import pytest
from uuid import uuid4
from fastapi.testclient import TestClient

from main import app
from database import SessionLocal
from models import User

client = TestClient(app)


@pytest.fixture
def authenticated_user():
    email = f"symptom_{uuid4().hex}@example.com"
    password = "TestPassword123"

    response = client.post(
        "/auth/register",
        json={
            "name": "Symptom Test User",
            "email": email,
            "password": password
        }
    )

    assert response.status_code == 200

    token = response.json()["access_token"]

    yield {
        "headers": {"Authorization": f"Bearer {token}"}
    }

    # Clean up only the temporary test user
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).first()
        if user:
            db.delete(user)
            db.commit()
    finally:
        db.close()


def test_create_symptom(authenticated_user):
    response = client.post(
        "/log",
        json={
            "mood": 7,
            "sleep_hours": 7.5,
            "stress_level": 4,
            "energy_level": 8,
            "notes": "Feeling good today"
        },
        headers=authenticated_user["headers"]
    )

    assert response.status_code == 200
    assert response.json()["message"] == "Symptom saved"
    assert "id" in response.json()


def test_create_symptom_without_authentication():
    response = client.post(
        "/log",
        json={
            "mood": 7,
            "sleep_hours": 7.5,
            "stress_level": 4,
            "energy_level": 8,
            "notes": "Test entry"
        }
    )

    assert response.status_code == 401


def test_get_symptom_history(authenticated_user):
    client.post(
        "/log",
        json={
            "mood": 8,
            "sleep_hours": 8,
            "stress_level": 2,
            "energy_level": 9,
            "notes": "Good day"
        },
        headers=authenticated_user["headers"]
    )

    response = client.get(
        "/history",
        headers=authenticated_user["headers"]
    )

    assert response.status_code == 200
    assert isinstance(response.json(), list)
    assert len(response.json()) >= 1


def test_get_history_without_authentication():
    response = client.get("/history")

    assert response.status_code == 401
