"""Customer communication history: activities table

Feature 7 (Customer Communication History).
`deal_id`, `task_id`, and `conversation_import_id` have no foreign keys yet; their respective
feature migrations add those constraints once those tables exist.

Revision ID: 0004_activities
Revises: 0003_crm_core
Create Date: 2026-12-19 18:10:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004_activities"
down_revision: str | Sequence[str] | None = "0003_crm_core"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ACTIVE = sa.text("deleted_at IS NULL")


def upgrade() -> None:
    op.create_table(
        "activities",
        sa.Column(
            "id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")
        ),
        sa.Column("type", sa.String(length=16), nullable=False),
        sa.Column("direction", sa.String(length=8), nullable=True),
        sa.Column("subject", sa.String(length=255), nullable=True),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("outcome", sa.String(length=32), nullable=True),
        sa.Column("duration_seconds", sa.Integer(), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("contact_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("lead_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deal_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("task_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("conversation_import_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column(
            "metadata",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_activities")),
        sa.ForeignKeyConstraint(
            ["contact_id"],
            ["contacts.id"],
            name=op.f("fk_activities_contact_id_contacts"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["lead_id"],
            ["leads.id"],
            name=op.f("fk_activities_lead_id_leads"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_activities_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "type IN ('call','meeting','email','sms','whatsapp','messenger','note','system')",
            name=op.f("ck_activities_type"),
        ),
        sa.CheckConstraint(
            "direction IS NULL OR direction IN ('inbound','outbound')",
            name=op.f("ck_activities_direction"),
        ),
        sa.CheckConstraint(
            "duration_seconds IS NULL OR duration_seconds >= 0",
            name=op.f("ck_activities_duration_non_negative"),
        ),
        sa.CheckConstraint(
            "num_nonnulls(contact_id, lead_id, deal_id) >= 1",
            name=op.f("ck_activities_has_parent"),
        ),
    )
    op.create_index(
        "ix_activities_lead",
        "activities",
        ["lead_id", sa.text("occurred_at DESC")],
        postgresql_where=sa.text("lead_id IS NOT NULL AND deleted_at IS NULL"),
    )
    op.create_index(
        "ix_activities_deal",
        "activities",
        ["deal_id", sa.text("occurred_at DESC")],
        postgresql_where=sa.text("deal_id IS NOT NULL AND deleted_at IS NULL"),
    )
    op.create_index(
        "ix_activities_contact",
        "activities",
        ["contact_id", sa.text("occurred_at DESC")],
        postgresql_where=sa.text("contact_id IS NOT NULL AND deleted_at IS NULL"),
    )
    op.create_index(
        "ix_activities_user",
        "activities",
        ["created_by", sa.text("occurred_at DESC")],
    )
    op.create_index(
        "brin_activities_occurred",
        "activities",
        ["occurred_at"],
        postgresql_using="brin",
    )


def downgrade() -> None:
    op.drop_table("activities")
