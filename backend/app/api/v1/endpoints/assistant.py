"""CRM assistant (Feature 2)."""

import uuid

from fastapi import APIRouter, status

from app.core.deps import CurrentUser, DbSession
from app.core.rate_limit import RateLimiter
from app.schemas.assistant import (
    AskRequest,
    AskResponse,
    AssistantSettings,
    ChatSessionDetail,
    ChatSessionRead,
)
from app.services import assistant_service
from app.services.ai.lead_extraction import gemini_enabled

router = APIRouter(prefix="/assistant", tags=["CRM Assistant"])
# Keeps one user from using up the shared Gemini limit.
question_limit = RateLimiter(limit=20, window_seconds=60)


@router.get(
    "/settings",
    response_model=AssistantSettings,
    summary="What will read a question, so the page can say where its text goes",
)
async def read_settings(current_user: CurrentUser) -> AssistantSettings:
    return AssistantSettings(engine="gemini" if gemini_enabled() else "rules")


@router.post(
    "/messages",
    response_model=AskResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Ask a question about the CRM records the caller may see. Starts a chat without one",
)
async def ask(payload: AskRequest, current_user: CurrentUser, db: DbSession) -> AskResponse:
    question_limit.hit(str(current_user.id))
    return await assistant_service.ask(db, current_user, payload)


@router.get(
    "/sessions",
    response_model=list[ChatSessionRead],
    summary="The caller's own chats, newest first",
)
async def read_sessions(current_user: CurrentUser, db: DbSession) -> list[ChatSessionRead]:
    return await assistant_service.list_sessions(db, current_user)


@router.get(
    "/sessions/{session_id}",
    response_model=ChatSessionDetail,
    summary="Open one of the caller's chats",
)
async def read_session(
    session_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> ChatSessionDetail:
    return await assistant_service.get_session(db, current_user, session_id)


@router.delete(
    "/sessions/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete one of the caller's chats with its messages",
)
async def delete_session(session_id: uuid.UUID, current_user: CurrentUser, db: DbSession) -> None:
    await assistant_service.delete_session(db, current_user, session_id)
