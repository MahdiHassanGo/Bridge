"""Follow-up tasks and reminder tables

Feature 6 (Automated Follow-Up & Task Reminder Engine).
Creates the tasks table from docs/DATABASE_DESIGN.md and links existing
activities.task_id / daily_plan_items.task_id placeholders to it.

Revision ID: 0011_follow_up_tasks
Revises: 0010_lead_scoring
Create Date: 2026-12-24 19:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0011_follow_up_tasks"
down_revision: str | Sequence[str] | None = "0010_lead_scoring"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "tasks",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")),
        sa.Column("type", sa.String(length=16), nullable=False, server_default="follow_up"),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("priority", sa.String(length=8), nullable=False, server_default="normal"),
        sa.Column("status", sa.String(length=12), nullable=False, server_default="pending"),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("remind_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reminded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("snoozed_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("recurrence_rule", sa.String(length=255), nullable=True),
        sa.Column("parent_task_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("source", sa.String(length=16), nullable=False, server_default="manual"),
        sa.Column("assigned_to", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("team_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("contact_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("lead_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("deal_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tasks")),
        sa.ForeignKeyConstraint(
            ["parent_task_id"],
            ["tasks.id"],
            name=op.f("fk_tasks_parent_task_id_tasks"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_to"],
            ["users.id"],
            name=op.f("fk_tasks_assigned_to_users"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["team_id"],
            ["teams.id"],
            name=op.f("fk_tasks_team_id_teams"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["contact_id"],
            ["contacts.id"],
            name=op.f("fk_tasks_contact_id_contacts"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["lead_id"],
            ["leads.id"],
            name=op.f("fk_tasks_lead_id_leads"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["deal_id"],
            ["deals.id"],
            name=op.f("fk_tasks_deal_id_deals"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_tasks_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "type IN ('call','meeting','email','follow_up','todo')",
            name=op.f("ck_tasks_type"),
        ),
        sa.CheckConstraint(
            "priority IN ('low','normal','high','urgent')",
            name=op.f("ck_tasks_priority"),
        ),
        sa.CheckConstraint(
            "status IN ('pending','in_progress','done','cancelled')",
            name=op.f("ck_tasks_status"),
        ),
        sa.CheckConstraint(
            "source IN ('manual','automation','ai_plan','chat_to_lead')",
            name=op.f("ck_tasks_source"),
        ),
    )
    op.create_index(
        "ix_tasks_my_open",
        "tasks",
        ["assigned_to", "due_at"],
        postgresql_where=sa.text("status IN ('pending','in_progress') AND deleted_at IS NULL"),
    )
    op.create_index(
        "ix_tasks_team_open",
        "tasks",
        ["team_id", "due_at"],
        postgresql_where=sa.text("status IN ('pending','in_progress') AND deleted_at IS NULL"),
    )
    op.create_index(
        "ix_tasks_reminders",
        "tasks",
        ["remind_at"],
        postgresql_where=sa.text(
            "reminded_at IS NULL AND status = 'pending' AND deleted_at IS NULL"
        ),
    )
    op.create_index(
        "ix_tasks_lead",
        "tasks",
        ["lead_id"],
        postgresql_where=sa.text("lead_id IS NOT NULL"),
    )
    op.create_index(
        "ix_tasks_deal",
        "tasks",
        ["deal_id"],
        postgresql_where=sa.text("deal_id IS NOT NULL"),
    )

    op.create_foreign_key(
        "fk_activities_task_id_tasks",
        "activities",
        "tasks",
        ["task_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_daily_plan_items_task_id_tasks",
        "daily_plan_items",
        "tasks",
        ["task_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_daily_plan_items_task_id_tasks", "daily_plan_items", type_="foreignkey")
    op.drop_constraint("fk_activities_task_id_tasks", "activities", type_="foreignkey")
    op.drop_table("tasks")
