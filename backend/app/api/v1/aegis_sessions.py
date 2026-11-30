"""Server-to-server delegated sessions for the Sprint 9 Aegis host."""

import secrets
import time

import jwt
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text

from app.core.config import settings
from app.core.security import create_access_token, decode_access_token
from app.db.session import SessionLocal
from app.repositories.usuario_repository import UsuarioRepository

router = APIRouter(prefix="/aegis/v1/sessions", include_in_schema=False)


class StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Principal(StrictBody):
    userId: str = Field(pattern=r"^[1-9][0-9]*$", max_length=10)
    roles: list[str] | None = None
    displayName: str | None = None


class OpenBody(StrictBody):
    key: str = Field(min_length=43, max_length=43, pattern=r"^[A-Za-z0-9_-]{43}$")
    principal: Principal | None
    createdAt: int = Field(ge=0)
    expiresAt: int = Field(gt=0)


class KeyBody(StrictBody):
    key: str = Field(min_length=43, max_length=43, pattern=r"^[A-Za-z0-9_-]{43}$")


class UserBody(StrictBody):
    userId: str = Field(pattern=r"^[1-9][0-9]*$", max_length=10)


class PurgeBody(StrictBody):
    now: int = Field(ge=0)


def require_delegate(authorization: str | None) -> None:
    expected = settings.AEGIS_SESSION_DELEGATE_SECRET
    supplied = authorization[7:] if authorization and authorization.startswith("Bearer ") else ""
    if len(expected) < 32 or not secrets.compare_digest(supplied, expected):
        raise HTTPException(status_code=403, detail="Unavailable")


@router.post("/open")
def open_session(body: OpenBody, authorization: str | None = Header(default=None)):
    require_delegate(authorization)
    now = int(time.time() * 1000)
    if body.createdAt > now + 60_000 or body.expiresAt <= now or body.expiresAt - body.createdAt > 8 * 60 * 60_000:
        raise HTTPException(status_code=400, detail="Invalid session lifetime")
    with SessionLocal.begin() as db:
        user_id = int(body.principal.userId) if body.principal else None
        token = None
        if user_id is not None:
            user = UsuarioRepository(db).get_by_id(user_id)
            if not user or not user.activo or body.principal.roles != [user.rol.value.lower()]:
                raise HTTPException(status_code=403, detail="Unavailable")
            token = create_access_token(str(user.id), user.rol.value, 8 * 60)
        db.execute(text("""INSERT INTO aegis_sessions
            (key, user_id, access_token, created_at_ms, expires_at_ms)
            VALUES (:key, :user_id, :token, :created, :expires)"""),
            {"key": body.key, "user_id": user_id, "token": token,
             "created": body.createdAt, "expires": body.expiresAt})
    return {"ok": True}


@router.post("/validate")
def validate_session(body: KeyBody, authorization: str | None = Header(default=None)):
    require_delegate(authorization)
    with SessionLocal.begin() as db:
        row = db.execute(text("""SELECT user_id, access_token, created_at_ms, expires_at_ms
            FROM aegis_sessions WHERE key = :key"""), {"key": body.key}).mappings().first()
        if not row:
            return None
        now = int(time.time() * 1000)
        if row["expires_at_ms"] <= now:
            db.execute(text("DELETE FROM aegis_sessions WHERE key = :key"), {"key": body.key})
            return None
        if row["user_id"] is None:
            return {"principal": None, "createdAt": row["created_at_ms"], "expiresAt": row["expires_at_ms"]}
        user = UsuarioRepository(db).get_by_id(row["user_id"])
        try:
            payload = decode_access_token(row["access_token"] or "")
            valid = payload.get("sub") == str(user.id) and payload.get("rol") == user.rol.value if user else False
        except jwt.PyJWTError:
            valid = False
        if not user or not user.activo or not valid:
            db.execute(text("DELETE FROM aegis_sessions WHERE key = :key"), {"key": body.key})
            return None
        return {"principal": {"userId": str(user.id), "roles": [user.rol.value.lower()],
                              "displayName": user.nombre},
                "createdAt": row["created_at_ms"], "expiresAt": row["expires_at_ms"],
                "accessToken": row["access_token"]}


@router.post("/revoke")
def revoke_session(body: KeyBody, authorization: str | None = Header(default=None)):
    require_delegate(authorization)
    with SessionLocal.begin() as db:
        db.execute(text("DELETE FROM aegis_sessions WHERE key = :key"), {"key": body.key})
    return {"ok": True}


@router.post("/revoke-user")
def revoke_user(body: UserBody, authorization: str | None = Header(default=None)):
    require_delegate(authorization)
    with SessionLocal.begin() as db:
        result = db.execute(text("DELETE FROM aegis_sessions WHERE user_id = :user_id"),
                            {"user_id": int(body.userId)})
    return {"count": result.rowcount}


@router.post("/purge")
def purge_sessions(body: PurgeBody, authorization: str | None = Header(default=None)):
    require_delegate(authorization)
    with SessionLocal.begin() as db:
        result = db.execute(text("DELETE FROM aegis_sessions WHERE expires_at_ms <= :now"),
                            {"now": body.now})
    return {"count": result.rowcount}
