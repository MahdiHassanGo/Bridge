"""AI-powered Today's Plan tables

Feature 5 (AI-Powered "Today's Plan").
Stores each employee's personalized daily checklist, priorities, rationales,
drafted messages, snooze state, and feedback learning signals.

Revision ID: 0009_daily_plans
Revises: 0008_notifications
Create Date: 2026-12-23 18:40:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0009_daily_plans"
down_revision: str | Sequence[str] | None = "0008_notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "daily_plans",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("plan_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False, server_default="ready"),
        sa.Column("engine", sa.String(length=16), nullable=False, server_default="rules"),
        sa.Column("fallback_reason", sa.String(length=40), nullable=True),
        sa.Column("summary", sa.String(length=400), nullable=True),
        sa.Column(
            "generated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_daily_plans")),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_daily_plans_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("user_id", "plan_date", name="uq_daily_plans_user_date"),
        sa.CheckConstraint(
            "status IN ('generating','ready','failed')",
            name=op.f("ck_daily_plans_status"),
        ),
        sa.CheckConstraint(
            "engine IN ('gemini','openrouter','rules')",
            name=op.f("ck_daily_plans_engine"),
        ),
    )

    op.create_table(
        "daily_plan_items",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")),
        sa.Column("plan_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("rank", sa.SmallInteger(), nullable=False),
        sa.Column("priority_band", sa.String(length=8), nullable=False),
        sa.Column("priority_score", sa.SmallInteger(), nullable=False),
        sa.Column("action_type", sa.String(length=16), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("drafted_message", sa.Text(), nullable=True),
        sa.Column("estimated_minutes", sa.SmallInteger(), nullable=True),
        sa.Column("signal_kind", sa.String(length=32), nullable=False),
        sa.Column("lead_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deal_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("conversation_import_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("task_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("status", sa.String(length=12), nullable=False, server_default="pending"),
        sa.Column("snoozed_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("feedback", sa.SmallInteger(), nullable=True),
        sa.Column("feedback_note", sa.Text(), nullable=True),
        sa.Column("acted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_daily_plan_items")),
        sa.ForeignKeyConstraint(
            ["plan_id"],
            ["daily_plans.id"],
            name=op.f("fk_daily_plan_items_plan_id_daily_plans"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["lead_id"],
            ["leads.id"],
            name=op.f("fk_daily_plan_items_lead_id_leads"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["deal_id"],
            ["deals.id"],
            name=op.f("fk_daily_plan_items_deal_id_deals"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["conversation_import_id"],
            ["conversation_imports.id"],
            name=op.f("fk_daily_plan_items_conversation_import_id_conversation_imports"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("plan_id", "rank", name="uq_daily_plan_items_plan_rank"),
        sa.CheckConstraint(
            "priority_band IN ('urgent','high','medium')",
            name=op.f("ck_daily_plan_items_priority_band"),
        ),
        sa.CheckConstraint(
            "priority_score BETWEEN 0 AND 100",
            name=op.f("ck_daily_plan_items_priority_score"),
        ),
        sa.CheckConstraint(
            "action_type IN ('call','email','whatsapp','meeting','follow_up','review')",
            name=op.f("ck_daily_plan_items_action_type"),
        ),
        sa.CheckConstraint(
            "status IN ('pending','done','snoozed','dismissed')",
            name=op.f("ck_daily_plan_items_status"),
        ),
        sa.CheckConstraint(
            "feedback IS NULL OR feedback IN (-1, 1)",
            name=op.f("ck_daily_plan_items_feedback"),
        ),
        sa.CheckConstraint(
            "estimated_minutes IS NULL OR estimated_minutes BETWEEN 1 AND 240",
            name=op.f("ck_daily_plan_items_estimated_minutes"),
        ),
    )
    op.create_index(
        "ix_plan_items_plan_status",
        "daily_plan_items",
        ["plan_id", "status", "rank"],
    )
    op.create_index(
        "ix_plan_items_feedback",
        "daily_plan_items",
        ["action_type", "feedback"],
        postgresql_where=sa.text("feedback IS NOT NULL"),
    )
    op.create_index(
        "ix_plan_items_lead",
        "daily_plan_items",
        ["lead_id"],
        postgresql_where=sa.text("lead_id IS NOT NULL"),
    )
    op.create_index(
        "ix_plan_items_deal",
        "daily_plan_items",
        ["deal_id"],
        postgresql_where=sa.text("deal_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_table("daily_plan_items")
    op.drop_table("daily_plans")
