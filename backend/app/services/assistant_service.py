"""CRM assistant (Feature 2): private chats, and answers made from the user's own CRM records."""

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, get_args

from fastapi import HTTPException, status
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai_chat import AiChatMessage, AiChatSession, ChatRole
from app.models.mixins import utcnow
from app.models.user import User
from app.schemas.assistant import (
    AskRequest,
    AskResponse,
    ChatMessageRead,
    ChatSessionDetail,
    ChatSessionRead,
)
from app.services.ai.answer_text import Words, clean
from app.services.ai.chat_plan import (
    MAX_RECORDS,
    AnswerLanguage,
    ChatContext,
    QuestionReading,
    Step,
    read_question,
)
from app.services.ai.crm_lookups import CrmLookups
from app.services.ai.next_questions import next_questions

EARLIER_QUESTIONS = 3
MAX_SESSIONS = 50


@dataclass(frozen=True)
class Answer:
    reading: QuestionReading
    text: str
    records: list[dict[str, Any]]
    filters: list[str]
    totals: list[int | None]


async def answer_question(
    db: AsyncSession,
    user: User,
    question: str,
    context: ChatContext,
    previous_records: list[dict[str, Any]],
    now: datetime,
) -> Answer:
    """Plan the lookups, run them with the user's own rights and put the results into words."""
    reading = await read_question(question, context)
    lookups = CrmLookups(db, user, reading.plan, now)
    parts: list[str] = []
    records: list[dict[str, Any]] = []
    filters: list[str] = []
    totals: list[int | None] = []
    for step in reading.plan.steps:
        found = await lookups.run(step, previous_records)
        parts.append("\n".join(found.lines))
        filters += [item for item in found.filters if item not in filters]
        seen = {record["id"] for record in records}
        records += [record for record in found.records if record["id"] not in seen]
        totals.append(found.total)
    if reading.plan.not_covered:
        say = Words(reading.plan.language)
        parts.append(say("not_covered", name=clean(reading.plan.not_covered, 80)))
    return Answer(reading, "\n\n".join(parts), records[:MAX_RECORDS], filters, totals)


async def _get_session(
    db: AsyncSession, user: User, session_id: uuid.UUID, *, lock: bool = False
) -> AiChatSession:
    """The caller's own chat. Nobody else can open it, not even an admin."""
    stmt = select(AiChatSession).where(
        AiChatSession.id == session_id, AiChatSession.user_id == user.id
    )
    chat = await db.scalar(stmt.with_for_update() if lock else stmt)
    if chat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found.")
    return chat


async def _messages(db: AsyncSession, session_id: uuid.UUID) -> list[AiChatMessage]:
    rows = await db.scalars(
        select(AiChatMessage)
        .where(AiChatMessage.session_id == session_id)
        .order_by(AiChatMessage.created_at, AiChatMessage.id)
    )
    return list(rows)


def _read_message(message: AiChatMessage) -> ChatMessageRead:
    calls = message.tool_calls or {}
    asks_which = _asked_which(message)
    totals = calls.get("totals") or [None]
    return ChatMessageRead(
        id=message.id,
        role=message.role,
        content=message.content,
        records=message.cited_records or [],
        filters=calls.get("filters", []),
        engine=message.engine,
        fallback_reason=message.fallback_reason,
        asks_which=asks_which,
        suggestions=next_questions(
            _last_step(message), calls.get("language"), totals[-1], asks_which
        ),
        created_at=message.created_at,
    )


def _last_step(message: AiChatMessage | None) -> Step | None:
    steps = (message.tool_calls or {}).get("steps", []) if message else []
    try:
        return Step.model_validate(steps[-1]) if steps else None
    except ValidationError:  # saved by an older version
        return None


def _language(message: AiChatMessage | None) -> AnswerLanguage | None:
    language = (message.tool_calls or {}).get("language") if message else None
    return language if language in get_args(AnswerLanguage) else None


def _asked_which(message: AiChatMessage | None) -> bool:
    """A customer lookup that matched more than one customer ended with "which one?"."""
    step = _last_step(message)
    totals = (message.tool_calls or {}).get("totals") or [] if message else []
    return bool(step and step.lookup == "customer" and totals and (totals[-1] or 0) > 1)


async def ask(db: AsyncSession, user: User, payload: AskRequest) -> AskResponse:
    earlier: list[AiChatMessage] = []
    if payload.session_id is not None:
        await _get_session(db, user, payload.session_id)
        earlier = await _messages(db, payload.session_id)
    asked_at = utcnow()
    last = next((m for m in reversed(earlier) if m.role == ChatRole.ASSISTANT), None)
    previous_records = (last.cited_records or []) if last else []
    questions = [m.content for m in earlier if m.role == ChatRole.USER]
    last_step = _last_step(last)
    if last_step and last_step.record_number:
        # "The second one" was a position in the answer before. In this one it is record 1.
        last_step.record_number = 1 if previous_records else None
    context = ChatContext(
        questions=questions[-EARLIER_QUESTIONS:],
        last_step=last_step,
        record_count=len(previous_records),
        asked_which=_asked_which(last),
        language=_language(last),
    )
    # Gemini can take seconds. Give the connection back to the pool while waiting.
    await db.commit()
    answer = await answer_question(db, user, payload.question, context, previous_records, asked_at)

    if payload.session_id is not None:
        # Locked and read again, because the chat may have been deleted in the meantime.
        chat = await _get_session(db, user, payload.session_id, lock=True)
        chat.updated_at = utcnow()
    else:
        chat = AiChatSession(user_id=user.id, title=clean(payload.question, 200))
        db.add(chat)
        await db.flush()
    question = AiChatMessage(
        session_id=chat.id, role=ChatRole.USER, content=payload.question, created_at=asked_at
    )
    plan = answer.reading.plan
    reply = AiChatMessage(
        session_id=chat.id,
        role=ChatRole.ASSISTANT,
        content=answer.text,
        tool_calls={
            "language": plan.language,
            "steps": [step.model_dump(exclude_defaults=True) for step in plan.steps],
            "totals": answer.totals,
            "filters": answer.filters,
        },
        cited_records=answer.records,
        engine=answer.reading.engine,
        fallback_reason=answer.reading.fallback_reason,
        created_at=utcnow(),
    )
    db.add_all([question, reply])
    await db.commit()
    return AskResponse(
        session=ChatSessionRead.model_validate(chat),
        question=_read_message(question),
        answer=_read_message(reply),
    )


async def list_sessions(db: AsyncSession, user: User) -> list[ChatSessionRead]:
    rows = await db.scalars(
        select(AiChatSession)
        .where(AiChatSession.user_id == user.id)
        .order_by(AiChatSession.updated_at.desc(), AiChatSession.id.desc())
        .limit(MAX_SESSIONS)
    )
    return [ChatSessionRead.model_validate(chat) for chat in rows]


async def get_session(db: AsyncSession, user: User, session_id: uuid.UUID) -> ChatSessionDetail:
    chat = await _get_session(db, user, session_id)
    messages = await _messages(db, session_id)
    return ChatSessionDetail(
        id=chat.id,
        title=chat.title or "",
        updated_at=chat.updated_at,
        messages=[_read_message(message) for message in messages],
    )


async def delete_session(db: AsyncSession, user: User, session_id: uuid.UUID) -> None:
    """Questions and answers hold customer details, so they are really removed."""
    chat = await _get_session(db, user, session_id, lock=True)
    await db.execute(delete(AiChatMessage).where(AiChatMessage.session_id == session_id))
    chat.title = None
    chat.soft_delete()
    await db.commit()
