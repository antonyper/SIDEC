"""set null on delete for movimientos_inventario detalle fks

Revision ID: a1b2c3d4e5f6
Revises: 9300640d7a34
Create Date: 2026-11-15 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "9300640d7a34"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_constraint(
        "movimientos_inventario_detalle_guia_id_fkey",
        "movimientos_inventario",
        type_="foreignkey",
    )
    op.create_foreign_key(
        "movimientos_inventario_detalle_guia_id_fkey",
        "movimientos_inventario",
        "detalle_guia",
        ["detalle_guia_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.drop_constraint(
        "movimientos_inventario_detalle_liquidacion_id_fkey",
        "movimientos_inventario",
        type_="foreignkey",
    )
    op.create_foreign_key(
        "movimientos_inventario_detalle_liquidacion_id_fkey",
        "movimientos_inventario",
        "detalle_liquidaciones",
        ["detalle_liquidacion_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(
        "movimientos_inventario_detalle_liquidacion_id_fkey",
        "movimientos_inventario",
        type_="foreignkey",
    )
    op.create_foreign_key(
        "movimientos_inventario_detalle_liquidacion_id_fkey",
        "movimientos_inventario",
        "detalle_liquidaciones",
        ["detalle_liquidacion_id"],
        ["id"],
    )
    op.drop_constraint(
        "movimientos_inventario_detalle_guia_id_fkey",
        "movimientos_inventario",
        type_="foreignkey",
    )
    op.create_foreign_key(
        "movimientos_inventario_detalle_guia_id_fkey",
        "movimientos_inventario",
        "detalle_guia",
        ["detalle_guia_id"],
        ["id"],
    )
