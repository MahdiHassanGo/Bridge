import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin, utcnow


class ChatRole(StrEnum):
    USER = "user"
    ASSISTANT = "assistant"


class AiChatSession(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """One conversation with the CRM assistant (Feature 2). Only `user_id` may ever read it."""

    __tablename__ = "ai_chat_sessions"
    __table_args__ = (
        Index(
            "ix_chat_sessions_user",
            "user_id",
            text("updated_at DESC"),
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # The first question. Emptied when the user deletes the chat.
    title: Mapped[str | None] = mapped_column(String(200))


class AiChatMessage(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "ai_chat_messages"
    __table_args__ = (
        CheckConstraint("role IN ('user','assistant')", name="role"),
        CheckConstraint("engine IN ('rules','gemini')", name="engine"),
        Index("ix_chat_messages_session", "session_id", "created_at"),
    )

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("ai_chat_sessions.id", ondelete="CASCADE"), nullable=False
    )
    role: Mapped[str] = mapped_column(String(10), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    # The validated lookups behind an answer, with the filters and totals that were used.
    tool_calls: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    cited_records: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB(none_as_null=True))
    # What understood the question, and why Gemini did not when it was switched on.
    engine: Mapped[str | None] = mapped_column(String(16))
    fallback_reason: Mapped[str | None] = mapped_column(String(24))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), nullable=False
    )
