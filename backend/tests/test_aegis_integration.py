import os
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

if os.environ.get("AEGIS_INTEGRATION_TEST") != "1":
    pytest.skip("Run only against a disposable PostgreSQL database with AEGIS_INTEGRATION_TEST=1",
                allow_module_level=True)

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.db.session import SessionLocal
from app.enums.estado_cobranza import EstadoCobranza
from app.enums.rol_usuario import RolUsuario
from app.main import app
from app.models.agencia import Agencia
from app.models.cobranza import Cobranza
from app.models.detalle_guia import DetalleGuia
from app.models.detalle_liquidacion import DetalleLiquidacion
from app.models.guia import Guia
from app.models.liquidacion import Liquidacion
from app.models.movimiento_inventario import MovimientoInventario
from app.models.producto import Producto
from app.models.usuario import Usuario
from app.repositories.aegis_repository import AegisRepository


@pytest.fixture
def records():
    assert "pilot" in settings.DATABASE_NAME or "test" in settings.DATABASE_NAME
    assert settings.AEGIS_SERVICE_CREDENTIAL
    suffix = uuid4().hex[:8]
    with SessionLocal.begin() as db:
        admin = Usuario(nombre="Pilot admin", username=f"admin-{suffix}",
                        password_hash=hash_password("test-password"), rol=RolUsuario.ADMIN)
        operator = Usuario(nombre="Pilot operator", username=f"operator-{suffix}",
                           password_hash=hash_password("test-password"), rol=RolUsuario.OPERADOR)
        first = Agencia(codigo=f"P{suffix}A", nombre=f"Pilot A {suffix}")
        second = Agencia(codigo=f"P{suffix}B", nombre=f"Pilot B {suffix}")
        db.add_all([admin, operator, first, second])
        db.flush()
        db.execute(text("INSERT INTO aegis_agency_access(user_id, agency_id) VALUES (:user_id, :agency_id)"),
                   {"user_id": operator.id, "agency_id": first.id})
        collections = []
        for index, agency in enumerate((first, second)):
            guide = Guia(numero_guia=f"G{suffix[:6]}{index}", fecha=date.today(), agencia_id=agency.id)
            db.add(guide)
            db.flush()
            liquidation = Liquidacion(fecha=date.today(), guia_id=guide.id)
            db.add(liquidation)
            db.flush()
            collection = Cobranza(liquidacion_id=liquidation.id, monto=Decimal("125.00"),
                                  monto_pagado=Decimal("25.00"), monto_pendiente=Decimal("100.00"),
                                  estado=EstadoCobranza.PENDIENTE)
            db.add(collection)
            db.flush()
            collections.append(collection.id)
        return admin.id, operator.id, first.id, second.id, collections


def headers(user_id):
    return {"X-Aegis-Service": settings.AEGIS_SERVICE_CREDENTIAL,
            "Authorization": f"Bearer {create_access_token(str(user_id), 'ADMIN', 5)}"}


def test_parallel_claim_conflict_and_object_scope(records):
    admin_id, operator_id, first_agency, second_agency, collections = records
    client = TestClient(app)
    admin_headers = headers(admin_id)
    operator_headers = headers(operator_id)
    detail = client.get(f"/aegis/v1/views/collection-detail?collection_id={collections[0]}",
                        headers=admin_headers)
    assert detail.status_code == 200
    version = detail.json()["stateVersion"]
    payload = {"eventId": uuid4().hex, "view": "collection-detail", "stateVersion": version,
               "inputs": {}, "param": collections[0]}

    def send_event(_):
        response = client.post("/aegis/v1/events/collection.mark-collected", json=payload,
                               headers=admin_headers)
        assert response.status_code == 200
        return response.json()

    with ThreadPoolExecutor(max_workers=20) as pool:
        results = list(pool.map(send_event, range(20)))
    assert all(result == results[0] for result in results)
    assert results[0]["changes"]["collection.status"] == "COBRADO"
    with SessionLocal() as db:
        row = db.get(Cobranza, collections[0])
        assert row.row_version == int(version) + 1
        assert row.monto_pagado == Decimal("125.00")

    stale = {**payload, "eventId": uuid4().hex}
    conflict = client.post("/aegis/v1/events/collection.mark-collected", json=stale,
                           headers=operator_headers)
    assert conflict.json()["code"] == "STATE_CONFLICT"
    assert client.get(f"/aegis/v1/views/agency-detail?agency_id={first_agency}",
                      headers=operator_headers).status_code == 200
    assert client.get(f"/aegis/v1/views/agency-detail?agency_id={second_agency}",
                      headers=operator_headers).status_code == 404
    assert client.get(f"/aegis/v1/views/collection-detail?collection_id={collections[1]}",
                      headers=operator_headers).status_code == 404
    with SessionLocal() as db:
        records_by_agency = db.execute(text("""
            SELECT g.agencia_id, g.id AS guide_id, l.id AS liquidation_id
            FROM guia g JOIN liquidaciones l ON l.guia_id = g.id
            WHERE g.agencia_id IN (:first_agency, :second_agency)
        """), {"first_agency": first_agency,
               "second_agency": second_agency}).mappings().all()
    for record in records_by_agency:
        expected = 200 if record["agencia_id"] == first_agency else 404
        for kind, record_id in (("guides", record["guide_id"]),
                                ("liquidations", record["liquidation_id"])):
            response = client.get(
                f"/aegis/v1/views/catalog-detail?record_kind={kind}&record_id={record_id}",
                headers=operator_headers)
            assert response.status_code == expected
    refused = client.post("/aegis/v1/events/collection.mark-collected", json={**stale,
        "eventId": uuid4().hex, "param": collections[1]}, headers=operator_headers)
    assert refused.json()["code"] == "REFUSED"


def test_snapshot_keeps_version_and_state_together(records):
    admin_id, _, _, _, collections = records
    with SessionLocal() as reader:
        repository = AegisRepository(reader)
        repository.snapshot()
        first = repository.collection(collections[0], admin_id, True)
        with SessionLocal.begin() as writer:
            writer.execute(text("UPDATE cobranzas SET monto_pagado = 50 WHERE id = :id"),
                           {"id": collections[0]})
        second = repository.collection(collections[0], admin_id, True)
        assert first["row_version"] == second["row_version"]
        assert first["monto_pagado"] == second["monto_pagado"]
