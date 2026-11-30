"""Exercise the delegated store against a disposable migrated PostgreSQL database."""

import time
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.enums.rol_usuario import RolUsuario
from app.main import app
from app.models.usuario import Usuario


def test_delegated_session_lifecycle():
    assert "sprint9" in settings.DATABASE_NAME or "test" in settings.DATABASE_NAME
    assert len(settings.AEGIS_SESSION_DELEGATE_SECRET) >= 32
    client = TestClient(app)
    path = "/aegis/v1/sessions"
    headers = {"Authorization": f"Bearer {settings.AEGIS_SESSION_DELEGATE_SECRET}"}
    key = "a" * 43
    now = int(time.time() * 1000)
    anonymous = {"key": key, "principal": None, "createdAt": now, "expiresAt": now + 60_000}

    assert client.post(f"{path}/open", json=anonymous).status_code == 403
    assert client.post(f"{path}/open", json=anonymous, headers={"Authorization": "Bearer wrong"}).status_code == 403
    assert client.post(f"{path}/open", json={**anonymous, "key": "bad"}, headers=headers).status_code == 422
    assert client.post(f"{path}/open", json=anonymous, headers=headers).status_code == 200
    response = client.post(f"{path}/validate", json={"key": key}, headers=headers)
    assert response.status_code == 200
    assert response.json() == {"principal": None, "createdAt": now, "expiresAt": now + 60_000}
    assert client.post(f"{path}/revoke", json={"key": key}, headers=headers).status_code == 200
    assert client.post(f"{path}/validate", json={"key": key}, headers=headers).json() is None

    with SessionLocal.begin() as db:
        user = Usuario(nombre="Sprint 9 user", username=f"sprint9-{uuid4().hex[:8]}",
                       password_hash=hash_password("sprint9-local-password"), rol=RolUsuario.ADMIN, activo=True)
        db.add(user)
        db.flush()
        user_id = user.id
        username = user.username

    principal = {"userId": str(user_id), "roles": ["admin"], "displayName": "Sprint 9 user"}
    credentials = {"username": username, "password": "sprint9-local-password"}
    assert client.post("/aegis/v1/session/login", json=credentials).status_code == 403
    assert client.post("/aegis/v1/session/login", json=credentials,
                       headers={"X-Aegis-Service": settings.AEGIS_SESSION_DELEGATE_SECRET}).status_code == 200
    auth_key = "b" * 43
    assert client.post(f"{path}/open", json={**anonymous, "key": auth_key,
                  "principal": {**principal, "roles": ["operador"]}}, headers=headers).status_code == 403
    assert client.post(f"{path}/open", json={**anonymous, "key": auth_key, "principal": principal}, headers=headers).status_code == 200
    validated = client.post(f"{path}/validate", json={"key": auth_key}, headers=headers).json()
    assert validated["principal"]["userId"] == str(user_id)
    assert validated["principal"]["roles"] == ["admin"]
    assert isinstance(validated["accessToken"], str)
    assert validated["accessToken"] not in str(client.cookies)
    assert client.post(f"{path}/revoke-user", json={"userId": str(user_id)}, headers=headers).json() == {"count": 1}
    assert client.post(f"{path}/validate", json={"key": auth_key}, headers=headers).json() is None

    expiring_key = "c" * 43
    assert client.post(f"{path}/open", json={**anonymous, "key": expiring_key}, headers=headers).status_code == 200
    assert client.post(f"{path}/purge", json={"now": now + 60_001}, headers=headers).json() == {"count": 1}
    assert client.post(f"{path}/validate", json={"key": expiring_key}, headers=headers).json() is None

    disabled_key = "d" * 43
    assert client.post(f"{path}/open", json={**anonymous, "key": disabled_key, "principal": principal}, headers=headers).status_code == 200
    with SessionLocal.begin() as db:
        db.execute(text("UPDATE usuarios SET activo = false WHERE id = :id"), {"id": user_id})
    assert client.post(f"{path}/validate", json={"key": disabled_key}, headers=headers).json() is None
