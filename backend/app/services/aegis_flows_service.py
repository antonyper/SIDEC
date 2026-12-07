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
