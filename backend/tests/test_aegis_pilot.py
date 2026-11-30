import os
from datetime import date
from decimal import Decimal
from types import SimpleNamespace

os.environ.setdefault("APP_NAME", "SIDEC test")
os.environ.setdefault("APP_VERSION", "test")
os.environ.setdefault("DATABASE_HOST", "127.0.0.1")
os.environ.setdefault("DATABASE_PORT", "5432")
os.environ.setdefault("DATABASE_NAME", "sidec_test")
os.environ.setdefault("DATABASE_USER", "sidec_test")
os.environ.setdefault("SECRET_KEY", "test-key-for-sidec-aegis-pilot-123456")

from fastapi.testclient import TestClient

from app.main import app
from app.api.v1.aegis_router import EventRequest
from app.enums.rol_usuario import RolUsuario
from app.services.aegis_service import AegisService


def test_public_api_documentation_is_disabled():
    client = TestClient(app)
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404


class FakeRepository:
    def __init__(self, row):
        self.row = row
        self.claims = {}
        self.effects = 0

    def claim(self, user_id, view, event_id, request_hash):
        key = (user_id, view, event_id)
        if key in self.claims:
            return self.claims[key]
        self.claims[key] = {"request_hash": request_hash, "result": None}
        return None

    def collection(self, collection_id, user_id, is_admin, lock=False):
        return self.row

    def mark_collected(self, collection_id, amount):
        self.effects += 1
        self.row = {**self.row, "row_version": self.row["row_version"] + 1,
                    "monto_pagado": amount, "monto_pendiente": 0, "estado": "COBRADO"}
        return self.row

    def store_result(self, user_id, view, event_id, result):
        self.claims[(user_id, view, event_id)]["result"] = result


def request(event_id="event-1", version="1", collection_id=7):
    return EventRequest(eventId=event_id, view="collection-detail", stateVersion=version,
                        inputs={}, param=collection_id)


def test_direct_external_calls_without_a_user_token_are_refused(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "AEGIS_SERVICE_CREDENTIAL", "")
    client = TestClient(app)
    assert client.get("/aegis/v1/views/agencies").status_code == 401
    assert client.post("/aegis/v1/events/collection.mark-collected", json=request().model_dump()).status_code == 401
    assert client.post("/aegis/v1/session/token", json={"userId": 1}).status_code == 403


def test_service_credential_does_not_replace_user_authentication(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "AEGIS_SERVICE_CREDENTIAL", "pilot-service-secret")
    client = TestClient(app)
    assert client.get("/aegis/v1/views/agencies", headers={"X-Aegis-Service": "pilot-service-secret"}).status_code == 401
    assert client.post("/aegis/v1/session/token", json={"userId": 1},
                       headers={"X-Aegis-Service": "wrong"}).status_code == 403


def test_replay_has_one_effect_and_mismatched_request_is_refused():
    repository = FakeRepository({"row_version": 1, "monto": 100, "monto_pagado": 20,
                                 "monto_pendiente": 80, "estado": "PENDIENTE"})
    service = AegisService(repository)
    user = SimpleNamespace(id=1, rol=RolUsuario.ADMIN)
    first = service.event("collection.mark-collected", request(), user)
    assert service.event("collection.mark-collected", request(), user) == first
    assert repository.effects == 1
    assert service.event("collection.mark-collected", request(version="2"), user)["code"] == "EVENT_MISMATCH"


def test_second_user_conflicts_on_same_resource():
    repository = FakeRepository({"row_version": 1, "monto": 100, "monto_pagado": 20,
                                 "monto_pendiente": 80, "estado": "PENDIENTE"})
    service = AegisService(repository)
    assert "changes" in service.event("collection.mark-collected", request(), SimpleNamespace(id=1, rol=RolUsuario.ADMIN))
    assert service.event("collection.mark-collected", request(event_id="event-2"),
                         SimpleNamespace(id=2, rol=RolUsuario.ADMIN))["code"] == "STATE_CONFLICT"


def test_unscoped_collection_is_refused():
    repository = FakeRepository(None)
    result = AegisService(repository).event("collection.mark-collected", request(),
                                            SimpleNamespace(id=3, rol=RolUsuario.OPERADOR))
    assert result["code"] == "REFUSED"
    assert repository.effects == 0


def test_collections_view_prepares_bounded_filter_options_and_cents():
    class CollectionsRepository:
        def collections(self, query, status, sort, page, size, user_id, is_admin):
            assert (query, status, sort, page, size, user_id, is_admin) == (
                "A-01", "PENDIENTE", "pending-high", 2, 20, 3, False
            )
            return {"rows": [{"id": 7, "row_version": 2, "agency_name": "Agency",
                              "agency_code": "A-01", "numero_guia": "G-01",
                              "fecha": date(2026, 11, 30), "status": "PENDIENTE",
                              "monto": Decimal("10.50"), "monto_pagado": Decimal("2.00"),
                              "monto_pendiente": Decimal("8.50")}],
                    "total": 21, "pending_total": Decimal("19.50")}

    user = SimpleNamespace(id=3, rol=RolUsuario.OPERADOR)
    result = AegisService(CollectionsRepository()).view(
        "collections", user, None, None, "A-01", 2, 20, "PENDIENTE", "pending-high"
    )
    state = result["state"]
    assert state["collections.total"] == 21
    assert state["collections.pendingTotal"] == 1950
    assert state["collections.items"][0]["pending"] == 850
    assert state["collections.items"][0]["date"] == "2026-11-30"
    assert [item["key"] for item in state["collections.statuses"]] == [
        "ALL", "PENDIENTE", "COBRADO", "ANULADA"
    ]


def test_invalid_collection_filter_is_rejected_before_query():
    result = AegisService(None).view(
        "collections", SimpleNamespace(id=1, rol=RolUsuario.ADMIN),
        None, None, "", 1, 20, "INVALID", "recent"
    )
    assert result["code"] == "VALIDATION"


def test_dashboard_prepares_server_totals_for_the_user_scope():
    class DashboardRepository:
        def dashboard(self, user_id, is_admin):
            assert (user_id, is_admin) == (3, False)
            return {"agencies": 2, "guides": 7, "collections": 4,
                    "pending": 1, "outstanding": Decimal("73.20")}

    user = SimpleNamespace(id=3, rol=RolUsuario.OPERADOR)
    result = AegisService(DashboardRepository()).view("dashboard", user, None, None, "", 1, 20)
    assert result["state"] == {
        "dashboard.agencies": 2, "dashboard.guides": 7,
        "dashboard.collections": 4, "dashboard.pending": 1,
        "dashboard.outstanding": 7320,
        "dashboard.adminLinks": [],
    }
    assert len(result["stateVersion"]) == 64
