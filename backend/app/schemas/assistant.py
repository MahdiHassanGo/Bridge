import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.services.ai.lead_extraction import Engine, FallbackReason

MAX_QUESTION_LENGTH = 500


class AssistantSettings(BaseModel):
    engine: Engine


class AskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str
    session_id: uuid.UUID | None = None

    @field_validator("question")
    @classmethod
    def check_question(cls, value: str) -> str:
        cleaned = value.replace("\x00", "").strip()
        if not cleaned:
            raise ValueError("Type a question first.")
        if len(cleaned) > MAX_QUESTION_LENGTH:
            raise ValueError(f"Keep the question under {MAX_QUESTION_LENGTH} characters.")
        return cleaned


class CitedRecord(BaseModel):
    type: Literal["lead", "deal", "contact"]
    id: uuid.UUID
    label: str
    detail: str
    # The lead page to open. Deals and customers have no page of their own yet.
    lead_id: uuid.UUID | None = None
    # The same facts as `detail`, apart, so the page can show them in columns. Answers saved
    # before these fields existed have only `detail`.
    customer: str | None = None
    owner: str | None = None
    # A lead's status code, such as "contacted".
    status: str | None = None
    # A deal's stage name, such as "Proposal Sent".
    stage: str | None = None
    amount: str | None = None


class ChatMessageRead(BaseModel):
    id: uuid.UUID
    role: Literal["user", "assistant"]
    content: str
    records: list[CitedRecord] = Field(default_factory=list)
    filters: list[str] = Field(default_factory=list)
    engine: Engine | None = None
    fallback_reason: FallbackReason | None = None
    # The answer is "several customers match, which one?". A number picks from `records`.
    asks_which: bool = False
    # One-click questions to ask next.
    suggestions: list[str] = Field(default_factory=list)
    created_at: datetime


class ChatSessionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    updated_at: datetime


class ChatSessionDetail(ChatSessionRead):
    messages: list[ChatMessageRead]


class AskResponse(BaseModel):
    session: ChatSessionRead
    question: ChatMessageRead
    answer: ChatMessageRead
