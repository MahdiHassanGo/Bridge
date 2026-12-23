"""Chat-to-Lead: conversation_imports table

Feature 13. Also adds the foreign keys that `leads` and `activities` were waiting for.

Revision ID: 0006_conversation_imports
Revises: 0005_pipeline_losses
Create Date: 2026-12-20 11:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0006_conversation_imports"
down_revision: str | Sequence[str] | None = "0005_pipeline_losses"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LEADS_FK = "fk_leads_conversation_import_id_conversation_imports"
ACTIVITIES_FK = "fk_activities_conversation_import_id_conversation_imports"


def upgrade() -> None:
    now = sa.func.now()
    op.create_table(
        "conversation_imports",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")),
        sa.Column("channel", sa.String(length=16), nullable=False),
        sa.Column("raw_text", sa.Text(), nullable=True),
        sa.Column("raw_text_sha256", sa.String(length=64), nullable=False),
        sa.Column(
            "extraction_engine", sa.String(length=16), nullable=False, server_default="rules"
        ),
        sa.Column("fallback_reason", sa.String(length=24), nullable=True),
        sa.Column("detected_language", sa.String(length=8), nullable=True),
        sa.Column("status", sa.String(length=12), nullable=False, server_default="pending"),
        sa.Column("extracted_fields", postgresql.JSONB(), nullable=True),
        sa.Column("normalized_fields", postgresql.JSONB(), nullable=True),
        sa.Column("field_confidence", postgresql.JSONB(), nullable=True),
        sa.Column(
            "duplicate_candidates",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("reviewed_fields", postgresql.JSONB(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("confirmed_lead_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("confirmed_action", sa.String(length=16), nullable=True),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("confirmed_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=now),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=now),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_conversation_imports")),
        sa.ForeignKeyConstraint(
            ["confirmed_lead_id"],
            ["leads.id"],
            name=op.f("fk_conversation_imports_confirmed_lead_id_leads"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_conversation_imports_created_by_users"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["confirmed_by"],
            ["users.id"],
            name=op.f("fk_conversation_imports_confirmed_by_users"),
            ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "channel IN ('whatsapp','messenger','sms','other')",
            name=op.f("ck_conversation_imports_channel"),
        ),
        sa.CheckConstraint(
            "status IN ('pending','confirmed','discarded','failed')",
            name=op.f("ck_conversation_imports_status"),
        ),
        sa.CheckConstraint(
            "extraction_engine IN ('rules','gemini')",
            name=op.f("ck_conversation_imports_extraction_engine"),
        ),
        sa.CheckConstraint(
            "confirmed_action IN ('created','attached')",
            name=op.f("ck_conversation_imports_confirmed_action"),
        ),
    )
    op.create_index(
        "ix_conv_imports_user_status",
        "conversation_imports",
        ["created_by", "status", sa.text("created_at DESC")],
    )
    op.create_index("ix_conv_imports_hash", "conversation_imports", ["raw_text_sha256"])
    for name, table in ((LEADS_FK, "leads"), (ACTIVITIES_FK, "activities")):
        op.create_foreign_key(
            op.f(name),
            table,
            "conversation_imports",
            ["conversation_import_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    # Without the table the ids would point at nothing, and a later upgrade would fail on them.
    for name, table in ((ACTIVITIES_FK, "activities"), (LEADS_FK, "leads")):
        op.drop_constraint(op.f(name), table, type_="foreignkey")
        op.execute(
            f"UPDATE {table} SET conversation_import_id = NULL "
            "WHERE conversation_import_id IS NOT NULL"
        )
    op.drop_table("conversation_imports")
