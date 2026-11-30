"""Add the Sprint 9 delegated session store without changing existing data."""

from alembic import op
import sqlalchemy as sa

revision = "f90a8d7c6b51"
down_revision = "e41a7d2c905b"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "aegis_sessions",
        sa.Column("key", sa.String(43), primary_key=True),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("access_token", sa.Text(), nullable=True),
        sa.Column("created_at_ms", sa.BigInteger(), nullable=False),
        sa.Column("expires_at_ms", sa.BigInteger(), nullable=False),
        sa.CheckConstraint("expires_at_ms > created_at_ms", name="ck_aegis_session_expiry"),
    )
    op.create_index("ix_aegis_sessions_user_id", "aegis_sessions", ["user_id"])
    op.create_index("ix_aegis_sessions_expires_at_ms", "aegis_sessions", ["expires_at_ms"])


def downgrade() -> None:
    op.drop_index("ix_aegis_sessions_expires_at_ms", table_name="aegis_sessions")
    op.drop_index("ix_aegis_sessions_user_id", table_name="aegis_sessions")
    op.drop_table("aegis_sessions")
