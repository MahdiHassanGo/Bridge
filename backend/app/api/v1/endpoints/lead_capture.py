"""Chat-to-Lead (Feature 13)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.capture import (
    CaptureConfirm,
    CaptureDuplicate,
    CaptureRead,
    CaptureRequest,
    CaptureResult,
    CaptureSettings,
)
from app.services import capture_service
from app.services.ai.lead_extraction import gemini_enabled
from app.services.normalizers import InvalidPhoneError

router = APIRouter(prefix="/leads/capture", tags=["Chat-to-Lead"])


@router.post(
    "/extract",
    response_model=CaptureRead,
    status_code=status.HTTP_201_CREATED,
    summary="Read a pasted chat and return the fields to review. Saves nothing to leads",
)
async def extract_chat(
    payload: CaptureRequest, current_user: CurrentUser, db: DbSession
) -> CaptureRead:
    return await capture_service.extract(db, current_user, payload)


@router.get(
    "/settings",
    response_model=CaptureSettings,
    summary="Which engine will read a pasted chat, so the page can say where the text goes",
)
async def read_capture_settings(current_user: CurrentUser) -> CaptureSettings:
    return CaptureSettings(engine="gemini" if gemini_enabled() else "rules")


@router.get(
    "/{import_id}", response_model=CaptureRead, summary="Reopen a chat that the caller pasted"
)
async def read_capture(
    import_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> CaptureRead:
    return await capture_service.get_capture(db, current_user, import_id)


@router.get(
    "/{import_id}/duplicates",
    response_model=list[CaptureDuplicate],
    summary="Check a corrected phone number or email for existing contacts and leads",
)
async def read_capture_duplicates(
    import_id: uuid.UUID,
    current_user: CurrentUser,
    db: DbSession,
    phone: Annotated[str | None, Query(max_length=32)] = None,
    email: Annotated[str | None, Query(max_length=255)] = None,
) -> list[CaptureDuplicate]:
    try:
        return await capture_service.get_duplicates(
            db, current_user, import_id, phone=phone, email=email
        )
    except InvalidPhoneError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post(
    "/{import_id}/confirm",
    response_model=CaptureResult,
    summary="Save the reviewed chat as a new lead or add it to an existing one",
)
async def confirm_capture(
    import_id: uuid.UUID, payload: CaptureConfirm, current_user: CurrentUser, db: DbSession
) -> CaptureResult:
    return await capture_service.confirm(db, current_user, import_id, payload)


@router.post(
    "/{import_id}/discard",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Drop a chat without saving a lead and delete its text",
)
async def discard_capture(import_id: uuid.UUID, current_user: CurrentUser, db: DbSession) -> None:
    await capture_service.discard(db, current_user, import_id)


@router.delete(
    "/{import_id}/text",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete the chat text of a saved import. The lead and its details stay",
)
async def delete_capture_text(
    import_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> None:
    await capture_service.delete_chat_text(db, current_user, import_id)
