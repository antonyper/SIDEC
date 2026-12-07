import os
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4
from zoneinfo import ZoneInfo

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
        db.execute(text("INSERT INTO aegis_agency_access (user_id, agency_id) "
                        "VALUES (:user_id, :agency_id)"),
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


def test_guide_creation_is_scoped_idempotent_and_records_stock(records):
    admin_id, operator_id, first_agency, second_agency, _ = records
    suffix = uuid4().hex[:8]
    number = f"G{uuid4().int % 10**8:08d}"
    with SessionLocal.begin() as db:
        product = Producto(codigo=f"G{suffix}", nombre=f"Guide product {suffix}",
                          precio=Decimal("12.50"))
        db.add(product)
        db.flush()
        product_id = product.id
        previous = db.query(Guia).filter_by(agencia_id=first_agency).first()
        db.add(DetalleGuia(guia_id=previous.id, producto_id=product_id,
                           cantidad=Decimal("1"), precio=Decimal("12.50"),
                           porcentaje_cobro=Decimal("37.50")))
    client = TestClient(app)
    operator_headers = headers(operator_id)
    form = client.get("/aegis/v1/views/guide-form", headers=operator_headers)
    assert form.status_code == 200
    assert any(item["key"] == str(first_agency)
               for item in form.json()["state"]["guideForm.agencies"])
    assert not any(item["key"] == str(second_agency)
                   for item in form.json()["state"]["guideForm.agencies"])
    agency_form = client.get("/aegis/v1/views/guide-form",
                             params={"agency_id": first_agency}, headers=operator_headers)
    assert agency_form.status_code == 200
    assert any(item["key"] == "r3750" for item in agency_form.json()["state"]["guideForm.rates"])
    inputs = {"number": number, "date": date.today().isoformat(),
              "agency": str(second_agency), "notes": "Pilot delivery",
              "lines": [["line-1", str(product_id), "2", "12.50", "20"]]}
    payload = {"eventId": uuid4().hex, "view": "guide-form",
               "stateVersion": "2", "inputs": inputs}
    denied = client.post("/aegis/v1/events/guide.save", json=payload,
                         headers=operator_headers).json()
    assert denied["code"] == "REFUSED"
    permitted = {**payload, "eventId": uuid4().hex,
                 "inputs": {**inputs, "agency": str(first_agency)}}
    created = client.post("/aegis/v1/events/guide.save", json=permitted,
                          headers=operator_headers).json()
    assert "selectedId" in created, created
    replay = client.post("/aegis/v1/events/guide.save", json=permitted,
                         headers=operator_headers).json()
    assert replay == created
    with SessionLocal() as db:
        guide = db.get(Guia, created["selectedId"])
        assert guide.agencia_id == first_agency
        assert guide.numero_guia == number
        details = db.query(DetalleGuia).filter_by(guia_id=guide.id).all()
        assert len(details) == 1
        assert details[0].precio == Decimal("12.50")
        movements = db.query(MovimientoInventario).filter_by(detalle_guia_id=details[0].id).all()
        assert len(movements) == 1
        assert movements[0].cantidad == Decimal("2")
    duplicate = client.post("/aegis/v1/events/guide.save", json={
        **permitted, "eventId": uuid4().hex}, headers=operator_headers).json()
    assert duplicate["code"] == "VALIDATION"
    invalid = client.post("/aegis/v1/events/guide.save", json={
        **permitted, "eventId": uuid4().hex,
        "inputs": {**permitted["inputs"], "number": f"G{uuid4().int % 10**8:08d}",
                   "lines": [["line-1", str(product_id), "2", "12.50", "120"]]}},
        headers=operator_headers).json()
    assert invalid["code"] == "VALIDATION"


def test_admin_user_and_manual_movement_workflows(records):
    admin_id, operator_id, first_agency, _, _ = records
    suffix = uuid4().hex[:8]
    with SessionLocal.begin() as db:
        product = Producto(codigo=f"P{suffix}", nombre=f"Test product {suffix}",
                          precio=Decimal("12.50"))
        db.add(product)
        db.flush()
        product_id = product.id
    client = TestClient(app)
    admin_headers = headers(admin_id)
    operator_headers = headers(operator_id)
    assert client.get("/aegis/v1/views/users", headers=operator_headers).status_code == 404
    assert client.get("/aegis/v1/views/movement-form",
                      params={"record_id": product_id}, headers=operator_headers).status_code == 404

    user_form = client.get("/aegis/v1/views/user-form", headers=admin_headers)
    assert user_form.status_code == 200
    user_data = {"name": "Test operator", "username": f"pilot-{suffix}",
                 "password": "test-password", "role": "operador"}
    create = client.post("/aegis/v1/events/user.save", headers=admin_headers,
                         json={"eventId": uuid4().hex, "view": "user-form",
                               "stateVersion": "0", "inputs": user_data}).json()
    assert "selectedId" in create, create
    user_id = create["selectedId"]
    user_detail = client.get("/aegis/v1/views/user-detail", params={"record_id": user_id},
                             headers=admin_headers).json()
    assert user_detail["state"]["user.role"] == "OPERADOR"
    assert any(row["id"] == str(first_agency) and row["assigned"] == "Not assigned"
               for row in user_detail["state"]["user.accessRows"])
    stale = client.post("/aegis/v1/events/user.toggle-status", headers=admin_headers,
                        json={"eventId": uuid4().hex, "view": "user-detail",
                              "stateVersion": "0", "inputs": {}, "param": user_id}).json()
    assert stale["code"] == "STATE_CONFLICT"
    grant_access = client.post("/aegis/v1/events/user.agency", headers=admin_headers,
                                json={"eventId": uuid4().hex, "view": "user-detail",
                                      "stateVersion": user_detail["stateVersion"],
                                      "inputs": {"user_id": str(user_id)},
                                      "param": first_agency}).json()
    assert "stateVersion" in grant_access, grant_access
    with SessionLocal() as db:
        assert db.execute(text("SELECT 1 FROM aegis_agency_access WHERE user_id=:user_id "
                               "AND agency_id=:agency_id"),
                          {"user_id": user_id, "agency_id": first_agency}).scalar() == 1
    denied = client.post("/aegis/v1/events/user.save", headers=operator_headers,
                         json={"eventId": uuid4().hex, "view": "user-form",
                               "stateVersion": "0", "inputs": user_data}).json()
    assert denied["code"] == "REFUSED"
    self_detail = client.get("/aegis/v1/views/user-form", params={"record_id": admin_id},
                             headers=admin_headers).json()
    self_demote = client.post("/aegis/v1/events/user.save", headers=admin_headers,
                              json={"eventId": uuid4().hex, "view": "user-form",
                                    "stateVersion": self_detail["stateVersion"],
                                    "inputs": {"name": self_detail["state"]["userForm.name"],
                                               "username": self_detail["state"]["userForm.username"],
                                               "password": "", "role": "operador"},
                                    "param": admin_id}).json()
    assert self_demote["code"] == "REFUSED"

    movement_form = client.get("/aegis/v1/views/movement-form",
                               params={"record_id": product_id}, headers=admin_headers)
    assert movement_form.status_code == 200
    movement_data = {"product": str(product_id), "type": "INGRESO", "quantity": "3.50",
                     "date": date.today().isoformat(), "notes": "Pilot receipt"}
    movement = client.post("/aegis/v1/events/inventory.movement-save", headers=admin_headers,
                           json={"eventId": uuid4().hex, "view": "movement-form",
                                 "stateVersion": "0", "inputs": movement_data}).json()
    assert "selectedId" in movement, movement
    movement_id = movement["selectedId"]
    prefilled = client.get("/aegis/v1/views/movement-form",
                           params={"record_id": product_id, "movement_id": movement_id},
                           headers=admin_headers).json()
    assert prefilled["state"]["movement.quantity"] == "3.50"
    change = client.post("/aegis/v1/events/inventory.movement-save", headers=admin_headers,
                         json={"eventId": uuid4().hex, "view": "movement-form",
                               "stateVersion": prefilled["stateVersion"],
                               "inputs": {**movement_data, "quantity": "4.00"},
                               "param": movement_id}).json()
    assert int(change["stateVersion"]) == int(prefilled["stateVersion"]) + 1
    denied = client.post("/aegis/v1/events/inventory.movement-save", headers=operator_headers,
                         json={"eventId": uuid4().hex, "view": "movement-form",
                               "stateVersion": "0", "inputs": movement_data}).json()
    assert denied["code"] == "REFUSED"


def test_scoped_guide_filter_and_liquidation_financial_context(records):
    admin_id, operator_id, first_agency, _, collections = records
    client = TestClient(app)
    visible = client.get("/aegis/v1/views/guides",
                         params={"status": "EN_VENTA"}, headers=headers(operator_id))
    assert visible.status_code == 200
    assert visible.json()["state"]["catalog.total"] >= 1
    absent = client.get("/aegis/v1/views/guides",
                        params={"status": "ANULADA"}, headers=headers(operator_id))
    assert absent.status_code == 200
    with SessionLocal() as db:
        liquidation_id = db.execute(text("""
            SELECT l.id FROM liquidaciones l JOIN guia g ON g.id = l.guia_id
            WHERE g.agencia_id = :agency_id ORDER BY l.id DESC LIMIT 1
        """), {"agency_id": first_agency}).scalar_one()
    detail = client.get("/aegis/v1/views/catalog-detail",
                        params={"record_kind": "liquidations", "record_id": liquidation_id},
                        headers=headers(operator_id))
    assert detail.status_code == 200
    state = detail.json()["state"]
    assert state["record.summary"] == {"amount": 12500, "paid": 2500, "pending": 10000, "status": "PENDIENTE"}
    assert {entry["label"] for entry in state["record.related"]} == {
        f'View guide {state["record.code"]}', "Manage in Collections"}
    assert any(entry["id"] == f"collections-{collections[0]}"
               for entry in state["record.related"])


@pytest.fixture
def comparison(records):
    admin_id, operator_id, first_agency, second_agency, _ = records
    client = TestClient(app)
    admin, operator = headers(admin_id), headers(operator_id)
    today = datetime.now(ZoneInfo("America/Lima")).date()
    with SessionLocal.begin() as db:
        products = [Producto(codigo=uuid4().hex[:9], nombre=f"Comparison product {i}",
                             precio=Decimal("10.00")) for i in range(3)]
        db.add_all(products)
        db.flush()
        product_ids = [p.id for p in products]
    guides = []
    for agency, day in ((first_agency, today), (second_agency, today - timedelta(days=31))):
        form = {"number": "C" + uuid4().hex[:9], "date": day.isoformat(),
                "agency": str(agency), "notes": "Comparison",
                "lines": [["line-1", str(product_ids[0]), "10", "10", "20"],
                          ["line-2", str(product_ids[1]), "5", "10", "30"]]}
        response = client.post("/aegis/v1/events/guide.save", headers=admin, json={
            "eventId": uuid4().hex, "view": "guide-form", "stateVersion": "0", "inputs": form,
        }).json()
        assert "selectedId" in response, response
        guides.append(response["selectedId"])
    return client, admin, operator, first_agency, second_agency, guides, product_ids, today


def comparison_view(client, view, auth, **params):
    response = client.get(f"/aegis/v1/views/{view}", params=params, headers=auth)
    assert response.status_code == 200, response.text
    return response.json()


def comparison_payload(view, target, version, inputs):
    return {"eventId": uuid4().hex, "view": view, "param": target,
            "stateVersion": version, "inputs": inputs}


def comparison_event(client, event, auth, payload):
    response = client.post(f"/aegis/v1/events/{event}", headers=auth, json=payload)
    assert response.status_code == 200, response.text
    return response.json()


def assert_event_guards(client, event, admin, operator, payload, outside_id, first):
    assert comparison_event(client, event, admin, payload) == first
    fresh = {**payload, "eventId": uuid4().hex}
    assert comparison_event(client, event, admin, fresh)["code"] == "STATE_CONFLICT"
    assert comparison_event(client, event, operator, {**fresh, "param": outside_id})["code"] == "REFUSED"


def test_comparison_guide_edit_annul_and_reactivate(comparison):
    client, admin, operator, agency, outside_agency, (guide_id, other_id), products, _ = comparison
    original = comparison_view(client, "guide-edit", admin, record_id=guide_id)
    state = original["state"]
    original_ids = [int(line["id"]) for line in state["lines"]]
    assert client.get("/aegis/v1/views/guide-edit", headers=operator,
                      params={"record_id": other_id}).status_code == 404
    lines = [{"detalle_guia_id": original_ids[0], "producto_id": products[0], "cantidad": 8,
              "precio": "10.00", "porcentaje_cobro": "20"},
             {"detalle_guia_id": original_ids[1], "producto_id": products[1], "cantidad": 5,
              "precio": "10.00", "porcentaje_cobro": "30"},
             {"producto_id": products[2], "cantidad": 2, "precio": "10.00", "porcentaje_cobro": "25"}]
    inputs = {key: state[key] for key in ("number", "date", "agency", "status", "notes")}
    inputs["lines"] = lines
    version = original["stateVersion"]
    edit = comparison_payload("guide-edit", guide_id, version, inputs)
    denied = comparison_payload("guide-edit", guide_id, version, {**inputs, "agency": str(outside_agency)})
    assert comparison_event(client, "guide.update", operator, denied)["code"] == "VALIDATION"
    other = comparison_view(client, "guide-edit", admin, record_id=other_id)["state"]
    duplicate = comparison_payload("guide-edit", guide_id, version, {**inputs, "number": other["number"]})
    assert "Ya existe otra guía" in comparison_event(client, "guide.update", admin, duplicate)["message"]
    updated = comparison_event(client, "guide.update", admin, edit)
    assert updated.get("selectedId") == guide_id, updated
    assert_event_guards(client, "guide.update", admin, operator, edit, other_id, updated)

    def snapshot():
        with SessionLocal() as db:
            guide = db.get(Guia, guide_id)
            lines = sorted(guide.detalles, key=lambda d: d.id)
            events = db.query(MovimientoInventario).filter(
                MovimientoInventario.detalle_guia_id.in_([line.id for line in lines])
            ).order_by(MovimientoInventario.id).all()
            return (guide.estado.value, [line.id for line in lines],
                    [(m.tipo.value, m.cantidad) for m in events])

    status, ids, history = snapshot()
    assert status == "EN_VENTA" and ids[:2] == original_ids and len(ids) == 3
    assert history == [("SALIDA_GUIA", 10), ("SALIDA_GUIA", 5), ("DEVOLUCION", 10),
                       ("SALIDA_GUIA", 8), ("SALIDA_GUIA", 2)]
    annul = comparison_payload("record-confirm", guide_id, updated["stateVersion"], {})
    annulled = comparison_event(client, "guide.annul", admin, annul)
    assert annulled.get("selectedId") == guide_id, annulled
    assert_event_guards(client, "guide.annul", admin, operator, annul, other_id, annulled)
    state, annulled_ids, annulled_history = snapshot()
    assert state == "ANULADA" and annulled_ids == ids
    assert annulled_history[:len(history)] == history
    assert sorted(annulled_history[len(history):]) == [("DEVOLUCION", q) for q in (2, 5, 8)]
    reactivate = comparison_payload("record-confirm", guide_id, annulled["stateVersion"], {})
    reactivated = comparison_event(client, "guide.reactivate", admin, reactivate)
    assert reactivated.get("selectedId") == guide_id, reactivated
    assert_event_guards(client, "guide.reactivate", admin, operator, reactivate, other_id, reactivated)
    status, _, history = snapshot()
    assert status == "EN_VENTA"
    assert sorted(history[-3:]) == [("SALIDA_GUIA", q) for q in (2, 5, 8)]


def test_comparison_liquidation_validation_creation_and_annulment(comparison):
    client, admin, operator, _, _, (guide_id, other_id), _, today = comparison
    form = comparison_view(client, "liquidation-form", operator, record_id=guide_id)
    assert client.get("/aegis/v1/views/liquidation-form", headers=operator,
                      params={"record_id": other_id}).status_code == 404
    first, second = form["state"]["lines"]
    version = form["stateVersion"]
    line = {"detalle_guia_id": int(first["id"]), "cantidad_devuelta": 3,
            "precio_a_liquidar": "2.50"}
    data = {"date": today.isoformat(), "notes": "", "paid": "5.00", "lines": [line]}

    def create(inputs, target=guide_id, state_version=version, actor=admin):
        payload = comparison_payload("liquidation-form", target, state_version, inputs)
        return payload, comparison_event(client, "liquidation.create", actor, payload)

    for invalid, message in (
        ({**data, "paid": "17.51"}, "El pago a cuenta no puede ser mayor al monto de la liquidación."),
        ({**data, "lines": [{**line, "cantidad_devuelta": 11}]},
         "La cantidad devuelta no puede ser mayor a la cantidad entregada."),
    ):
        assert create(invalid)[1] == {"code": "VALIDATION", "message": message}
    with SessionLocal() as db:
        assert not db.query(Liquidacion).filter_by(guia_id=guide_id).count()

    payload, created = create(data)
    assert "selectedId" in created, created
    liquidation_id = created["selectedId"]
    assert_event_guards(client, "liquidation.create", admin, operator, payload, other_id, created)
    detail = comparison_view(client, "catalog-detail", operator, record_kind="liquidations",
                             record_id=liquidation_id)["state"]
    assert detail["record.summary"] == {"amount": 1750, "paid": 500, "pending": 1250, "status": "PENDIENTE"}
    assert detail["record.items"][0]["sold"] == 7
    assert detail["record.items"][0]["returned"] == 3
    with SessionLocal() as db:
        guia = db.get(Guia, guide_id)
        liquidacion = db.get(Liquidacion, liquidation_id)
        assert guia.estado.value == "PARCIALMENTE_LIQUIDADA"
        assert liquidacion.estado.value == "LIQUIDADO"
        assert liquidacion.cobranza.estado == EstadoCobranza.PENDIENTE
        line_id = liquidacion.detalles[0].id
        event = db.query(MovimientoInventario).filter_by(detalle_liquidacion_id=line_id).one()
        assert (event.tipo.value, event.cantidad) == ("DEVOLUCION", 3)

    remaining = comparison_view(client, "liquidation-form", admin, record_id=guide_id)
    assert [line["id"] for line in remaining["state"]["lines"]] == [second["id"]]
    assert "ya fue liquidado" in create(data, state_version=remaining["stateVersion"])[1]["message"]
    edit = comparison_view(client, "guide-edit", admin, record_id=guide_id)
    assert [line["locked"] for line in edit["state"]["lines"]] == [True, False]
    inputs = {key: edit["state"][key] for key in ("number", "date", "agency", "status", "notes")}
    inputs["lines"] = [{"detalle_guia_id": int(line["id"]), "producto_id": int(line["product"]),
                        "cantidad": int(line["qty"]), "precio": line["price"],
                        "porcentaje_cobro": line["rate"]} for line in edit["state"]["lines"]]
    inputs["lines"][0]["cantidad"] = 9
    bad_edit = comparison_payload("guide-edit", guide_id, edit["stateVersion"], inputs)
    assert "tiene una liquidación activa" in comparison_event(client, "guide.update", admin, bad_edit)["message"]
    removed = comparison_payload("guide-edit", guide_id, edit["stateVersion"],
                                 {**inputs, "lines": inputs["lines"][1:]})
    assert "No se puede eliminar" in comparison_event(client, "guide.update", admin, removed)["message"]
    wrong_annul = comparison_payload("record-confirm", guide_id, edit["stateVersion"], {})
    assert comparison_event(client, "guide.annul", admin, wrong_annul)["code"] == "VALIDATION"

    outside = comparison_view(client, "liquidation-form", admin, record_id=other_id)
    outside_line = {**line, "detalle_guia_id": int(outside["state"]["lines"][0]["id"])}
    _, outside_created = create({**data, "lines": [outside_line], "paid": ""},
                                other_id, outside["stateVersion"])
    assert "selectedId" in outside_created, outside_created
    annul = comparison_payload("record-confirm", liquidation_id, detail["record.target"]["version"], {})
    annulled = comparison_event(client, "liquidation.annul", admin, annul)
    assert annulled.get("selectedId") == liquidation_id, annulled
    assert_event_guards(client, "liquidation.annul", admin, operator, annul,
                        outside_created["selectedId"], annulled)
    with SessionLocal() as db:
        assert db.get(Guia, guide_id).estado.value == "PENDIENTE_LIQUIDACION"
        liquidation = db.get(Liquidacion, liquidation_id)
        assert liquidation.estado.value == "ANULADA"
        assert liquidation.cobranza.estado == EstadoCobranza.ANULADA
        events = db.query(MovimientoInventario).filter_by(detalle_liquidacion_id=line_id).all()
        assert {(m.tipo.value, m.cantidad) for m in events} == {("DEVOLUCION", 3), ("INGRESO", 7)}
        full = db.get(Liquidacion, outside_created["selectedId"]).cobranza
        assert full.estado == EstadoCobranza.COBRADO and full.monto_pagado == full.monto

    unlocked = comparison_view(client, "liquidation-form", admin, record_id=guide_id)
    assert {line["id"] for line in unlocked["state"]["lines"]} == {first["id"], second["id"]}
    _, full = create({**data, "paid": "0", "lines": [line, {**line, "detalle_guia_id": int(second["id"]),
                      "cantidad_devuelta": 0}]}, state_version=unlocked["stateVersion"])
    with SessionLocal() as db:
        assert db.get(Guia, guide_id).estado.value == "LIQUIDADA"
        assert db.get(Liquidacion, full["selectedId"]).cobranza.estado == EstadoCobranza.COBRADO


def test_comparison_report_and_pdf_access(comparison):
    client, admin, operator, _, _, (guide_id, other_id), _, today = comparison
    view = "collection-dashboard"
    assert client.get(f"/aegis/v1/views/{view}", headers=operator).status_code == 403
    state = comparison_view(client, view, admin)["state"]
    estimates = client.get("/reportes/detalle-por-agencia", headers=admin).json()
    debts = client.get("/reportes/deuda-pendiente", headers=admin).json()
    assert state["estimate"] == int(Decimal(str(estimates["total_general"])) * 100)
    assert state["debt"] == int(Decimal(str(debts["total_pendiente"])) * 100)
    late = [d for g in estimates["grupos"] for d in g["detalles"]
            if (today - date.fromisoformat(d["fecha"])).days > 30]
    assert state["late"] == len({d["guia_id"] for d in late})
    assert state["lateEstimate"] == sum(int(Decimal(str(d["x_estimado"])) * 100) for d in late)
    assert {"months", "states", "agencies", "debtors"} <= state.keys()

    for target, auth in ((guide_id, operator), (other_id, admin)):
        guide = comparison_view(client, "liquidation-form", auth, record_id=target)
        first = guide["state"]["lines"][0]
        liquidation_data = comparison_payload("liquidation-form", target, guide["stateVersion"], {
            "date": today.isoformat(), "notes": "", "paid": "0",
            "lines": [{"detalle_guia_id": int(first["id"]), "cantidad_devuelta": 0}],
        })
        created = comparison_event(client, "liquidation.create", auth, liquidation_data)
        liquidation_id = created["selectedId"]
        for kind, id_, name in (
            ("guides", target, f'guia-{guide["state"]["number"]}.pdf'),
            ("liquidations", liquidation_id, f"liquidacion-{liquidation_id}.pdf"),
        ):
            path = f"/aegis/v1/pdf/{kind}/{id_}"
            assert client.get(path).status_code == 401
            if target == other_id:
                assert client.get(path, headers=operator).status_code == 404
            response = client.get(path, headers=auth)
            assert response.status_code == 200, response.text
            assert response.content.startswith(b"%PDF-")
            assert name in response.headers["content-disposition"]
            assert response.headers["cache-control"] == "private, no-store"


def test_comparison_concurrent_liquidations_serialize_on_guide(comparison):
    client, admin, _, _, _, (guide_id, _), _, today = comparison
    form = comparison_view(client, "liquidation-form", admin, record_id=guide_id)
    line_id = int(form["state"]["lines"][0]["id"])
    data = {"date": today.isoformat(), "notes": "", "paid": "0",
            "lines": [{"detalle_guia_id": line_id, "cantidad_devuelta": 3}]}
    payloads = [comparison_payload("liquidation-form", guide_id, form["stateVersion"], data)
                for _ in range(2)]
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda payload: comparison_event(client, "liquidation.create", admin, payload),
                                payloads))
    assert sum("selectedId" in result for result in results) == 1
    assert [result["code"] for result in results if "code" in result] == ["STATE_CONFLICT"]
    with SessionLocal() as db:
        assert db.query(Liquidacion).filter_by(guia_id=guide_id).count() == 1
