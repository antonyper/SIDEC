"""Version guides and liquidations for Aegis writes."""
from alembic import op
import sqlalchemy as sa

revision = "4cdf85d7061a"
down_revision = "f90a8d7c6b51"


def upgrade() -> None:
    for table in ("guia", "liquidaciones"):
        op.add_column(table, sa.Column("row_version", sa.Integer(), nullable=False, server_default="1"))
        op.execute(f"CREATE TRIGGER aegis_version_update BEFORE UPDATE ON {table} "
                   "FOR EACH ROW EXECUTE FUNCTION aegis_bump_row_version()")


def downgrade() -> None:
    for table in ("liquidaciones", "guia"):
        op.execute(f"DROP TRIGGER aegis_version_update ON {table}")
        op.drop_column(table, "row_version")
