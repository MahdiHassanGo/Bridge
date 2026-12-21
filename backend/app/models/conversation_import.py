import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.mixins import TimestampMixin, UUIDPrimaryKeyMixin


class ImportStatus(StrEnum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    DISCARDED = "discarded"
    FAILED = "failed"


class ConversationImport(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A pasted chat waiting for review (Feature 13). It reaches `leads` only when confirmed."""

    __tablename__ = "conversation_imports"
    __table_args__ = (
        CheckConstraint("channel IN ('whatsapp','messenger','sms','other')", name="channel"),
        CheckConstraint("status IN ('pending','confirmed','discarded','failed')", name="status"),
        CheckConstraint("extraction_engine IN ('rules','gemini')", name="extraction_engine"),
        CheckConstraint("confirmed_action IN ('created','attached')", name="confirmed_action"),
        Index("ix_conv_imports_user_status", "created_by", "status", text("created_at DESC")),
        Index("ix_conv_imports_hash", "raw_text_sha256"),
    )

    channel: Mapped[str] = mapped_column(String(16), nullable=False)
    # Empty after the chat is discarded or its text is deleted.
    raw_text: Mapped[str | None] = mapped_column(Text)
    raw_text_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    # Which engine read the chat, and why Gemini did not when it was switched on.
    extraction_engine: Mapped[str] = mapped_column(
        String(16), default="rules", server_default="rules", nullable=False
    )
    fallback_reason: Mapped[str | None] = mapped_column(String(24))
    detected_language: Mapped[str | None] = mapped_column(String(8))
    status: Mapped[str] = mapped_column(
        String(12), default=ImportStatus.PENDING.value, server_default="pending", nullable=False
    )
    # Words found in the chat, the values made from them, and how sure each one is.
    extracted_fields: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    normalized_fields: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    field_confidence: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    duplicate_candidates: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    # What the user saved after review, including the follow-up date for the Follow-Up Engine.
    reviewed_fields: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    error_message: Mapped[str | None] = mapped_column(Text)
    # use_alter: leads.conversation_import_id points back here, so the two tables form a cycle.
    confirmed_lead_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("leads.id", ondelete="SET NULL", use_alter=True)
    )
    confirmed_action: Mapped[str | None] = mapped_column(String(16))
    created_by: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    confirmed_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
