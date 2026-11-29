"""add eliminado (soft delete) to agencias

Revision ID: 9300640d7a34
Revises: 12303139a0f6
Create Date: 2026-11-15 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9300640d7a34'
down_revision: Union[str, Sequence[str], None] = '12303139a0f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "agencias",
        sa.Column("eliminado", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("agencias", "eliminado")
