from datetime import date, datetime
from decimal import Decimal
from enum import Enum

from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.models.agencia import Agencia
from app.models.cobranza import Cobranza
from app.models.detalle_guia import DetalleGuia
from app.models.detalle_liquidacion import DetalleLiquidacion
from app.models.guia import Guia
from app.models.liquidacion import Liquidacion
from app.models.movimiento_inventario import MovimientoInventario
from app.models.producto import Producto
from app.models.usuario import Usuario

# (clave de salida, modelo, columnas excluidas)
TABLAS_EXPORTABLES = [
    ("agencias", Agencia, set()),
    ("productos", Producto, set()),
    ("guias", Guia, set()),
    ("detalle_guia", DetalleGuia, set()),
    ("liquidaciones", Liquidacion, set()),
    ("detalle_liquidaciones", DetalleLiquidacion, set()),
    ("cobranzas", Cobranza, set()),
    ("movimientos_inventario", MovimientoInventario, set()),
    ("usuarios", Usuario, {"password_hash"}),
]


def _serializar_valor(valor):
    if isinstance(valor, Decimal):
        return float(valor)
    if isinstance(valor, (datetime, date)):
        return valor.isoformat()
    if isinstance(valor, Enum):
        return valor.value
    return valor


def exportar_base_datos(db: Session) -> dict:
    """Vuelca todas las tablas de negocio a un dict serializable, sin contraseñas."""
    data: dict[str, list[dict]] = {}
    for clave, modelo, excluidas in TABLAS_EXPORTABLES:
        columnas = [c.name for c in inspect(modelo).mapper.columns if c.name not in excluidas]
        filas = db.query(modelo).order_by(modelo.id).all()
        data[clave] = [{col: _serializar_valor(getattr(fila, col)) for col in columnas} for fila in filas]
    return data
