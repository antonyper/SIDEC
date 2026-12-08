from collections import defaultdict
from datetime import datetime, time
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

from pydantic import ValidationError
from sqlalchemy.exc import DataError, IntegrityError

from app.enums.estado_guia import EstadoGuia
from app.enums.rol_usuario import RolUsuario
from app.repositories.cobranza_repository import CobranzaRepository
from app.repositories.guia_repository import GuiaRepository
from app.repositories.liquidacion_repository import LiquidacionRepository
from app.repositories.reporte_repository import ReporteRepository
from app.schemas.detalle_guia_schema import DetalleGuiaUpdate
from app.schemas.detalle_liquidacion_schema import DetalleLiquidacionCreate
from app.schemas.guia_schema import GuiaUpdate
from app.schemas.liquidacion_schema import LiquidacionCreate
from app.services.guia_service import GuiaService
from app.services.liquidacion_service import LiquidacionService
from app.services.pdf_service import generar_pdf_guia, generar_pdf_liquidacion


LIQUIDATABLE = ("EN_VENTA", "PENDIENTE_LIQUIDACION", "PARCIALMENTE_LIQUIDADA")
EVENT_VIEWS = {
    "guide.update": "guide-edit",
    "guide.annul": "record-confirm",
    "guide.reactivate": "record-confirm",
    "liquidation.create": "liquidation-form",
    "liquidation.annul": "record-confirm",
}
LIMA = ZoneInfo("America/Lima")


def refusal(message, code="VALIDATION"):
    return {"code": code, "message": message}


def money_cents(value):
    return int(value * 100)


