from datetime import date, timedelta

from sqlalchemy import select, delete, func, update, Integer
from sqlalchemy.orm import Session, selectinload
from sqlalchemy.orm.attributes import flag_modified

from app.models.guia import Guia
from app.models.detalle_guia import DetalleGuia
from app.models.detalle_liquidacion import DetalleLiquidacion
from app.models.liquidacion import Liquidacion
from app.models.agencia import Agencia
from app.models.movimiento_inventario import MovimientoInventario

from app.schemas.guia_schema import GuiaCreate, GuiaUpdate

from app.enums.estado_guia import EstadoGuia
from app.enums.estado_liquidacion import EstadoLiquidacion
from app.enums.tipo_movimiento_inventario import TipoMovimientoInventario


class GuiaRepository:

    def __init__(self, db: Session, *, autocommit: bool = True):
        self.db = db
        self.persist = db.commit if autocommit else db.flush

    # ==========================
    # Queries
    # ==========================

    def get_all(self):
        return self.db.scalars(
            select(Guia)
            .options(
                selectinload(Guia.detalles)
            )
            .order_by(Guia.id.desc())
        ).all()

    def get_by_id(self, guia_id: int, *, lock: bool = False):
        stmt = select(Guia).options(selectinload(Guia.detalles)).where(Guia.id == guia_id)
        return self.db.scalar(stmt.with_for_update() if lock else stmt)

    def get_max_numero_guia(self) -> int | None:
        return self.db.scalar(
            select(func.max(func.cast(func.substr(Guia.numero_guia, 2), Integer)))
        )

    def get_by_numero_guia(self, numero_guia: str):
        return self.db.scalar(
            select(Guia).where(Guia.numero_guia == numero_guia)
        )

    # ==========================
    # Create
    # ==========================

    def create(
        self,
        guia_data: GuiaCreate,
        numero_guia: str
    ):
        guia = Guia(
            numero_guia=numero_guia,
            fecha=guia_data.fecha,
            agencia_id=guia_data.agencia_id,
            observacion=guia_data.observacion
        )

        self.db.add(guia)

        self.db.flush()

        detalles_creados = []

        for detalle in guia_data.detalles:
            detalle_guia = DetalleGuia(
                guia_id=guia.id,
                producto_id=detalle.producto_id,
                cantidad=detalle.cantidad,
                precio=detalle.precio,
                porcentaje_cobro=detalle.porcentaje_cobro
            )
            self.db.add(detalle_guia)
            detalles_creados.append(detalle_guia)

        self.db.flush()

        agencia = self.db.get(Agencia, guia_data.agencia_id)

        for detalle_guia in detalles_creados:
            self.db.add(
                MovimientoInventario(
                    producto_id=detalle_guia.producto_id,
                    tipo=TipoMovimientoInventario.SALIDA_GUIA,
                    cantidad=detalle_guia.cantidad,
                    fecha=guia_data.fecha,
                    observacion=agencia.nombre if agencia else None,
                    detalle_guia_id=detalle_guia.id,
                )
            )

        self.persist()

        self.db.refresh(guia)

        return guia

    # ==========================
    # Update
    # ==========================

    def _validate_details(self, guia: Guia, data: GuiaUpdate, current: dict) -> tuple[set, set]:
        received = set()
        locked = set()
        for line in data.detalles:
            detail_id = line.detalle_guia_id
            if detail_id is None:
                continue
            if detail_id in received:
                raise ValueError(f"El detalle de guía {detail_id} está repetido.")
            received.add(detail_id)
            detail = current.get(detail_id)
            if not detail:
                raise ValueError(f"El detalle de guía {detail_id} no pertenece a la guía {guia.id}.")
            if self.get_liquidacion_activa_by_detalle_guia(detail_id):
                locked.add(detail_id)
                if (detail.producto_id, detail.cantidad, detail.precio, detail.porcentaje_cobro) != (
                    line.producto_id, line.cantidad, line.precio, line.porcentaje_cobro
                ):
                    raise ValueError(
                        f"No se puede modificar el detalle de guía {detail_id} porque tiene una liquidación activa."
                    )
        for detail_id in current.keys() - received:
            if self.get_liquidacion_activa_by_detalle_guia(detail_id):
                raise ValueError(
                    f"No se puede eliminar el detalle de guía {detail_id} porque tiene una liquidación activa."
                )
        return received, locked

    def update(self, guia: Guia, guia_data: GuiaUpdate):
        if guia_data.numero_guia is not None and guia_data.numero_guia != guia.numero_guia:
            if self.get_by_numero_guia(guia_data.numero_guia):
                raise ValueError(
                    f"Ya existe otra guía con el número '{guia_data.numero_guia}'."
                )
        if guia_data.agencia_id is not None and guia_data.agencia_id != guia.agencia_id:
            if not self.db.get(Agencia, guia_data.agencia_id):
                raise ValueError("La agencia seleccionada no existe.")

        detalles_actuales = {detalle.id: detalle for detalle in guia.detalles}
        if guia_data.detalles is not None:
            ids_recibidos, ids_liquidados = self._validate_details(guia, guia_data, detalles_actuales)
        for field, value in guia_data.model_dump(exclude={"detalles"}, exclude_none=True).items():
            setattr(guia, field, value)
        # Detail-only edits must also increment the guide version.
        flag_modified(guia, "estado")

        if guia_data.detalles is not None:
            for detalle_data in guia_data.detalles:

                detalle_id = detalle_data.detalle_guia_id

                if detalle_id is None:
                    # Línea nueva: se agrega un detalle de guía adicional.
                    detalle_guia_nuevo = DetalleGuia(
                        guia_id=guia.id,
                        producto_id=detalle_data.producto_id,
                        cantidad=detalle_data.cantidad,
                        precio=detalle_data.precio,
                        porcentaje_cobro=detalle_data.porcentaje_cobro,
                    )
                    self.db.add(detalle_guia_nuevo)
                    self.db.flush()

                    agencia = self.db.get(Agencia, guia.agencia_id)

                    self.db.add(
                        MovimientoInventario(
                            producto_id=detalle_guia_nuevo.producto_id,
                            tipo=TipoMovimientoInventario.SALIDA_GUIA,
                            cantidad=detalle_guia_nuevo.cantidad,
                            fecha=guia.fecha,
                            observacion=agencia.nombre if agencia else None,
                            detalle_guia_id=detalle_guia_nuevo.id,
                        )
                    )
                    continue

                if detalle_id in ids_liquidados:
                    continue
                detalle = detalles_actuales[detalle_id]
                producto_id_anterior = detalle.producto_id
                cantidad_anterior = detalle.cantidad

                detalle.producto_id = detalle_data.producto_id
                detalle.cantidad = detalle_data.cantidad
                detalle.precio = detalle_data.precio
                detalle.porcentaje_cobro = (
                    detalle_data.porcentaje_cobro
                )

                if (
                    producto_id_anterior != detalle.producto_id
                    or cantidad_anterior != detalle.cantidad
                ):
                    self.db.add(
                        MovimientoInventario(
                            producto_id=producto_id_anterior,
                            tipo=TipoMovimientoInventario.DEVOLUCION,
                            cantidad=cantidad_anterior,
                            fecha=guia.fecha,
                            observacion="Ajuste por edición de guía",
                            detalle_guia_id=detalle.id,
                        )
                    )
                    self.db.add(
                        MovimientoInventario(
                            producto_id=detalle.producto_id,
                            tipo=TipoMovimientoInventario.SALIDA_GUIA,
                            cantidad=detalle.cantidad,
                            fecha=guia.fecha,
                            observacion="Ajuste por edición de guía",
                            detalle_guia_id=detalle.id,
                        )
                    )

            # Detalles que existían pero ya no vienen en el request
            for detalle_id, detalle in detalles_actuales.items():

                if detalle_id not in ids_recibidos:

                    self.db.add(
                        MovimientoInventario(
                            producto_id=detalle.producto_id,
                            tipo=TipoMovimientoInventario.DEVOLUCION,
                            cantidad=detalle.cantidad,
                            fecha=guia.fecha,
                            observacion="Línea eliminada de la guía",
                            detalle_guia_id=detalle.id,
                        )
                    )
                    self.db.flush()

                    self.db.delete(detalle)

        self.persist()
        self.db.refresh(guia)

        return guia

    # ==========================
    # Delete
    # ==========================

    def delete(
        self,
        guia: Guia
    ):
        self.db.delete(guia)

        self.persist()

    def update_estado(
        self,
        guia: Guia,
        estado: EstadoGuia
    ):
        guia.estado = estado
        # The set of liquidated lines can change while the guide stays partial.
        flag_modified(guia, "estado")
        self.persist()
        self.db.refresh(guia)

        return guia

    def registrar_devolucion_por_anulacion(self, guia: Guia) -> None:
        """Al anular una guía, todo lo entregado regresa al stock del almacén."""
        for detalle in guia.detalles:
            self.db.add(
                MovimientoInventario(
                    producto_id=detalle.producto_id,
                    tipo=TipoMovimientoInventario.DEVOLUCION,
                    cantidad=detalle.cantidad,
                    fecha=date.today(),
                    observacion="Guía anulada",
                    detalle_guia_id=detalle.id,
                )
            )

        self.persist()

    def registrar_salida_por_reactivacion(self, guia: Guia) -> None:
        """Al reactivar una guía anulada, lo que había regresado al stock vuelve a salir."""
        for detalle in guia.detalles:
            self.db.add(
                MovimientoInventario(
                    producto_id=detalle.producto_id,
                    tipo=TipoMovimientoInventario.SALIDA_GUIA,
                    cantidad=detalle.cantidad,
                    fecha=date.today(),
                    observacion="Guía reactivada",
                    detalle_guia_id=detalle.id,
                )
            )

        self.persist()

    def actualizar_guias_pendientes_vencidas(self) -> int:
        """Marca para liquidación las guías en venta cuya fecha supera los 30 días."""
        result = self.db.execute(
            update(Guia)
            .where(
                Guia.estado == EstadoGuia.EN_VENTA,
                Guia.fecha < func.current_date() - timedelta(days=30),
            )
            .values(estado=EstadoGuia.PENDIENTE_LIQUIDACION)
        )
        self.persist()

        return result.rowcount
    
    def get_liquidacion_activa_by_detalle_guia(
        self,
        detalle_guia_id: int
    ):
        return self.db.scalar(
            select(DetalleLiquidacion)
            .join(
                Liquidacion,
                Liquidacion.id == DetalleLiquidacion.liquidacion_id
            )
            .where(
                DetalleLiquidacion.detalle_guia_id == detalle_guia_id,
                Liquidacion.estado == EstadoLiquidacion.LIQUIDADO
            )
        )
