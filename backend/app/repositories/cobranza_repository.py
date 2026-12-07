from sqlalchemy import case, select
from sqlalchemy.orm import Session

from app.enums.estado_cobranza import EstadoCobranza
from app.models.cobranza import Cobranza


class CobranzaRepository:

    def __init__(self, db: Session, *, autocommit: bool = True):
        self.db = db
        self.persist = db.commit if autocommit else db.flush

    def get_all(self):
        orden_estado = case(
            (Cobranza.estado == EstadoCobranza.PENDIENTE, 0),
            (Cobranza.estado == EstadoCobranza.COBRADO, 1),
            (Cobranza.estado == EstadoCobranza.ANULADA, 2),
            else_=3,
        )
        return self.db.scalars(
            select(Cobranza)
            .order_by(orden_estado, Cobranza.id.desc())
        ).all()

    def get_by_id(self, cobranza_id: int, *, lock: bool = False):
        stmt = select(Cobranza).where(Cobranza.id == cobranza_id)
        return self.db.scalar(stmt.with_for_update() if lock else stmt)

    def get_by_liquidacion_id(self, liquidacion_id: int, *, lock: bool = False):
        stmt = select(Cobranza).where(Cobranza.liquidacion_id == liquidacion_id)
        return self.db.scalar(stmt.with_for_update() if lock else stmt)

    def create(
        self,
        liquidacion_id: int,
        monto,
        monto_pagado,
        monto_pendiente,
        estado
    ):
        cobranza = Cobranza(
            liquidacion_id=liquidacion_id,
            monto=monto,
            monto_pagado=monto_pagado,
            monto_pendiente=monto_pendiente,
            estado=estado
        )

        self.db.add(cobranza)
        self.persist()
        self.db.refresh(cobranza)

        return cobranza

    def update(self, cobranza: Cobranza):
        self.persist()
        self.db.refresh(cobranza)

        return cobranza

    def save(self, cobranza: Cobranza):
        self.persist()
        self.db.refresh(cobranza)

        return cobranza