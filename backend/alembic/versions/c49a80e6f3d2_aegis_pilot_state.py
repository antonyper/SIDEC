"""Add Aegis resource versions, scope, and event claims."""

from alembic import op
import sqlalchemy as sa

revision = "c49a80e6f3d2"
down_revision = "b2c3d4e5f6a7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("cobranzas", sa.Column("row_version", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("agencias", sa.Column("row_version", sa.Integer(), nullable=False, server_default="1"))
    op.create_table(
        "aegis_agency_access",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("agency_id", sa.Integer(), sa.ForeignKey("agencias.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_table(
        "aegis_event_claims",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("view", sa.String(80), primary_key=True),
        sa.Column("event_id", sa.String(80), primary_key=True),
        sa.Column("request_hash", sa.String(64), nullable=False),
        sa.Column("result", sa.JSON(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.execute("""
        CREATE FUNCTION aegis_bump_row_version() RETURNS trigger AS $$
        BEGIN
            NEW.row_version := OLD.row_version + 1;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql
    """)
    for table in ("cobranzas", "agencias"):
        op.execute(f"CREATE TRIGGER aegis_version_update BEFORE UPDATE ON {table} FOR EACH ROW EXECUTE FUNCTION aegis_bump_row_version()")


def downgrade() -> None:
    for table in ("cobranzas", "agencias"):
        op.execute(f"DROP TRIGGER aegis_version_update ON {table}")
    op.execute("DROP FUNCTION aegis_bump_row_version()")
    op.drop_table("aegis_event_claims")
    op.drop_table("aegis_agency_access")
    op.drop_column("agencias", "row_version")
    op.drop_column("cobranzas", "row_version")