class AegisFlowsService:
    def __init__(self, repository):
        self.repository = repository
        # The router owns the transaction. The shared repositories only flush.
        self.guides = GuiaRepository(repository.db, autocommit=False)
        self.liquidations = LiquidacionRepository(repository.db, autocommit=False)
        self.collections = CobranzaRepository(repository.db, autocommit=False)
        self.liquidation_service = LiquidacionService(self.liquidations, self.guides, self.collections)

    def guide_edit(self, record_id, user, query):
        is_admin = user.rol == RolUsuario.ADMIN
        row = self.repository.scoped_record("guides", record_id, user.id, is_admin)
        if not row or row["status"] == "ANULADA":
            return refusal("Guide unavailable.", "NOT_FOUND")
        guide = self.guides.get_by_id(record_id)
        agencies, products = self.repository.guide_edit_choices(user.id, is_admin, query)
        if len(agencies) > 512:
            return refusal("Too many agencies for this form.", "LIMIT")
        locked = {line.detalle_guia_id for line in self.liquidations.get_detalles_liquidados_by_guia(record_id)}
        return {"stateVersion": str(row["row_version"]), "state": {
            "id": record_id, "number": guide.numero_guia, "date": guide.fecha.isoformat(),
            "agency": str(guide.agencia_id), "status": row["status"], "notes": guide.observacion or "",
            "agencies": [{"key": str(a["id"]), "label": a["nombre"]} for a in agencies],
            "products": [{"key": str(p["id"]), "label": p["nombre"], "price": str(p["precio"])}
                         for p in products],
            "lines": [
                {"id": str(d.id), "product": str(d.producto_id), "name": d.producto.nombre,
                 "qty": format(d.cantidad.normalize(), "f"), "price": str(d.precio),
                 "rate": str(d.porcentaje_cobro), "locked": d.id in locked}
                for d in sorted(guide.detalles, key=lambda d: d.id)
            ],
        }}

    def liquidation_form(self, record_id, user, query, page, size):
        is_admin = user.rol == RolUsuario.ADMIN
        state = {"date": datetime.now(LIMA).date().isoformat()}
        if record_id is None:
            rows = self.repository.catalog("guides", query, page, size, user.id, is_admin, "LIQUIDATABLE")
            state.update(choices=[{"id": str(r["id"]), "label": f'{r["code"]} — {r["detail"]}',
                                   "agency": r["name"]} for r in rows],
                         page=page, total=rows[0]["total"] if rows else 0)
            return {"stateVersion": "0", "state": state}
        row = self.repository.scoped_record("guides", record_id, user.id, is_admin)
        if not row or row["status"] not in LIQUIDATABLE:
            return refusal("Guide unavailable.", "NOT_FOUND")
        guide = self.liquidation_service.get_guia_para_liquidar(record_id)
        state.update(id=record_id, number=guide["numero_guia"], agency=guide["agencia"],
                     lines=[{"id": str(d["detalle_guia_id"]), "name": d["producto"],
                             "qty": int(d["cantidad"]), "price": str(d["precio"]),
                             "rate": str(d["porcentaje_cobro"]), "unit": str(d["precio_a_liquidar"])}
                            for d in sorted(guide["detalles"], key=lambda d: d["detalle_guia_id"])])
        return {"stateVersion": str(row["row_version"]), "state": state}

    def event(self, event, request, user, *, replay=None):
        if user.rol not in (RolUsuario.ADMIN, RolUsuario.OPERADOR):
            return refusal("Action unavailable.", "REFUSED")
        is_admin = user.rol == RolUsuario.ADMIN
        record_id = request.param
        if record_id is None or not 0 < record_id <= 2147483647:
            return refusal("Record unavailable.", "REFUSED")
        kind = "liquidations" if event == "liquidation.annul" else "guides"
        row = self.repository.scoped_record(kind, record_id, user.id, is_admin, lock=True)
        if not row:
            return refusal("Record unavailable.", "REFUSED")
        if replay is not None:
            return replay
        if request.stateVersion != str(row["row_version"]):
            return refusal("This record has changed. Refresh and try again.", "STATE_CONFLICT")

        fields = request.inputs
        # The savepoint allows a concurrent uniqueness failure to be reported and recorded
        # without persisting any partial mutation or releasing the outer event claim.
        try:
            with self.repository.db.begin_nested():
                if event == "guide.update":
                    record = self._update_guide(fields, row, user, is_admin)
                elif event == "liquidation.create":
                    if row["status"] not in LIQUIDATABLE:
                        return refusal("Guide unavailable.", "REFUSED")
                    record = self._create_liquidation(fields, record_id)
                    kind = "liquidations"
                elif fields:
                    return refusal("Action unavailable.")
                elif event == "liquidation.annul":
                    record = self.liquidation_service.anular(record_id)
                elif event == "guide.annul":
                    record = GuiaService(self.guides).delete(record_id)
                else:
                    record = GuiaService(self.guides).reactivar(record_id)
        except ValidationError:
            return refusal("Check the form fields.")
        except ValueError as error:
            return refusal(str(error))
        except IntegrityError as error:
            constraint = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
            if event == "guide.update" and constraint == "guia_numero_guia_key":
                return refusal(f"Ya existe otra guía con el número '{fields['number'].strip()}'.")
            return refusal("The record could not be saved.")
        except DataError:
            return refusal("Check the amounts and quantities.")
        updated = self.repository.scoped_record(kind, record.id, user.id, is_admin)
        return {"selectedId": record.id, "stateVersion": str(updated["row_version"])}

    def _update_guide(self, fields, row, user, is_admin):
        if row["status"] == "ANULADA":
            raise ValueError("El estado 'Anulada' no se cambia editando la guía: usa el botón Anular o Reactivar.")
        if set(fields) != {"number", "date", "agency", "status", "notes", "lines"}:
            raise ValueError("Check the guide fields.")
        number = fields["number"]
        if not isinstance(number, str) or not number.strip():
            raise ValueError("Enter a guide number.")
        number = number.strip()
        if len(number) > 10 or not number.isprintable():
            raise ValueError("Enter a valid guide number and notes.")
        agency = fields["agency"]
        if not isinstance(agency, str) or not agency.isascii() or not agency.isdecimal() or len(agency) > 10:
            raise ValueError("Choose an agency.")
        agency_id = int(agency)
        if not 0 < agency_id <= 2147483647 or not self.repository.scoped_edit_agency(
            agency_id, user.id, is_admin, lock=True
        ):
            raise ValueError("Agency unavailable.")
        status = fields["status"]
        if status not in (*LIQUIDATABLE, "LIQUIDADA"):
            raise ValueError("Check the guide fields.")
        lines = fields["lines"]
        if not isinstance(lines, list) or not lines:
            raise ValueError("The guide must have at least one product.")
        details = [DetalleGuiaUpdate.model_validate(raw) for raw in lines]
        for line in details:
            if (not 0 < line.producto_id <= 2147483647 or not 0 < line.cantidad <= 99999999 or
                line.precio is None or not self._decimal(line.precio, Decimal("99999999.99")) or
                line.porcentaje_cobro is None or not self._decimal(line.porcentaje_cobro, Decimal("100"))):
                raise ValueError("Check the quantity, price, and percentage in every line.")
        product_ids = {line.producto_id for line in details}
        if set(self.repository.editable_products(list(product_ids), row["id"])) != product_ids:
            raise ValueError("A product is unavailable.")
        return GuiaService(self.guides).update(row["id"], GuiaUpdate(
            numero_guia=number, fecha=self._date(fields["date"]), agencia_id=agency_id,
            estado=EstadoGuia(status), observacion=self._notes(fields["notes"]), detalles=details,
        ))

    def _create_liquidation(self, fields, record_id):
        if set(fields) != {"date", "notes", "paid", "lines"}:
            raise ValueError("Check the liquidation fields.")
        lines = fields["lines"]
        if not isinstance(lines, list) or not lines:
            raise ValueError("La liquidación debe contener al menos un producto.")
        details = [DetalleLiquidacionCreate.model_validate(raw) for raw in lines]
        for line in details:
            if not 0 < line.detalle_guia_id <= 2147483647:
                raise ValueError("Line unavailable.")
            if line.precio_a_liquidar is not None and not self._decimal(
                line.precio_a_liquidar, Decimal("99999999.99")
            ):
                raise ValueError("Enter a valid liquidation price.")
        paid = fields["paid"]
        if not isinstance(paid, str) or len(paid) > 12:
            raise ValueError("Enter a valid payment on account.")
        try:
            amount = Decimal(paid or "0")
        except InvalidOperation as error:
            raise ValueError("Enter a valid payment on account.") from error
        if not amount.is_finite() or amount.as_tuple().exponent < -2 or abs(amount) > Decimal("99999999.99"):
            raise ValueError("Enter a valid payment on account.")
        return self.liquidation_service.create(LiquidacionCreate(
            guia_id=record_id, fecha=self._date(fields["date"]), observacion=self._notes(fields["notes"]),
            detalles=details, pago_a_cuenta=amount,
        ))

    @staticmethod
    def _decimal(value, maximum):
        return value.is_finite() and 0 <= value <= maximum and value.as_tuple().exponent >= -2

    @staticmethod
    def _date(value):
        try:
            return datetime.strptime(value, "%Y-%m-%d").date()
        except (TypeError, ValueError) as error:
            raise ValueError("Enter a valid date.") from error

    @staticmethod
    def _notes(value):
        if not isinstance(value, str) or len(value) > 500 or "\x00" in value:
            raise ValueError("Enter valid notes.")
        return value

    def pdf(self, kind, record_id, user):
        if user.rol not in (RolUsuario.ADMIN, RolUsuario.OPERADOR):
            return None
        if not self.repository.scoped_record(kind, record_id, user.id, user.rol == RolUsuario.ADMIN):
            return None
        if kind == "guides":
            guide = self.guides.get_by_id(record_id)
            return generar_pdf_guia(guide), f"guia-{guide.numero_guia}.pdf"
        liquidation = self.liquidations.get_by_id(record_id)
        collection = self.collections.get_by_liquidacion_id(record_id)
        return generar_pdf_liquidacion(liquidation, collection), f"liquidacion-{record_id}.pdf"

    def resumen_guias(self):
        reports = ReporteRepository(self.repository.db)
        data = reports.resumen_guias()
        order = ("EN_VENTA", "PENDIENTE_LIQUIDACION", "PARCIALMENTE_LIQUIDADA", "LIQUIDADA", "ANULADA")
        counts = {row["estado"]: row["cantidad"] for row in data["por_estado"]}
        return {"stateVersion": "0", "state": {
            "totalGuias": data["total_guias"],
            "valorTotal": money_cents(data["valor_total_entregado"]),
            "estados": [{"id": estado, "value": counts.get(estado, 0)} for estado in order],
        }}

    def resumen_periodo(self):
        reports = ReporteRepository(self.repository.db)
        data = reports.resumen_periodo(None, None)
        return {"stateVersion": "0", "state": {
            "guiasEmitidas": data["guias_emitidas"],
            "valorEntregado": money_cents(data["valor_entregado"]),
            "totalLiquidado": money_cents(data["total_liquidado"]),
            "totalCobrado": money_cents(data["total_cobrado"]),
            "totalPendiente": money_cents(data["total_pendiente"]),
        }}

    @staticmethod
    def _page(rows, page, size):
        offset = (page - 1) * size
        return rows[offset:offset + size], offset + size < len(rows)

    def cobranzas_por_periodo(self, page, size):
        reports = ReporteRepository(self.repository.db)
        rows = reports.cobranzas_por_periodo(None, None)
        page_rows, has_next = self._page(rows, page, size)
        items = [{"id": str(row["liquidacion_id"]), "date": row["fecha"].isoformat(),
                  "agency": row["agencia"], "amount": money_cents(row["monto"]),
                  "paid": money_cents(row["monto_pagado"]), "pending": money_cents(row["monto_pendiente"]),
                  "status": row["estado"].value} for row in page_rows]
        return {"stateVersion": "0", "state": {"items": items, "total": len(rows),
                "page": page, "hasNext": has_next}}

    def _guias_por_estados(self, estados, page, size):
        reports = ReporteRepository(self.repository.db)
        rows = reports.guias_por_estados(estados)
        page_rows, has_next = self._page(rows, page, size)
        items = [{"id": str(row["guia_id"]), "number": row["numero_guia"], "date": row["fecha"].isoformat(),
                  "agency": row["agencia"], "status": row["estado"].value,
                  "days": row["dias_transcurridos"]} for row in page_rows]
        return {"stateVersion": "0", "state": {"items": items, "total": len(rows),
                "page": page, "hasNext": has_next}}

    def guias_pendientes(self, page, size):
        return self._guias_por_estados([EstadoGuia.EN_VENTA], page, size)

    def guias_pendientes_liquidacion(self, page, size):
        return self._guias_por_estados(
            [EstadoGuia.PENDIENTE_LIQUIDACION, EstadoGuia.PARCIALMENTE_LIQUIDADA], page, size)

    def desempeno_agencias(self, page, size):
        reports = ReporteRepository(self.repository.db)
        rows = reports.desempeno_agencias(None, None)
        page_rows, has_next = self._page(rows, page, size)
        items = [{"id": str(row["agencia_id"]), "code": row["codigo"], "agency": row["agencia"],
                  "guides": row["total_guias"], "sold": money_cents(row["total_vendido"]),
                  "collected": money_cents(row["total_cobrado"]),
                  "pending": money_cents(row["deuda_pendiente"])} for row in page_rows]
        return {"stateVersion": "0", "state": {"items": items, "total": len(rows),
                "page": page, "hasNext": has_next}}

    def deuda_pendiente(self, page, size):
        reports = ReporteRepository(self.repository.db)
        data = reports.deuda_pendiente()
        buckets = [("0-15", 0), ("16-30", 0), ("31-60", 0), ("60+", 0)]
        bucket_sums = [0, 0, 0, 0]
        for item in data["items"]:
            days = item["dias_pendiente"]
            index = 0 if days <= 15 else 1 if days <= 30 else 2 if days <= 60 else 3
            bucket_sums[index] += money_cents(item["monto_pendiente"])
        page_rows, has_next = self._page(data["items"], page, size)
        items = [{"id": str(row["cobranza_id"]), "guide": row["numero_guia"], "agency": row["agencia"],
                  "date": row["fecha"].isoformat(), "days": row["dias_pendiente"],
                  "pending": money_cents(row["monto_pendiente"])} for row in page_rows]
        return {"stateVersion": "0", "state": {
            "total": money_cents(data["total_pendiente"]), "count": len(data["items"]),
            "buckets": [(label, bucket_sums[i]) for i, (label, _) in enumerate(buckets)],
            "items": items, "page": page, "hasNext": has_next}}

    def por_producto(self, page, size):
        reports = ReporteRepository(self.repository.db)
        rows = reports.reporte_por_producto()
        page_rows, has_next = self._page(rows, page, size)
        items = [{"id": str(row["producto_id"]), "code": row["codigo"], "product": row["producto"],
                  "delivered": row["cantidad_entregada"], "sold": row["cantidad_vendida"],
                  "soldRate": str(row["porcentaje_venta"]), "income": money_cents(row["ingresos"]),
                  "stock": str(row["stock_actual"])} for row in page_rows]
        return {"stateVersion": "0", "state": {"items": items, "total": len(rows),
                "page": page, "hasNext": has_next}}

    def agencias_report(self, page, size):
        reports = ReporteRepository(self.repository.db)
        rows = reports.reporte_agencias()
        page_rows, has_next = self._page(rows, page, size)
        items = [{"id": str(row["agencia_id"]), "code": row["codigo"], "agency": row["agencia"],
                  "owner": row["propietario"] or "—", "agent": row["agente"] or "—",
                  "status": row["estado"], "guides": row["total_guias"],
                  "activeGuides": row["guias_activas"]} for row in page_rows]
        return {"stateVersion": "0", "state": {"items": items, "total": len(rows),
                "page": page, "hasNext": has_next}}

    def kardex_inventario(self, product_id, page, size):
        reports = ReporteRepository(self.repository.db)
        rows = reports.kardex_inventario(product_id, None, None)
        page_rows, has_next = self._page(rows, page, size)
        items = [{"id": f'{row["fecha"].isoformat()}-{index}', "date": row["fecha"].isoformat(),
                  "product": row["producto"], "type": row["tipo"], "quantity": str(row["cantidad"]),
                  "notes": row["observacion"] or "—"} for index, row in enumerate(page_rows)]
        products = self.repository.products("", "ACTIVO", 1, 120)
        return {"stateVersion": "0", "state": {"items": items, "total": len(rows), "page": page,
                "hasNext": has_next, "product": str(product_id) if product_id else "",
                "products": [{"key": str(row["id"]), "label": row["nombre"]} for row in products]}}

    def ranking_agencias_venta(self, page, size):
        reports = ReporteRepository(self.repository.db)
        rows = reports.ranking_agencias_venta(None, None)
        page_rows, has_next = self._page(rows, page, size)
        items = [{"id": str(row["agencia_id"]), "agency": row["agencia"],
                  "delivered": row["unidades_entregadas"], "sold": row["unidades_vendidas"],
                  "returned": row["unidades_devueltas"],
                  "soldRate": str(row["porcentaje_venta"])} for row in page_rows]
        return {"stateVersion": "0", "state": {"items": items, "total": len(rows),
                "page": page, "hasNext": has_next}}

    def guias_por_vencer(self, page, size):
        reports = ReporteRepository(self.repository.db)
        rows = reports.guias_por_vencer()
        page_rows, has_next = self._page(rows, page, size)
        items = [{"id": str(row["guia_id"]), "number": row["numero_guia"], "date": row["fecha"].isoformat(),
                  "agency": row["agencia"], "elapsed": row["dias_transcurridos"],
                  "remaining": row["dias_restantes"]} for row in page_rows]
        return {"stateVersion": "0", "state": {"items": items, "total": len(rows),
                "page": page, "hasNext": has_next}}

    def distribucion(self, page, size):
        reports = ReporteRepository(self.repository.db)
        data = reports.reporte_distribucion(None, None, None)
        columns = data["columnas"][:30]
        page_rows, has_next = self._page(data["filas"], page, size)
        items = [{"id": str(row["agencia_id"]), "agency": row["agencia"], "total": row["total"],
                  "values": ", ".join(str(v) for v in row["valores"][:30])} for row in page_rows]
        return {"stateVersion": "0", "state": {
            "columns": ", ".join(col["producto"] for col in columns),
            "items": items, "total": len(data["filas"]), "page": page, "hasNext": has_next,
            "grandTotal": str(data["total_general"])}}

    def detalle_por_agencia_report(self, page, size):
        reports = ReporteRepository(self.repository.db)
        data = reports.detalle_por_agencia(None, None)
        rows = []
        guides_seen = {}
        now = datetime.now(LIMA).timestamp()
        for group in data["grupos"]:
            for line in group["detalles"]:
                guide_id = line["guia_id"]
                if guide_id not in guides_seen:
                    midnight = datetime.combine(line["fecha"], time.min, tzinfo=LIMA).timestamp()
                    elapsed = (now - midnight) // 86400
                    guides_seen[guide_id] = {"status": line["estado_guia"], "elapsed": elapsed}
                rows.append({"id": f'{group["agencia_id"]}-{line["guia_id"]}-{line["producto_id"]}',
                             "agency": group["agencia"], "guide": line["numero_guia"],
                             "product": line["producto"], "quantity": line["cantidad"],
                             "estimate": money_cents(line["x_estimado"])})
        en_venta = sum(1 for g in guides_seen.values() if g["status"] == "EN_VENTA")
        near_due = sum(1 for g in guides_seen.values() if g["status"] == "EN_VENTA" and 25 <= g["elapsed"] <= 30)
        overdue = sum(1 for g in guides_seen.values() if g["elapsed"] > 30)
        partial = sum(1 for g in guides_seen.values() if g["status"] == "PARCIALMENTE_LIQUIDADA")
        page_rows, has_next = self._page(rows, page, size)
        return {"stateVersion": "0", "state": {
            "enVenta": en_venta, "nearDue": near_due, "overdue": overdue, "partial": partial,
            "totalGuides": len(guides_seen), "grandTotal": money_cents(data["total_general"]),
            "items": page_rows, "total": len(rows), "page": page, "hasNext": has_next}}

    def top_agencias_productos(self):
        reports = ReporteRepository(self.repository.db)
        rows = list(reports.top_agencias_por_productos())[:10]
        scale = max((row["cantidad_productos"] for row in rows), default=0)
        return {"stateVersion": "0", "state": {"items": [
            {"id": str(row["agencia_id"]), "agency": row["agencia"],
             "products": row["cantidad_productos"], "scale": max(scale, 1)} for row in rows]}}

    def dashboard(self, page, size):
        reports = ReporteRepository(self.repository.db)
        debt = reports.deuda_pendiente()
        estimates = reports.detalle_por_agencia(None, None)
        now = datetime.now(LIMA).timestamp()
        months, states, debtors = defaultdict(int), defaultdict(int), defaultdict(int)
        late, late_estimate, agencies = set(), 0, []
        for group in estimates["grupos"]:
            guides, products = set(), set()
            for line in group["detalles"]:
                guides.add(line["guia_id"])
                products.add(line["producto_id"])
                value = money_cents(line["x_estimado"])
                months[line["fecha"].strftime("%Y-%m")] += value
                states[line["estado_guia"]] += value
                midnight = datetime.combine(line["fecha"], time.min, tzinfo=LIMA).timestamp()
                if (now - midnight) // 86400 > 30:
                    late.add(line["guia_id"])
                    late_estimate += value
            agencies.append({"id": str(group["agencia_id"]), "name": group["agencia"],
                             "guides": len(guides), "products": len(products),
                             "amount": money_cents(group["total_entregado"])})
        for item in debt["items"]:
            debtors[item["agencia"]] += money_cents(item["monto_pendiente"])
        top = sorted(debtors.items(), key=lambda item: item[1], reverse=True)[:10]
        agencies.sort(key=lambda item: item["amount"], reverse=True)
        offset = (page - 1) * size
        return {"stateVersion": "0", "state": {
            "estimate": money_cents(estimates["total_general"]), "debt": money_cents(debt["total_pendiente"]),
            "late": len(late), "lateEstimate": late_estimate,
            "months": sorted(months.items())[offset:offset + size], "monthScale": max(months.values(), default=0),
            "states": [(key, states[key]) for key in LIQUIDATABLE if states[key] > 0],
            "debtors": top, "agencies": agencies[offset:offset + size],
            "page": page, "hasNext": offset + size < max(len(months), len(agencies)),
        }}
