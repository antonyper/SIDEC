import hashlib
import json

from app.enums.rol_usuario import RolUsuario
from app.repositories.aegis_repository import AegisRepository


def cents(value) -> int:
    return int(value * 100)


class AegisService:
    COLLECTION_STATUSES = ("ALL", "PENDIENTE", "COBRADO", "ANULADA")
    COLLECTION_SORTS = ("recent", "oldest", "pending-high", "pending-low")

    def __init__(self, repository: AegisRepository):
        self.repository = repository

    def view(self, view: str, user, agency_id: int | None, collection_id: int | None,
             query: str, page: int, size: int, status: str = "ALL", sort: str = "recent") -> dict:
        is_admin = user.rol == RolUsuario.ADMIN
        if view == "dashboard":
            row = self.repository.dashboard(user.id, is_admin)
            state = {"dashboard.agencies": row["agencies"],
                     "dashboard.guides": row["guides"],
                     "dashboard.collections": row["collections"],
                     "dashboard.pending": row["pending"],
                     "dashboard.outstanding": cents(row["outstanding"])}
            version = hashlib.sha256(json.dumps(state, sort_keys=True).encode()).hexdigest()
            return {"stateVersion": version, "state": state}
        if view == "collections":
            if status not in self.COLLECTION_STATUSES or sort not in self.COLLECTION_SORTS:
                return {"code": "VALIDATION", "message": "Invalid collection filter."}
            result = self.repository.collections(query, status, sort, page, size, user.id, is_admin)
            rows = result["rows"]
            items = [{"id": str(row["id"]), "agency": row["agency_name"],
                      "code": row["agency_code"], "guide": row["numero_guia"],
                      "date": row["fecha"].isoformat(), "status": row["status"],
                      "amount": cents(row["monto"]), "paid": cents(row["monto_pagado"]),
                      "pending": cents(row["monto_pendiente"])} for row in rows]
            pending_total = cents(result["pending_total"])
            version = hashlib.sha256(json.dumps({
                "items": items,
                "total": result["total"], "pending": pending_total,
                "query": query, "status": status, "sort": sort, "page": page,
            }, sort_keys=True).encode()).hexdigest()
            return {"stateVersion": version, "state": {
                "collections.items": items, "collections.total": result["total"],
                "collections.pendingTotal": pending_total, "collections.page": page,
                "collections.statuses": [
                    {"key": "ALL", "label": "All statuses"},
                    {"key": "PENDIENTE", "label": "Pending"},
                    {"key": "COBRADO", "label": "Collected"},
                    {"key": "ANULADA", "label": "Cancelled"},
                ],
                "collections.sorts": [
                    {"key": "recent", "label": "Newest first"},
                    {"key": "oldest", "label": "Oldest first"},
                    {"key": "pending-high", "label": "Highest outstanding"},
                    {"key": "pending-low", "label": "Lowest outstanding"},
                ],
            }}
        if view in ("products", "guides", "liquidations", "inventory"):
            rows = self.repository.catalog(view, query, page, size, user.id, is_admin)
            items = []
            for row in rows:
                amount = (f" · {row['amount']} in stock" if view == "inventory" else
                          f" · {row['amount']}" if view == "products" else "")
                items.append({"id": str(row["id"]), "label":
                              f"{row['code']} · {row['name']} · {row['status']}"
                              f" · {row['detail'] or ''}{amount}"})
            state = {"catalog.items": items, "catalog.total": rows[0]["total"] if rows else 0,
                     "catalog.page": page}
            version = hashlib.sha256(json.dumps(state, sort_keys=True).encode()).hexdigest()
            return {"stateVersion": version, "state": state}
        if view == "agencies":
            rows = self.repository.agencies(query, page, size, user.id, is_admin)
            items = [{"id": str(row["id"]), "label": f'{row["codigo"]} · {row["nombre"]}'} for row in rows]
            version = hashlib.sha256(json.dumps([(row["id"], row["row_version"]) for row in rows]).encode()).hexdigest()
            return {"stateVersion": version, "state": {"agencies.items": items,
                    "agencies.total": rows[0]["total"] if rows else 0,
                    "agencies.page": page}}
        if view == "agency-detail" and agency_id is not None:
            row = self.repository.agency(agency_id, user.id, is_admin)
            if row:
                collections = self.repository.agency_collections(agency_id)
                return {"stateVersion": str(row["row_version"]), "state": {
                    "agency.name": row["nombre"], "agency.code": row["codigo"],
                    "agency.address": row["direccion"] or "", "agency.status": str(row["estado"]),
                    "agency.collections": [{"id": str(item["id"]),
                        "label": f'#{item["id"]} · {item["estado"]} · {cents(item["monto_pendiente"])} cents pending'}
                        for item in collections]}}
        if view == "collection-detail" and collection_id is not None:
            row = self.repository.collection(collection_id, user.id, is_admin)
            if row:
                return {"stateVersion": str(row["row_version"]), "state": {
                    "collection.agency": row["agency_name"], "collection.amount": cents(row["monto"]),
                    "collection.paid": cents(row["monto_pagado"]),
                    "collection.pending": cents(row["monto_pendiente"]),
                    "collection.status": str(row["estado"])}}
        return {"code": "NOT_FOUND", "message": "The requested item is unavailable."}

    def event(self, event: str, request, user) -> dict:
        policies = {"agency.select": "agencies", "collection.select": "agency-detail",
                    "collection.open": "collections",
                    "collection.mark-collected": "collection-detail"}
        if policies.get(event) != request.view:
            return {"code": "REFUSED", "message": "Action unavailable."}
        payload = request.model_dump(mode="json")
        digest = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
        claim = self.repository.claim(user.id, request.view, request.eventId, digest)
        if claim:
            if claim["request_hash"] != digest:
                return {"code": "EVENT_MISMATCH", "message": "Action unavailable."}
            return claim["result"]
        result = self._select(event, request, user) if event != "collection.mark-collected" else self._mark_collected(request, user)
        self.repository.store_result(user.id, request.view, request.eventId, result)
        return result

    def _select(self, event, request, user) -> dict:
        if not isinstance(request.param, int) or request.param <= 0 or request.inputs:
            return {"code": "REFUSED", "message": "Action unavailable."}
        is_admin = user.rol == RolUsuario.ADMIN
        selected = (self.repository.agency(request.param, user.id, is_admin)
                    if event == "agency.select" else
                    self.repository.collection(request.param, user.id, is_admin))
        if not selected:
            return {"code": "REFUSED", "message": "Action unavailable."}
        return {"selectedId": request.param, "navigate": "agency-detail" if event == "agency.select" else "collection-detail"}

    def _mark_collected(self, request, user) -> dict:
        if request.inputs or not isinstance(request.param, int) or request.param <= 0:
            return {"code": "REFUSED", "message": "Action unavailable."}
        row = self.repository.collection(request.param, user.id, user.rol == RolUsuario.ADMIN, lock=True)
        if not row:
            return {"code": "REFUSED", "message": "Action unavailable."}
        if str(row["row_version"]) != request.stateVersion:
            return {"code": "STATE_CONFLICT", "message": "This item changed. Reload and try again."}
        if str(row["estado"]) != "PENDIENTE":
            return {"code": "REFUSED", "message": "Action unavailable."}
        updated = self.repository.mark_collected(request.param, row["monto"])
        return {"stateVersion": str(updated["row_version"]), "changes": {
            "collection.paid": cents(updated["monto_pagado"]),
            "collection.pending": cents(updated["monto_pendiente"]),
            "collection.status": str(updated["estado"])},
            "message": {"key": "collectionMarked", "args": []}}
