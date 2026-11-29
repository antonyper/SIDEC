"""set null on delete for detalle_liquidaciones.detalle_guia_id fk

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-11-15 00:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "b2c3d4e5f6a7"
down_revision: Union[str, Sequence[str], None] = "a1b2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.alter_column(
        "detalle_liquidaciones",
        "detalle_guia_id",
        existing_type=sa.Integer(),
        nullable=True,
    )
    op.drop_constraint(
        "detalle_liquidaciones_detalle_guia_id_fkey",
        "detalle_liquidaciones",
        type_="foreignkey",
    )
    op.create_foreign_key(
        "detalle_liquidaciones_detalle_guia_id_fkey",
        "detalle_liquidaciones",
        "detalle_guia",
        ["detalle_guia_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(
        "detalle_liquidaciones_detalle_guia_id_fkey",
        "detalle_liquidaciones",
        type_="foreignkey",
    )
    op.create_foreign_key(
        "detalle_liquidaciones_detalle_guia_id_fkey",
        "detalle_liquidaciones",
        "detalle_guia",
        ["detalle_guia_id"],
        ["id"],
    )
    op.alter_column(
        "detalle_liquidaciones",
        "detalle_guia_id",
        existing_type=sa.Integer(),
        nullable=False,
    )
