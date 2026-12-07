from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.auth_dependencies import get_current_user
from app.repositories.guia_repository import GuiaRepository
from app.db.dependencies import get_db
from app.repositories.liquidacion_repository import LiquidacionRepository
from app.services.liquidacion_service import LiquidacionService
from app.services.pdf_service import generar_pdf_liquidacion
from app.repositories.cobranza_repository import CobranzaRepository
from app.schemas.liquidacion_schema import (
    LiquidacionCreate,
    LiquidacionUpdate,
    LiquidacionResponse,
    LiquidacionListResponse,
    GuiaParaLiquidarResponse,
)


router = APIRouter(
    prefix="/liquidaciones",
    tags=["Liquidaciones"],
    dependencies=[Depends(get_current_user)],
)


# ==========================
# Dependencies
# ==========================

def get_liquidacion_service(
    db: Session = Depends(get_db)
):
    repository = LiquidacionRepository(db, autocommit=False)
    guia_repository = GuiaRepository(db, autocommit=False)
    cobranza_repository = CobranzaRepository(db, autocommit=False)

    return LiquidacionService(
        repository,
        guia_repository,
        cobranza_repository
    )
# ==========================
# GET - Listar liquidaciones
# ==========================

@router.get(
    "",
    response_model=list[LiquidacionListResponse]
)
def get_all(
    service: LiquidacionService = Depends(get_liquidacion_service)
):
    return service.get_all()


# ==========================
# GET - Guía para liquidar
# ==========================

@router.get(
    "/guia/{guia_id}",
    response_model=GuiaParaLiquidarResponse
)
def get_guia_para_liquidar(
    guia_id: int,
    service: LiquidacionService = Depends(get_liquidacion_service)
):
    try:
        return service.get_guia_para_liquidar(guia_id)

    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error)
        )


# ==========================
# GET - Liquidaciones por guía
# ==========================

@router.get(
    "/por-guia/{guia_id}",
    response_model=list[LiquidacionResponse]
)
def get_by_guia(
    guia_id: int,
    service: LiquidacionService = Depends(get_liquidacion_service)
):
    return service.get_by_guia_id(guia_id)


# ==========================
# GET - Liquidación por ID
# ==========================

@router.get(
    "/{liquidacion_id}",
    response_model=LiquidacionResponse
)
def get_by_id(
    liquidacion_id: int,
    service: LiquidacionService = Depends(get_liquidacion_service)
):
    try:
        return service.get_by_id(liquidacion_id)

    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error)
        )


# ==========================
# GET - PDF de la liquidación
# ==========================

@router.get("/{liquidacion_id}/pdf")
def get_pdf(
    liquidacion_id: int,
    db: Session = Depends(get_db),
    service: LiquidacionService = Depends(get_liquidacion_service),
):
    try:
        liquidacion = service.get_by_id(liquidacion_id)
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error)
        )

    cobranza = CobranzaRepository(db).get_by_liquidacion_id(liquidacion_id)
    pdf_bytes = generar_pdf_liquidacion(liquidacion, cobranza)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="liquidacion-{liquidacion.id}.pdf"'},
    )


# ==========================
# POST - Crear liquidación
# ==========================

@router.post(
    "",
    response_model=LiquidacionResponse,
    status_code=status.HTTP_201_CREATED
)
def create(
    liquidacion_data: LiquidacionCreate,
    db: Session = Depends(get_db),
    service: LiquidacionService = Depends(get_liquidacion_service)
):
    try:
        result = service.create(liquidacion_data)
        db.commit()
        return result

    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error)
        )


# ==========================
# PUT - Actualizar liquidación
# ==========================

@router.put(
    "/{liquidacion_id}",
    response_model=LiquidacionResponse
)
def update(
    liquidacion_id: int,
    liquidacion_data: LiquidacionUpdate,
    db: Session = Depends(get_db),
    service: LiquidacionService = Depends(get_liquidacion_service)
):
    try:
        result = service.update(
            liquidacion_id,
            liquidacion_data
        )
        db.commit()
        return result

    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error)
        )
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No se pudo guardar la liquidación: hay datos relacionados que impiden el cambio.",
        )


# ==========================
# PATCH - Anular liquidación
# ==========================

@router.patch(
    "/{liquidacion_id}/anular",
    response_model=LiquidacionResponse
)
def anular(
    liquidacion_id: int,
    db: Session = Depends(get_db),
    service: LiquidacionService = Depends(get_liquidacion_service)
):
    try:
        result = service.anular(liquidacion_id)
        db.commit()
        return result

    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error)
        )