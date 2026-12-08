import hashlib
import json
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from sqlalchemy import text

from app.enums.rol_usuario import RolUsuario
from app.core.security import hash_password
from app.repositories.aegis_repository import AegisRepository
from app.schemas.detalle_liquidacion_schema import DetalleLiquidacionCreate
from app.schemas.liquidacion_schema import LiquidacionCreate
from app.services.aegis_flows_service import AegisFlowsService, EVENT_VIEWS, LIMA, LIQUIDATABLE


def cents(value) -> int:
    return int(value * 100)


class AegisService:
    COLLECTION_STATUSES = ("ALL", "PENDIENTE", "COBRADO", "ANULADA")
    COLLECTION_SORTS = ("recent", "oldest", "pending-high", "pending-low")

    def __init__(self, repository: AegisRepository):
        self.repository = repository

    def view(self, view: str, user, agency_id: int | None, collection_id: int | None,
             query: str, page: int, size: int, status: str = "ALL", sort: str = "recent",
             product_id: int | None = None, record_kind: str | None = None,
             record_id: int | None = None, movement_id: int | None = None) -> dict:
        is_admin = user.rol == RolUsuario.ADMIN
        if view == "guide-edit":
            return AegisFlowsService(self.repository).guide_edit(record_id, user, query)
        if view == "liquidation-form":
            return AegisFlowsService(self.repository).liquidation_form(record_id, user, query, page, size)
        if view == "collection-dashboard":
            if not is_admin:
                return {"code": "REFUSED", "message": "Administrator access required."}
            return AegisFlowsService(self.repository).dashboard(page, size)
        if view == "report-resumen-guias":
            if not is_admin:
                return {"code": "REFUSED", "message": "Administrator access required."}
            return AegisFlowsService(self.repository).resumen_guias()
        if view == "report-resumen-periodo":
            if not is_admin:
                return {"code": "REFUSED", "message": "Administrator access required."}
            return AegisFlowsService(self.repository).resumen_periodo()
        paginated_reports = {
            "report-cobranzas-por-periodo": "cobranzas_por_periodo",
            "report-guias-pendientes": "guias_pendientes",
            "report-guias-pendientes-liquidacion": "guias_pendientes_liquidacion",
            "report-desempeno-agencias": "desempeno_agencias",
            "report-deuda-pendiente": "deuda_pendiente",
            "report-por-producto": "por_producto",
            "report-agencias": "agencias_report",
            "report-ranking-agencias-venta": "ranking_agencias_venta",
            "report-guias-por-vencer": "guias_por_vencer",
            "report-distribucion": "distribucion",
            "report-detalle-por-agencia": "detalle_por_agencia_report",
        }
        if view in paginated_reports:
            if not is_admin:
                return {"code": "REFUSED", "message": "Administrator access required."}
            method = getattr(AegisFlowsService(self.repository), paginated_reports[view])
            return method(page, size)
        if view == "report-kardex-inventario":
            if not is_admin:
                return {"code": "REFUSED", "message": "Administrator access required."}
            return AegisFlowsService(self.repository).kardex_inventario(product_id, page, size)
        if view == "report-top-agencias-productos":
            if not is_admin:
                return {"code": "REFUSED", "message": "Administrator access required."}
            return AegisFlowsService(self.repository).top_agencias_productos()
        if view == "liquidation-batch":
            agencies = self.repository.guide_choices(user.id, is_admin)["agencies"]
            state = {
                "date": datetime.now(LIMA).date().isoformat(),
                "agencies": [{"key": str(a["id"]), "label": a["nombre"]} for a in agencies],
                "agency": str(agency_id) if agency_id else "", "lines": [],
            }
            if agency_id:
                agency = self.repository.guide_agency(agency_id, user.id, is_admin)
                if not agency:
                    return {"code": "NOT_FOUND", "message": "Agency unavailable."}
                guide_ids = self.repository.liquidatable_guides_for_agency(agency_id)
                lines = []
                for guide_id in guide_ids:
                    guide = AegisFlowsService(self.repository).liquidation_service.get_guia_para_liquidar(guide_id)
                    for d in sorted(guide["detalles"], key=lambda d: d["detalle_guia_id"]):
                        lines.append({
                            "id": str(d["detalle_guia_id"]), "guideId": str(guide_id),
                            "guide": guide["numero_guia"], "name": d["producto"],
                            "qty": int(d["cantidad"]), "price": str(d["precio"]),
                            "rate": str(d["porcentaje_cobro"]), "unit": str(d["precio_a_liquidar"]),
                        })
                state["lines"] = lines
            return {"stateVersion": "0", "state": state}
        if view == "guide-form":
            if agency_id and not self.repository.guide_agency(agency_id, user.id, is_admin):
                return {"code": "NOT_FOUND", "message": "Agency unavailable."}
            choices = self.repository.guide_choices(user.id, is_admin, agency_id, query)
            if len(choices["agencies"]) > 512:
                return {"code": "LIMIT", "message": "Too many agencies for this form."}
            last = choices["last"]
            next_number = ("G000001" if last is None else
                           f"G{last + 1:06d}" if last < 999999999 else "")
            rates = {int(Decimal(value) * 100): value for value in ("0", "20", "50", "100")}
            for row in choices["rates"]:
                value = str(row["rate"])
                rates.setdefault(int(Decimal(value) * 100), value)
            return {"stateVersion": "0", "state": {
                "guideForm.number": next_number,
                "guideForm.date": datetime.now(LIMA).date().isoformat(),
                "guideForm.agency": str(agency_id) if agency_id else "",
                "guideForm.notes": "",
                "guideForm.productquery": query,
                "guideForm.total": "0.00",
                "guideForm.agencies": [{"key": str(row["id"]), "label": row["nombre"]}
                                       for row in choices["agencies"]],
                "guideForm.products": [{"key": str(row["id"]), "label": row["nombre"],
                                         "price": str(row["precio"])} for row in choices["products"]],
                "guideForm.rates": [{"key": f"r{rate}", "label": f"{value}%"}
                                    for rate, value in rates.items()],
                "guideForm.catalogNote": (
                    "No products match this search. Choose Show all products to reset the filter."
                    if query and not choices["products"] else
                    "No active products are available."
                    if not choices["products"] else
                    "Showing the first 120 active products. Refine the search to find another product."
                    if len(choices["products"]) >= 120 else
                    f"{len(choices['products'])} matching product{'s' if len(choices['products']) != 1 else ''}."
                    if query else
                    f"{len(choices['products'])} active products available."
                ),
            }}
        if view == "movement-form" and is_admin:
            if not record_id or not self.repository.product(record_id):
                return {"code": "NOT_FOUND", "message": "Product unavailable."}
            if movement_id is None:
                return {"stateVersion": "0", "state": {
                    "movement.title": "Register movement", "movement.product": str(record_id),
                    "movement.type": "INGRESO", "movement.quantity": "",
                    "movement.date": date.today().isoformat(), "movement.notes": "",
                    "movement.types": [{"key": "INGRESO", "label": "Stock received"},
                                       {"key": "STOCK_INICIAL", "label": "Opening stock"}]}}
            row = self.repository.movement(movement_id)
            if not row or row["producto_id"] != record_id or row["detalle_guia_id"] or row["detalle_liquidacion_id"]:
                return {"code": "NOT_FOUND", "message": "Movement unavailable."}
            return {"stateVersion": str(row["row_version"]), "state": {
                "movement.title": "Edit movement", "movement.product": str(record_id),
                "movement.type": row["type"], "movement.quantity": str(row["cantidad"]),
                "movement.date": row["fecha"].isoformat(),
                "movement.notes": row["observacion"] or "",
                "movement.types": [{"key": "INGRESO", "label": "Stock received"},
                                   {"key": "STOCK_INICIAL", "label": "Opening stock"}]}}
        if view == "users" and is_admin:
            rows = self.repository.users(query, page, size)
            items = [{"id": str(row["id"]), "name": row["nombre"],
                      "username": row["username"], "role": row["role"],
                      "status": "Active" if row["activo"] else "Inactive"} for row in rows]
            state = {"users.items": items, "users.total": rows[0]["total"] if rows else 0,
                     "users.page": page}
            version = hashlib.sha256(json.dumps(state, sort_keys=True).encode()).hexdigest()
            return {"stateVersion": version, "state": state}
        if view in ("user-form", "user-detail") and is_admin:
            if record_id is None and view == "user-form":
                return {"stateVersion": "0", "state": {
                    "userForm.title": "New user", "userForm.name": "",
                    "userForm.username": "", "userForm.role": "operador",
                    "userForm.roles": [{"key": "admin", "label": "Administrator"},
                                       {"key": "operador", "label": "Operator"}]}}
            if not record_id:
                return {"code": "NOT_FOUND", "message": "User unavailable."}
            row = self.repository.user(record_id)
            if not row:
                return {"code": "NOT_FOUND", "message": "User unavailable."}
            if view == "user-form":
                return {"stateVersion": str(row["row_version"]), "state": {
                    "userForm.title": "Edit user", "userForm.name": row["nombre"],
                    "userForm.username": row["username"],
                    "userForm.role": row["role"].lower(),
                    "userForm.roles": [{"key": "admin", "label": "Administrator"},
                                       {"key": "operador", "label": "Operator"}]}}
            agencies = self.repository.user_agencies(record_id, page, size) if row["role"] == "OPERADOR" else []
            return {"stateVersion": str(row["row_version"]), "state": {
                "user.name": row["nombre"], "user.username": row["username"],
                "user.role": row["role"],
                "user.status": "Active" if row["activo"] else "Inactive",
                "user.accessRows": [{"id": str(a["id"]), "code": a["codigo"],
                                   "name": a["nombre"], "assigned": "Assigned" if a["assigned"] else "Not assigned",
                                   "action": "Remove access" if a["assigned"] else "Grant access"}
                                  for a in agencies],
                "user.total": agencies[0]["total"] if agencies else 0,
                "user.page": page}}
        if view == "dashboard":
            row = self.repository.dashboard(user.id, is_admin)
            state = {"dashboard.agencies": row["agencies"],
                     "dashboard.guides": row["guides"],
                     "dashboard.collections": row["collections"],
                     "dashboard.pending": row["pending"],
                     "dashboard.outstanding": cents(row["outstanding"]),
                     "dashboard.adminLinks": ([{"id": "users", "label": "Manage users"}]
                                              if is_admin else [])}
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
        if view == "products":
            if status not in ("ALL", "ACTIVO", "INACTIVO"):
                return {"code": "VALIDATION", "message": "Invalid product status."}
            rows = self.repository.products(query, status, page, size)
            items = [{"id": str(row["id"]), "code": row["codigo"],
                      "name": row["nombre"], "category": row["categoria"] or "—",
                      "price": cents(row["precio"]), "status": str(row["estado"])}
                     for row in rows]
            version = hashlib.sha256(json.dumps({"items": items, "query": query,
                "status": status, "page": page}, sort_keys=True).encode()).hexdigest()
            return {"stateVersion": version, "state": {
                "products.items": items, "products.total": rows[0]["total"] if rows else 0,
                "products.page": page,
                "products.statuses": [{"key": "ALL", "label": "All statuses"},
                    {"key": "ACTIVO", "label": "Active"},
                    {"key": "INACTIVO", "label": "Inactive"}]}}
        if view == "product-form" and product_id is None:
            return {"stateVersion": "0", "state": {
                "productForm.title": "New product", "productForm.name": "",
                "productForm.category": "", "productForm.price": "",
                "productForm.summary": "Enter the product details."}}
        if view in ("product-detail", "product-form", "product-confirm") and product_id is not None:
            row = self.repository.product(product_id)
            if row:
                if view == "product-form":
                    return {"stateVersion": str(row["row_version"]), "state": {
                        "productForm.title": "Edit product", "productForm.name": row["nombre"],
                        "productForm.category": row["categoria"] or "",
                        "productForm.price": str(row["precio"]),
                        "productForm.summary": "Update the product details below."}}
                if view == "product-confirm":
                    return {"stateVersion": str(row["row_version"]), "state": {
                        "productConfirm.name": row["nombre"],
                        "productConfirm.status": str(row["estado"])}}
                return {"stateVersion": str(row["row_version"]), "state": {
                    "product.name": row["nombre"], "product.code": row["codigo"],
                    "product.category": row["categoria"] or "—",
                    "product.price": cents(row["precio"]),
                    "product.status": str(row["estado"])}}
        if view in ("guides", "liquidations", "inventory"):
            if view == "guides" and status not in ("ALL", "EN_VENTA", "PENDIENTE_LIQUIDACION",
                                                     "PARCIALMENTE_LIQUIDADA", "LIQUIDADA", "ANULADA"):
                return {"code": "VALIDATION", "message": "Invalid guide status."}
            rows = self.repository.catalog(view, query, page, size, user.id, is_admin, status)
            items = [{"id": str(row["id"]), "code": row["code"],
                      "name": row["name"], "status": row["status"].replace("_", " ").title(),
                      "detail": row["detail"] or "—",
                      "amount": format(Decimal(row["amount"] or 0).normalize(), "f")
                      if view == "inventory" else "—"}
                     for row in rows]
            state = {"catalog.items": items, "catalog.total": rows[0]["total"] if rows else 0,
                     "catalog.page": page}
            if view == "guides":
                state["catalog.statuses"] = [
                    {"key": "ALL", "label": "All statuses"},
                    {"key": "EN_VENTA", "label": "In sale"},
                    {"key": "PENDIENTE_LIQUIDACION", "label": "Pending liquidation"},
                    {"key": "PARCIALMENTE_LIQUIDADA", "label": "Partially liquidated"},
                    {"key": "LIQUIDADA", "label": "Liquidated"},
                    {"key": "ANULADA", "label": "Cancelled"},
                ]
            version = hashlib.sha256(json.dumps(state, sort_keys=True).encode()).hexdigest()
            return {"stateVersion": version, "state": state}
        if view == "catalog-detail":
            if record_kind not in ("guides", "liquidations", "inventory") or not record_id:
                return {"code": "VALIDATION", "message": "Invalid record."}
            result = self.repository.catalog_detail(record_kind, record_id, page, size,
                                                     user.id, is_admin)
            if result is None:
                return {"code": "NOT_FOUND", "message": "Record unavailable."}
            parent, rows = result
            if record_kind == "guides":
                items = [{"id": str(row["id"]), "label": row["label"],
                          "detail": f'{row["cantidad"]} delivered · S/ {row["precio"]} · '
                                    f'{row["porcentaje_cobro"]}% collection · '
                                    f'S/ {(row["precio"] * row["porcentaje_cobro"] / 100):.2f} agency price · '
                                    f'S/ {(row["cantidad"] * row["precio"]):.2f} value'} for row in rows]
            elif record_kind == "liquidations":
                items = []
                for row in rows:
                    sold, returned = row["cantidad_vendida"], row["cantidad_devuelta"]
                    delivered = sold + returned
                    price, rate = row["precio"], row["porcentaje_cobro"]
                    items.append({
                        "id": str(row["id"]), "label": row["label"],
                        "price": cents(price) if price is not None else None,
                        "agencyPrice": float(price * rate / 100) if price is not None and rate is not None else None,
                        "delivered": delivered, "sold": sold, "returned": returned,
                        "soldRate": sold / delivered * 100 if delivered else None, "amount": cents(row["amount"]),
                    })
            else:
                items = [{"id": str(row["id"]), "label": row["label"].replace("_", " ").title(),
                          "detail": f'{row["date"]} · {row["cantidad"]} units'
                                    + (f' · {row["notes"]}' if row["notes"] else '')}
                         for row in rows]
            state = {"record.title": (f'Guide {parent["code"]}' if record_kind == "guides" else
                                      f'Liquidation #{record_id}' if record_kind == "liquidations" else parent["name"]),
                     "record.agency": parent["name"] if record_kind != "inventory" else "",
                     "record.kind": {"guides": "Guide", "liquidations": "Liquidation",
                                     "inventory": "Inventory"}[record_kind],
                     "record.code": parent["code"], "record.date": parent["date"] or "—",
                     "record.dateLabel": "Latest movement" if record_kind == "inventory" else "Date",
                     "record.status": parent["status"].replace("_", " ").title(),
                     "record.notes": parent["notes"] or "—",
                     "record.notesLabel": "Category" if record_kind == "inventory" else "Observation",
                     "record.summary": ({"amount": cents(parent["amount"]), "paid": cents(parent["paid"]),
                                         "pending": cents(parent["pending"]), "status": parent["collection_status"]}
                                        if parent["amount"] is not None else None),
                     "record.related": ([{"id": f'guides-{parent["guide_id"]}',
                                          "label": f'View guide {parent["code"]}'}] if parent["guide_id"] else [])
                                       + ([{"id": f'collections-{parent["collection_id"]}',
                                            "label": "Manage in Collections"}]
                                          if parent["collection_id"] else [])
                                       + ([{"id": f'liquidations-{liquidation_id}',
                                            "label": f'View liquidation #{liquidation_id}'}
                                           for liquidation_id in dict.fromkeys(
                                               row["liquidacion_id"] for row in rows if row["liquidacion_id"]
                                           )] if record_kind == "guides" else []),
                     "record.items": items,
                     "record.target": ({"id": record_id, "kind": record_kind, "version": str(parent["row_version"]),
                                        "status": parent["status"]} if record_kind != "inventory" else None),
                     "record.adminActions": ([{"id": "new", "label": "Register manual movement"}]
                                             if record_kind == "inventory" and is_admin else []),
                     "record.editableMovements": ([{"id": str(row["id"]),
                                                   "label": f'{row["label"]} · {row["date"]} · {row["cantidad"]}'}
                                                  for row in rows if not row["detalle_guia_id"]
                                                  and not row["detalle_liquidacion_id"]]
                                                 if record_kind == "inventory" and is_admin else []),
                     "record.total": rows[0]["total"] if rows else 0,
                     "record.page": page}
            version = hashlib.sha256(json.dumps(state, sort_keys=True).encode()).hexdigest()
            return {"stateVersion": version, "state": state}
        if view == "agencies":
            if status not in ("ALL", "ACTIVO", "INACTIVO"):
                return {"code": "VALIDATION", "message": "Invalid agency status."}
            rows = self.repository.agencies(query, status, page, size, user.id, is_admin)
            items = [{"id": str(row["id"]), "code": row["codigo"],
                      "name": row["nombre"], "owner": row["propietario"] or "—",
                      "agent": row["agente"] or "—", "phone": row["telefono"] or "—",
                      "status": str(row["estado"]), "version": row["row_version"]}
                     for row in rows]
            version = hashlib.sha256(json.dumps({"items": items, "query": query,
                "status": status, "page": page}, sort_keys=True).encode()).hexdigest()
            return {"stateVersion": version, "state": {"agencies.items": items,
                    "agencies.total": rows[0]["total"] if rows else 0,
                    "agencies.page": page,
                    "agencies.statuses": [
                        {"key": "ALL", "label": "All statuses"},
                        {"key": "ACTIVO", "label": "Active"},
                        {"key": "INACTIVO", "label": "Inactive"},
                    ]}}
        if view == "agency-form" and agency_id is None:
            return {"stateVersion": "0", "state": {
                "agencyForm.name": "", "agencyForm.owner": "", "agencyForm.agent": "",
                "agencyForm.phone": "", "agencyForm.address": "", "agencyForm.title": "New agency",
                "agencyForm.summary": "Enter the agency details."}}
        if view in ("agency-detail", "agency-form", "agency-confirm") and agency_id is not None:
            row = self.repository.agency(agency_id, user.id, is_admin)
            if row:
                if view == "agency-form":
                    return {"stateVersion": str(row["row_version"]), "state": {
                        "agencyForm.name": row["nombre"], "agencyForm.owner": row["propietario"] or "",
                        "agencyForm.agent": row["agente"] or "", "agencyForm.phone": row["telefono"] or "",
                        "agencyForm.address": row["direccion"] or "", "agencyForm.title": "Edit agency",
                        "agencyForm.summary": "Update the agency details below."}}
                if view == "agency-confirm":
                    return {"stateVersion": str(row["row_version"]), "state": {
                        "agencyConfirm.name": row["nombre"], "agencyConfirm.status": str(row["estado"])}}
                collections = self.repository.agency_collections(agency_id)
                return {"stateVersion": str(row["row_version"]), "state": {
                    "agency.name": row["nombre"], "agency.code": row["codigo"],
                    "agency.address": row["direccion"] or "", "agency.status": str(row["estado"]),
                    "agency.owner": row["propietario"] or "—", "agency.agent": row["agente"] or "—",
                    "agency.phone": row["telefono"] or "—",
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
        if view == "collection-payment" and collection_id is not None:
            row = self.repository.collection(collection_id, user.id, is_admin)
            if row:
                return {"stateVersion": str(row["row_version"]), "state": {
                    "payment.agency": row["agency_name"],
                    "payment.amount": cents(row["monto"]),
                    "payment.current": cents(row["monto_pagado"]),
                    "payment.status": str(row["estado"])}}
        return {"code": "NOT_FOUND", "message": "The requested item is unavailable."}

    def event(self, event: str, request, user) -> dict:
        policies = {"agency.select": "agencies", "product.select": "products",
                    "collection.select": "agency-detail",
                    "collection.open": "collections",
                    "collection.mark-collected": "collection-detail",
                    "agency.save": "agency-form", "agency.confirm": "agency-confirm"}
        policies["collection.payment"] = "collection-payment"
        policies["product.save"] = "product-form"
        policies["product.confirm"] = "product-confirm"
        policies.update({"user.select": "users", "user.save": "user-form",
                         "user.toggle-status": "user-detail", "user.agency": "user-detail"})
        policies["inventory.movement-save"] = "movement-form"
        policies["guide.save"] = "guide-form"
        policies["liquidation.batch-create"] = "liquidation-batch"
        policies.update(EVENT_VIEWS)
        if policies.get(event) != request.view:
            return {"code": "REFUSED", "message": "Action unavailable."}
        if (event.startswith("user.") or event.startswith("inventory.movement-")) and user.rol != RolUsuario.ADMIN:
            return {"code": "REFUSED", "message": "Action unavailable."}
        payload = request.model_dump(mode="json")
        if event in EVENT_VIEWS:
            payload["event"] = event
        digest = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
        claim = self.repository.claim(user.id, request.view, request.eventId, digest)
        if claim:
            if claim["request_hash"] != digest:
                return {"code": "EVENT_MISMATCH", "message": "Action unavailable."}
            if event in EVENT_VIEWS:
                return AegisFlowsService(self.repository).event(event, request, user, replay=claim["result"])
            return claim["result"]
        if event in EVENT_VIEWS:
            result = AegisFlowsService(self.repository).event(event, request, user)
        elif event == "collection.mark-collected":
            result = self._mark_collected(request, user)
        elif event == "agency.save":
            result = self._save_agency(request, user)
        elif event == "agency.confirm":
            result = self._confirm_agency(request, user)
        elif event == "collection.payment":
            result = self._record_payment(request, user)
        elif event == "product.save":
            result = self._save_product(request)
        elif event == "product.confirm":
            result = self._confirm_product(request)
        elif event == "user.save":
            result = self._save_user(request, user)
        elif event == "user.toggle-status":
            result = self._change_user_status(request, user)
        elif event == "user.agency":
            result = self._change_user_agency(request)
        elif event == "user.select":
            selected = self.repository.user(request.param) if isinstance(request.param, int) else None
            result = {"selectedId": request.param} if selected and not request.inputs else {
                "code": "REFUSED", "message": "User unavailable."}
        elif event == "inventory.movement-save":
            result = self._save_movement(request)
        elif event == "guide.save":
            result = self._save_guide(request, user)
        elif event == "liquidation.batch-create":
            result = self._batch_liquidate(request, user)
        else:
            result = self._select(event, request, user)
        self.repository.store_result(user.id, request.view, request.eventId, result)
        return result

    def _save_guide(self, request, user) -> dict:
        fields = request.inputs
        if request.param is not None or set(fields) != {
            "number", "date", "agency", "notes", "lines"
        } or not all(isinstance(fields[key], str) for key in ("number", "date", "agency", "notes")):
            return {"code": "VALIDATION", "message": "Check the guide fields."}
        number = fields["number"].strip()
        if not number or len(number) > 10 or not all(char.isprintable() for char in number) or len(fields["notes"]) > 500:
            return {"code": "VALIDATION", "message": "Enter a valid guide number and notes."}
        try:
            guide_date = date.fromisoformat(fields["date"])
            agency_id = int(fields["agency"])
        except (ValueError, TypeError):
            return {"code": "VALIDATION", "message": "Choose a valid date and agency."}
        agency = self.repository.guide_agency(agency_id, user.id,
                                               user.rol == RolUsuario.ADMIN, lock=True)
        if not agency:
            return {"code": "REFUSED", "message": "Agency unavailable."}
        raw_lines = fields["lines"]
        if not isinstance(raw_lines, list) or not 1 <= len(raw_lines) <= 30:
            return {"code": "VALIDATION", "message": "Add between 1 and 30 products."}
        seen_keys: set[str] = set()
        lines = []
        for raw in raw_lines:
            if not isinstance(raw, list) or len(raw) != 5 or not all(isinstance(v, str) for v in raw):
                return {"code": "VALIDATION", "message": "Check every product line."}
            key, product, quantity, price, rate = raw
            if key in seen_keys or not key or len(key) > 36:
                return {"code": "VALIDATION", "message": "Duplicate product line."}
            seen_keys.add(key)
            try:
                product_id = int(product)
                qty = Decimal(quantity)
                amount = Decimal(price)
                percent = Decimal(rate)
            except (ValueError, InvalidOperation):
                return {"code": "VALIDATION", "message": "Enter a product, quantity, price, and percentage for every line."}
            if (product_id <= 0 or not all(v.is_finite() for v in (qty, amount, percent)) or
                    qty != qty.to_integral_value() or qty < 1 or qty > 999999 or
                    amount < 0 or amount > Decimal("99999999.99") or amount.as_tuple().exponent < -2 or
                    percent < 0 or percent > 100 or percent.as_tuple().exponent < -2):
                return {"code": "VALIDATION", "message": "Check the quantity, price, and percentage in every line."}
            lines.append({"product_id": product_id, "quantity": qty,
                          "price": amount, "rate": percent})
        active = self.repository.guide_products([line["product_id"] for line in lines])
        if len({row["id"] for row in active}) != len({line["product_id"] for line in lines}):
            return {"code": "REFUSED", "message": "A product is unavailable."}
        guide_id = self.repository.create_guide(number, guide_date, agency_id,
                                                 fields["notes"].strip(), lines,
                                                 agency["nombre"])
        if guide_id is None:
            return {"code": "VALIDATION", "message": f"Ya existe una guía con el número '{number}'."}
        return {"selectedId": guide_id, "stateVersion": "1"}

    def _batch_liquidate(self, request, user) -> dict:
        fields = request.inputs
        if request.param is not None or set(fields) != {"date", "notes", "lines"}:
            return {"code": "VALIDATION", "message": "Check the batch fields."}
        if not isinstance(fields["date"], str) or not isinstance(fields["notes"], str) or len(fields["notes"]) > 500:
            return {"code": "VALIDATION", "message": "Check the batch fields."}
        try:
            batch_date = date.fromisoformat(fields["date"])
        except (ValueError, TypeError):
            return {"code": "VALIDATION", "message": "Enter a valid date."}
        raw_lines = fields["lines"]
        if not isinstance(raw_lines, list) or not raw_lines or len(raw_lines) > 300:
            return {"code": "VALIDATION", "message": "Check the product lines."}
        flows = AegisFlowsService(self.repository)
        by_guide: dict[int, list] = {}
        for raw in raw_lines:
            if not isinstance(raw, list) or len(raw) != 2 or not all(isinstance(v, str) for v in raw):
                return {"code": "VALIDATION", "message": "Check every product line."}
            detail_id_str, returned_str = raw
            try:
                detail_id = int(detail_id_str)
                returned = Decimal(returned_str)
            except (ValueError, InvalidOperation):
                return {"code": "VALIDATION", "message": "Check the returned quantity."}
            if (detail_id <= 0 or not returned.is_finite() or returned < 0 or
                    returned != returned.to_integral_value()):
                return {"code": "VALIDATION", "message": "Check the returned quantity."}
            detalle_guia = flows.liquidations.get_detalle_guia_by_id(detail_id)
            if not detalle_guia:
                return {"code": "REFUSED", "message": "Line unavailable."}
            by_guide.setdefault(detalle_guia.guia_id, []).append(
                DetalleLiquidacionCreate(detalle_guia_id=detail_id, cantidad_devuelta=int(returned)))
        is_admin = user.rol == RolUsuario.ADMIN
        notes = fields["notes"].strip() or None
        ok, errors = [], []
        for guide_id, details in by_guide.items():
            row = self.repository.scoped_record("guides", guide_id, user.id, is_admin, lock=True)
            if not row or row["status"] not in LIQUIDATABLE:
                errors.append({"guide": row["numero_guia"] if row else str(guide_id), "message": "Guide unavailable."})
                continue
            try:
                with self.repository.db.begin_nested():
                    liquidation = flows.liquidation_service.create(LiquidacionCreate(
                        guia_id=guide_id, fecha=batch_date, observacion=notes,
                        detalles=details, pago_a_cuenta=Decimal("0.00"),
                    ))
                ok.append({"guide": row["numero_guia"], "id": liquidation.id})
            except ValueError as error:
                errors.append({"guide": row["numero_guia"], "message": str(error)})
        return {"stateVersion": "1", "summary": {"ok": ok, "errors": errors}}

    def _save_movement(self, request) -> dict:
        fields = request.inputs
        if (set(fields) != {"product", "type", "quantity", "date", "notes"} or
                not all(isinstance(value, str) for value in fields.values()) or
                fields["type"] not in ("INGRESO", "STOCK_INICIAL") or
                len(fields["notes"]) > 500):
            return {"code": "VALIDATION", "message": "Check the movement details."}
        try:
            product_id = int(fields["product"])
            quantity = Decimal(fields["quantity"])
            movement_date = date.fromisoformat(fields["date"])
        except (ValueError, InvalidOperation):
            return {"code": "VALIDATION", "message": "Enter a valid quantity and date."}
        if (product_id <= 0 or not quantity.is_finite() or quantity <= 0 or
                quantity > Decimal("99999999.99") or quantity.as_tuple().exponent < -2 or
                not self.repository.product(product_id)):
            return {"code": "VALIDATION", "message": "Invalid product or quantity."}
        if request.param is None:
            if request.stateVersion != "0":
                return {"code": "STATE_CONFLICT", "message": "Reload the form."}
            row = self.repository.create_movement(product_id, fields["type"], quantity,
                                                  movement_date, fields["notes"].strip())
            return {"selectedId": row["id"], "stateVersion": str(row["row_version"])}
        if not isinstance(request.param, int) or request.param <= 0:
            return {"code": "VALIDATION", "message": "Invalid movement."}
        prior = self.repository.movement(request.param, lock=True)
        if (not prior or prior["producto_id"] != product_id or
                prior["detalle_guia_id"] or prior["detalle_liquidacion_id"]):
            return {"code": "REFUSED", "message": "Movement is not editable."}
        if str(prior["row_version"]) != request.stateVersion:
            return {"code": "STATE_CONFLICT", "message": "This movement changed. Reload and try again."}
        row = self.repository.update_movement(request.param, fields["type"], quantity,
                                              movement_date, fields["notes"].strip())
        return {"selectedId": request.param, "stateVersion": str(row["row_version"])}

    def _save_user(self, request, actor) -> dict:
        fields = request.inputs
        if (set(fields) != {"name", "username", "password", "role"} or
                not all(isinstance(value, str) for value in fields.values()) or
                not fields["name"].strip() or len(fields["name"]) > 150 or
                not fields["username"].strip() or len(fields["username"]) > 50 or
                fields["role"].upper() not in ("ADMIN", "OPERADOR")):
            return {"code": "VALIDATION", "message": "Check the user details."}
        password = fields["password"]
        if request.param is None:
            if request.stateVersion != "0" or not password or len(password) > 256:
                return {"code": "VALIDATION", "message": "Enter a password for the new user."}
            if self.repository.db.execute(text("SELECT 1 FROM usuarios WHERE username = :username"),
                                          {"username": fields["username"].strip()}).scalar():
                return {"code": "VALIDATION", "message": "Username already exists."}
            row = self.repository.create_user(fields["name"].strip(), fields["username"].strip(),
                                              hash_password(password), fields["role"].upper())
            if row is None:
                return {"code": "VALIDATION", "message": "Username already exists."}
            return {"selectedId": row["id"], "stateVersion": str(row["row_version"])}
        if not isinstance(request.param, int) or request.param <= 0 or len(password) > 256:
            return {"code": "VALIDATION", "message": "Invalid user."}
        previous = self.repository.user(request.param, lock=True)
        if not previous:
            return {"code": "REFUSED", "message": "User unavailable."}
        if str(previous["row_version"]) != request.stateVersion:
            return {"code": "STATE_CONFLICT", "message": "This user changed. Reload and try again."}
        if fields["username"].strip() != previous["username"]:
            return {"code": "VALIDATION", "message": "Username cannot be changed."}
        if request.param == actor.id and fields["role"].upper() != "ADMIN":
            return {"code": "REFUSED", "message": "You cannot remove your own administrator role."}
        row = self.repository.update_user(request.param, fields["name"].strip(),
                                          fields["role"].upper(), hash_password(password) if password else None)
        return {"selectedId": request.param, "stateVersion": str(row["row_version"])}

    def _change_user_status(self, request, actor) -> dict:
        if not isinstance(request.param, int) or request.param <= 0 or request.inputs:
            return {"code": "VALIDATION", "message": "Invalid user."}
        if request.param == actor.id:
            return {"code": "REFUSED", "message": "You cannot deactivate your own account."}
        row = self.repository.user(request.param, lock=True)
        if not row:
            return {"code": "REFUSED", "message": "User unavailable."}
        if str(row["row_version"]) != request.stateVersion:
            return {"code": "STATE_CONFLICT", "message": "This user changed. Reload and try again."}
        updated = self.repository.change_user_status(request.param, not row["activo"])
        return {"stateVersion": str(updated["row_version"])}

    def _change_user_agency(self, request) -> dict:
        if not isinstance(request.param, int) or request.param <= 0 or set(request.inputs) != {"user_id"}:
            return {"code": "VALIDATION", "message": "Invalid assignment."}
        try:
            user_id = int(request.inputs["user_id"])
        except (ValueError, TypeError):
            return {"code": "VALIDATION", "message": "Invalid user."}
        row = self.repository.user(user_id, lock=True)
        if not row or row["role"] != "OPERADOR":
            return {"code": "REFUSED", "message": "Operator unavailable."}
        if str(row["row_version"]) != request.stateVersion:
            return {"code": "STATE_CONFLICT", "message": "This user changed. Reload and try again."}
        agency = self.repository.agency(request.param, user_id, True)
        if not agency:
            return {"code": "REFUSED", "message": "Agency unavailable."}
        assigned = self.repository.db.execute(text("""
            SELECT 1 FROM aegis_agency_access WHERE user_id = :user_id AND agency_id = :agency_id
        """), {"user_id": user_id, "agency_id": request.param}).scalar() is not None
        updated = self.repository.set_user_agency(user_id, request.param, not assigned)
        return {"stateVersion": str(updated["row_version"])}

    def _select(self, event, request, user) -> dict:
        if not isinstance(request.param, int) or request.param <= 0 or request.inputs:
            return {"code": "REFUSED", "message": "Action unavailable."}
        is_admin = user.rol == RolUsuario.ADMIN
        selected = (self.repository.agency(request.param, user.id, is_admin)
                    if event == "agency.select" else
                    self.repository.product(request.param) if event == "product.select" else
                    self.repository.collection(request.param, user.id, is_admin))
        if not selected:
            return {"code": "REFUSED", "message": "Action unavailable."}
        return {"selectedId": request.param, "navigate":
                "agency-detail" if event == "agency.select" else
                "product-detail" if event == "product.select" else "collection-detail"}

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

    def _save_agency(self, request, user) -> dict:
        expected = {"name", "owner", "agent", "phone", "address"}
        if set(request.inputs) != expected:
            return {"code": "VALIDATION", "message": "Complete the agency form."}
        limits = {"name": 150, "owner": 150, "agent": 150, "phone": 20, "address": 250}
        if any(not isinstance(request.inputs[key], str) or len(request.inputs[key]) > limit
               for key, limit in limits.items()):
            return {"code": "VALIDATION", "message": "An agency field is too long."}
        name = request.inputs["name"].strip()
        if not name:
            return {"code": "VALIDATION", "message": "Agency name is required."}
        fields = {key: request.inputs[key].strip() or None for key in expected}
        fields["name"] = name
        is_admin = user.rol == RolUsuario.ADMIN
        if request.param is None:
            if request.stateVersion != "0":
                return {"code": "STATE_CONFLICT", "message": "Reload the agency form."}
            row = self.repository.create_agency(fields, user.id, is_admin)
        else:
            if not isinstance(request.param, int) or request.param <= 0:
                return {"code": "REFUSED", "message": "Invalid agency."}
            previous = self.repository.agency(request.param, user.id, is_admin, lock=True)
            if not previous:
                return {"code": "REFUSED", "message": "Agency unavailable."}
            if str(previous["row_version"]) != request.stateVersion:
                return {"code": "STATE_CONFLICT", "message": "This agency changed. Reload and try again."}
            row = self.repository.update_agency(request.param, fields)
        return {"selectedId": row["id"] if request.param is None else request.param,
                "stateVersion": str(row["row_version"])}

    def _confirm_agency(self, request, user) -> dict:
        if (not isinstance(request.param, int) or request.param <= 0 or
                set(request.inputs) != {"action"} or
                request.inputs["action"] not in ("deactivate", "reactivate", "delete")):
            return {"code": "REFUSED", "message": "Action unavailable."}
        row = self.repository.agency(request.param, user.id, user.rol == RolUsuario.ADMIN, lock=True)
        if not row:
            return {"code": "REFUSED", "message": "Agency unavailable."}
        if str(row["row_version"]) != request.stateVersion:
            return {"code": "STATE_CONFLICT", "message": "This agency changed. Reload and try again."}
        action = request.inputs["action"]
        if (action == "deactivate" and str(row["estado"]) != "ACTIVO") or (
            action == "reactivate" and str(row["estado"]) != "INACTIVO"):
            return {"code": "REFUSED", "message": "Agency status changed."}
        updated = self.repository.change_agency(request.param, action)
        if updated is None:
            return {"code": "REFUSED", "message": "Agency has active guides."}
        return {"selectedId": request.param, "deleted": action == "delete",
                "stateVersion": str(updated["row_version"])}

    def _record_payment(self, request, user) -> dict:
        if (not isinstance(request.param, int) or request.param <= 0 or
                set(request.inputs) != {"paid"} or not isinstance(request.inputs["paid"], str)):
            return {"code": "VALIDATION", "message": "Enter the total paid amount."}
        try:
            paid = Decimal(request.inputs["paid"])
        except InvalidOperation:
            return {"code": "VALIDATION", "message": "Enter a valid amount."}
        if not paid.is_finite() or paid.as_tuple().exponent < -2:
            return {"code": "VALIDATION", "message": "Use at most two decimal places."}
        row = self.repository.collection(request.param, user.id, user.rol == RolUsuario.ADMIN, lock=True)
        if not row:
            return {"code": "REFUSED", "message": "Collection unavailable."}
        if str(row["row_version"]) != request.stateVersion:
            return {"code": "STATE_CONFLICT", "message": "This collection changed. Reload and try again."}
        if str(row["estado"]) == "ANULADA" or paid < 0 or paid > row["monto"]:
            return {"code": "VALIDATION", "message": "The total paid amount must be between zero and the collection total."}
        if paid == row["monto_pagado"]:
            return {"code": "VALIDATION", "message": "Enter a higher paid amount."}
        updated = self.repository.record_payment(request.param, paid)
        return {"stateVersion": str(updated["row_version"]), "selectedId": request.param}

    def _save_product(self, request) -> dict:
        if set(request.inputs) != {"name", "category", "price"}:
            return {"code": "VALIDATION", "message": "Complete the product form."}
        values = request.inputs
        if (not all(isinstance(values[key], str) for key in values) or
                not values["name"].strip() or len(values["name"]) > 100 or
                len(values["category"]) > 50):
            return {"code": "VALIDATION", "message": "Check the product name and category."}
        try:
            price = Decimal(values["price"])
        except InvalidOperation:
            return {"code": "VALIDATION", "message": "Enter a valid price."}
        if (not price.is_finite() or price < 0 or price > Decimal("99999999.99") or
                price.as_tuple().exponent < -2):
            return {"code": "VALIDATION", "message": "Enter a valid price with two decimal places."}
        fields = {"name": values["name"].strip(),
                  "category": values["category"].strip() or None, "price": price}
        if request.param is None:
            if request.stateVersion != "0":
                return {"code": "STATE_CONFLICT", "message": "Reload the product form."}
            row = self.repository.create_product(fields)
        else:
            if not isinstance(request.param, int) or request.param <= 0:
                return {"code": "REFUSED", "message": "Invalid product."}
            previous = self.repository.product(request.param, lock=True)
            if not previous:
                return {"code": "REFUSED", "message": "Product unavailable."}
            if str(previous["row_version"]) != request.stateVersion:
                return {"code": "STATE_CONFLICT", "message": "This product changed. Reload and try again."}
            row = self.repository.update_product(request.param, fields)
        return {"selectedId": row["id"] if request.param is None else request.param,
                "stateVersion": str(row["row_version"])}

    def _confirm_product(self, request) -> dict:
        if (not isinstance(request.param, int) or request.param <= 0 or
                set(request.inputs) != {"action"} or
                request.inputs["action"] not in ("deactivate", "reactivate", "delete")):
            return {"code": "REFUSED", "message": "Action unavailable."}
        row = self.repository.product(request.param, lock=True)
        if not row:
            return {"code": "REFUSED", "message": "Product unavailable."}
        if str(row["row_version"]) != request.stateVersion:
            return {"code": "STATE_CONFLICT", "message": "This product changed. Reload and try again."}
        action = request.inputs["action"]
        if (action == "deactivate" and str(row["estado"]) != "ACTIVO") or (
            action == "reactivate" and str(row["estado"]) != "INACTIVO"):
            return {"code": "REFUSED", "message": "Product status changed."}
        updated = self.repository.change_product(request.param, action)
        if updated is None:
            return {"code": "REFUSED", "message": "Product has active guides."}
        return {"selectedId": request.param, "deleted": action == "delete",
                "stateVersion": str(updated["row_version"])}
