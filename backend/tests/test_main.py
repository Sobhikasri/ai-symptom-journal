from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_api_is_running():
    response = client.get("/")
    assert response.status_code == 200


def test_history_requires_authentication():
    response = client.get("/history")
    assert response.status_code == 401
