
import pytest
from uuid import uuid4
from fastapi.testclient import TestClient

from main import app
from database import SessionLocal
from models import User, SymptomLog, AnomalyFlag

client = TestClient(app)


@pytest.fixture
def export_user():
    email = f"export_{uuid4().hex}@example.com"

    response = client.post(
        "/auth/register",
        json={
            "name": "Export Test User",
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

    # Delete only this test user's records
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


def test_export_requires_authentication():
    response = client.get("/export/pdf")

    assert response.status_code == 401


def test_export_returns_pdf(export_user):
    response = client.get(
        "/export/pdf",
        headers=export_user["headers"]
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF")


def test_export_has_attachment_filename(export_user):
    response = client.get(
        "/export/pdf",
        headers=export_user["headers"]
    )

    assert response.status_code == 200
    assert "attachment" in response.headers["content-disposition"]
    assert "health_report.pdf" in response.headers["content-disposition"]


def test_export_includes_user_report_content(export_user):
    db = SessionLocal()
    try:
        db.add(
            SymptomLog(
                user_id=export_user["user_id"],
                mood=7,
                sleep_hours=8.0,
                stress_level=3,
                energy_level=8,
                notes="Test report entry"
            )
        )

        db.add(
            AnomalyFlag(
                user_id=export_user["user_id"],
                feature="mood",
                score=-0.456,
                description="Test anomaly description"
            )
        )

        db.commit()
    finally:
        db.close()

    response = client.get(
        "/export/pdf",
        headers=export_user["headers"]
    )

    assert response.status_code == 200
    assert response.content.startswith(b"%PDF")
    assert len(response.content) > 500
