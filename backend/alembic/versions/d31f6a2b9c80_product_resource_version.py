"""Add product resource versions for Aegis mutations."""

from alembic import op
import sqlalchemy as sa

revision = "d31f6a2b9c80"
down_revision = "c49a80e6f3d2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("producto", sa.Column("row_version", sa.Integer(), nullable=False, server_default="1"))
    op.execute("CREATE TRIGGER aegis_version_update BEFORE UPDATE ON producto "
               "FOR EACH ROW EXECUTE FUNCTION aegis_bump_row_version()")


def downgrade() -> None:
    op.execute("DROP TRIGGER aegis_version_update ON producto")
    op.drop_column("producto", "row_version")
