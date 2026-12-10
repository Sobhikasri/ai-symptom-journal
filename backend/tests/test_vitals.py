
import pytest
from uuid import uuid4
from fastapi.testclient import TestClient

from main import app
from database import SessionLocal
from models import User

client = TestClient(app)


@pytest.fixture
def authenticated_user():
    email = f"vitals_{uuid4().hex}@example.com"
    password = "TestPassword123"

    response = client.post(
        "/auth/register",
        json={
            "name": "Vitals Test User",
            "email": email,
            "password": password
        }
    )

    assert response.status_code == 200

    token = response.json()["access_token"]

    yield {
        "headers": {"Authorization": f"Bearer {token}"}
    }

    # Delete only the temporary test user
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).first()
        if user:
            db.delete(user)
            db.commit()
    finally:
        db.close()


def test_create_vitals(authenticated_user):
    response = client.post(
        "/vitals",
        json={
            "heart_rate": 75,
            "blood_pressure_sys": 120,
            "blood_pressure_dia": 80,
            "weight": 65.5
        },
        headers=authenticated_user["headers"]
    )

    assert response.status_code == 200
    assert response.json()["message"] == "Vitals saved"
    assert "id" in response.json()


def test_create_vitals_without_authentication():
    response = client.post(
        "/vitals",
        json={
            "heart_rate": 75,
            "blood_pressure_sys": 120,
            "blood_pressure_dia": 80,
            "weight": 65.5
        }
    )

    assert response.status_code == 401


def test_invalid_heart_rate(authenticated_user):
    response = client.post(
        "/vitals",
        json={
            "heart_rate": 300,
            "blood_pressure_sys": 120,
            "blood_pressure_dia": 80,
            "weight": 65.5
        },
        headers=authenticated_user["headers"]
    )

    assert response.status_code == 422


def test_invalid_blood_pressure(authenticated_user):
    response = client.post(
        "/vitals",
        json={
            "heart_rate": 75,
            "blood_pressure_sys": 40,
            "blood_pressure_dia": 80,
            "weight": 65.5
        },
        headers=authenticated_user["headers"]
    )

    assert response.status_code == 422


def test_invalid_weight(authenticated_user):
    response = client.post(
        "/vitals",
        json={
            "heart_rate": 75,
            "blood_pressure_sys": 120,
            "blood_pressure_dia": 80,
            "weight": 600
        },
        headers=authenticated_user["headers"]
    )

    assert response.status_code == 422


def test_systolic_must_be_greater_than_diastolic(authenticated_user):
    response = client.post(
        "/vitals",
        json={
            "heart_rate": 75,
            "blood_pressure_sys": 80,
            "blood_pressure_dia": 120,
            "weight": 65.5
        },
        headers=authenticated_user["headers"]
    )

    assert response.status_code == 422
