"""AI CRM chatbot: ai_chat_sessions and ai_chat_messages tables

Feature 2. `llm_calls` and `embeddings` from the database design are not created, because the
assistant does not use them.

Revision ID: 0007_ai_chat
Revises: 0006_conversation_imports
Create Date: 2026-12-20 15:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0007_ai_chat"
down_revision: str | Sequence[str] | None = "0006_conversation_imports"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    now = sa.func.now()
    op.create_table(
        "ai_chat_sessions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=now),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=now),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_chat_sessions")),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_ai_chat_sessions_user_id_users"),
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_chat_sessions_user",
        "ai_chat_sessions",
        ["user_id", sa.text("updated_at DESC")],
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.create_table(
        "ai_chat_messages",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")),
        sa.Column("session_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("role", sa.String(length=10), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("tool_calls", postgresql.JSONB(), nullable=True),
        sa.Column("cited_records", postgresql.JSONB(), nullable=True),
        sa.Column("engine", sa.String(length=16), nullable=True),
        sa.Column("fallback_reason", sa.String(length=24), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=now),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_chat_messages")),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["ai_chat_sessions.id"],
            name=op.f("fk_ai_chat_messages_session_id_ai_chat_sessions"),
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("role IN ('user','assistant')", name=op.f("ck_ai_chat_messages_role")),
        sa.CheckConstraint("engine IN ('rules','gemini')", name=op.f("ck_ai_chat_messages_engine")),
    )
    op.create_index("ix_chat_messages_session", "ai_chat_messages", ["session_id", "created_at"])


def downgrade() -> None:
    op.drop_table("ai_chat_messages")
    op.drop_table("ai_chat_sessions")
