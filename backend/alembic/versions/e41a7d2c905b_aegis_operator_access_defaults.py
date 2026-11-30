"""Preserve agency scope while preparing existing operators for the Aegis pilot."""

from alembic import op
import sqlalchemy as sa

revision = "e41a7d2c905b"
down_revision = "d31f6a2b9c80"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("usuarios", sa.Column("row_version", sa.Integer(), nullable=False, server_default="1"))
    op.execute("CREATE TRIGGER aegis_version_update BEFORE UPDATE ON usuarios "
               "FOR EACH ROW EXECUTE FUNCTION aegis_bump_row_version()")
    op.add_column("movimientos_inventario", sa.Column("row_version", sa.Integer(), nullable=False, server_default="1"))
    op.execute("CREATE TRIGGER aegis_version_update BEFORE UPDATE ON movimientos_inventario "
               "FOR EACH ROW EXECUTE FUNCTION aegis_bump_row_version()")
    op.execute("""
        INSERT INTO aegis_agency_access (user_id, agency_id)
        SELECT u.id, a.id
        FROM usuarios u CROSS JOIN agencias a
        WHERE u.rol::text = 'OPERADOR' AND NOT a.eliminado
          AND NOT EXISTS (SELECT 1 FROM aegis_agency_access existing
                          WHERE existing.user_id = u.id)
        ON CONFLICT DO NOTHING
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER aegis_version_update ON usuarios")
    op.drop_column("usuarios", "row_version")
    op.execute("DROP TRIGGER aegis_version_update ON movimientos_inventario")
    op.drop_column("movimientos_inventario", "row_version")
