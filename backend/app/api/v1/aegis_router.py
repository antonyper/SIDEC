import json
import secrets
from datetime import date
from typing import Any, Literal
from urllib.parse import quote

import jwt
from fastapi import APIRouter, Header, HTTPException, Query, Response
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.security import create_access_token, decode_access_token
from app.db.session import SessionLocal
from app.enums.rol_usuario import RolUsuario
from app.models.usuario import Usuario
from app.repositories.aegis_repository import AegisRepository
from app.repositories.usuario_repository import UsuarioRepository
from app.schemas.usuario_schema import LoginRequest
from app.services.aegis_flows_service import AegisFlowsService
from app.services.aegis_service import AegisService
from app.services.export_service import exportar_base_datos
from app.services.usuario_service import UsuarioService

router = APIRouter(prefix="/aegis/v1", tags=["Aegis pilot"], include_in_schema=False)


class EventRequest(BaseModel):
    eventId: str = Field(min_length=1, max_length=80)
    view: str = Field(max_length=80)
    stateVersion: str = Field(max_length=128)
    inputs: dict[str, Any] = Field(default_factory=dict)
    param: int | None = None


class SessionTokenRequest(BaseModel):
    userId: int = Field(gt=0)


def require_gateway_credential(credential: str | None) -> None:
    expected = settings.AEGIS_SERVICE_CREDENTIAL or settings.AEGIS_SESSION_DELEGATE_SECRET
    if not expected or not credential or not secrets.compare_digest(
        credential, expected
    ):
        raise HTTPException(status_code=403, detail="Unavailable")


def current_user(db, authorization: str | None) -> Usuario:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Unavailable")
    try:
        payload = decode_access_token(authorization[7:])
        user = UsuarioRepository(db).get_by_id(int(payload["sub"]))
    except (jwt.PyJWTError, ValueError, KeyError) as exc:
        raise HTTPException(status_code=401, detail="Unavailable") from exc
    if not user or not user.activo:
        raise HTTPException(status_code=401, detail="Unavailable")
    return user


@router.post("/session/login")
def login(data: LoginRequest, x_aegis_service: str | None = Header(default=None)):
    require_gateway_credential(x_aegis_service)
    with SessionLocal() as db:
        response = UsuarioService(UsuarioRepository(db)).login(data)
        return {"userId": response.usuario.id, "role": response.usuario.rol,
                "name": response.usuario.nombre,
                "accessToken": create_access_token(str(response.usuario.id), response.usuario.rol.value)}


@router.post("/session/token")
def session_token(data: SessionTokenRequest, x_aegis_service: str | None = Header(default=None)):
    require_gateway_credential(x_aegis_service)
    with SessionLocal() as db:
        user = UsuarioRepository(db).get_by_id(data.userId)
        if not user or not user.activo:
            raise HTTPException(status_code=401, detail="Unavailable")
        return {"accessToken": create_access_token(str(user.id), user.rol.value, 5)}


@router.get("/views/{view}")
def get_view(view: str, agency_id: int | None = None, collection_id: int | None = None,
             product_id: int | None = None,
             record_kind: Literal["guides", "liquidations", "inventory"] | None = None,
             record_id: int | None = Query(default=None, gt=0),
             movement_id: int | None = Query(default=None, gt=0),
             query: str = Query(default="", max_length=80), page: int = Query(default=1, ge=1),
             size: int = Query(default=20, ge=1, le=30),
             status: Literal["ALL", "PENDIENTE", "COBRADO", "ANULADA", "ACTIVO", "INACTIVO",
                             "EN_VENTA", "PENDIENTE_LIQUIDACION", "PARCIALMENTE_LIQUIDADA",
                             "LIQUIDADA"] = "ALL",
             sort: Literal["recent", "oldest", "pending-high", "pending-low"] = "recent",
             authorization: str | None = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Unavailable")
    with SessionLocal() as db:
        repository = AegisRepository(db)
        repository.snapshot()
        user = current_user(db, authorization)
        result = AegisService(repository).view(
            view, user, agency_id, collection_id, query, page, size, status, sort, product_id,
            record_kind, record_id, movement_id
        )
        if "code" in result:
            raise HTTPException(status_code=403 if result["code"] == "REFUSED" else 404, detail=result)
        return result


@router.get("/pdf/{kind}/{record_id}")
def get_pdf(kind: Literal["guides", "liquidations"], record_id: int,
            authorization: str | None = Header(default=None)):
    if not 0 < record_id <= 2147483647:
        raise HTTPException(status_code=404, detail="Unavailable")
    with SessionLocal() as db:
        repository = AegisRepository(db)
        repository.snapshot()
        user = current_user(db, authorization)
        document = AegisFlowsService(repository).pdf(kind, record_id, user)
        if document is None:
            raise HTTPException(status_code=404, detail="Unavailable")
        content, filename = document
        return Response(content, media_type="application/pdf", headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename, safe='')}",
            "Cache-Control": "private, no-store",
        })


@router.get("/export")
def export_database(authorization: str | None = Header(default=None)):
    with SessionLocal() as db:
        user = current_user(db, authorization)
        if user.rol != RolUsuario.ADMIN:
            raise HTTPException(status_code=403, detail="Unavailable")
        body = json.dumps(exportar_base_datos(db), ensure_ascii=False, indent=2)
        filename = f"sidec-export-{date.today().isoformat()}.json"
        return Response(
            content=body,
            media_type="application/json",
            headers={
                "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename, safe='')}",
                "Cache-Control": "private, no-store",
            },
        )


@router.post("/events/{event}")
def post_event(event: str, data: EventRequest,
               authorization: str | None = Header(default=None)):
    with SessionLocal.begin() as db:
        user = current_user(db, authorization)
        return AegisService(AegisRepository(db)).event(event, data, user)
