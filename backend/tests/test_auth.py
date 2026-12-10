
import pytest
from uuid import uuid4
from fastapi.testclient import TestClient

from main import app
from database import SessionLocal
from models import User

client = TestClient(app)


@pytest.fixture
def test_user():
    email = f"pytest_{uuid4().hex}@example.com"
    password = "TestPassword123"

    response = client.post(
        "/auth/register",
        json={
            "name": "Pytest User",
            "email": email,
            "password": password
        }
    )

    assert response.status_code == 200

    yield {
        "email": email,
        "password": password,
        "response": response
    }

    # Remove only the user created by this test
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).first()
        if user:
            db.delete(user)
            db.commit()
    finally:
        db.close()


def test_register_success(test_user):
    data = test_user["response"].json()

    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["name"] == "Pytest User"


def test_duplicate_registration(test_user):
    response = client.post(
        "/auth/register",
        json={
            "name": "Pytest User",
            "email": test_user["email"],
            "password": test_user["password"]
        }
    )

    assert response.status_code == 400


def test_login_success(test_user):
    response = client.post(
        "/auth/login",
        data={
            "username": test_user["email"],
            "password": test_user["password"]
        }
    )

    assert response.status_code == 200
    assert "access_token" in response.json()


def test_login_invalid_password(test_user):
    response = client.post(
        "/auth/login",
        data={
            "username": test_user["email"],
            "password": "WrongPassword123"
        }
    )

    assert response.status_code == 400
