import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.contact import (
    ContactInput,
    ContactListResponse,
    ContactRead,
    ContactUpdate,
    DuplicateMatch,
)
from app.services import contact_service
from app.services.normalizers import InvalidPhoneError

router = APIRouter(prefix="/contacts", tags=["Contacts"])


@router.get(
    "/duplicates",
    response_model=list[DuplicateMatch],
    summary="Find contacts that already use a phone number or email",
)
async def read_duplicates(
    current_user: CurrentUser,
    db: DbSession,
    phone: Annotated[str | None, Query(max_length=32)] = None,
    email: Annotated[str | None, Query(max_length=255)] = None,
    exclude_contact_id: uuid.UUID | None = None,
) -> list[DuplicateMatch]:
    try:
        return await contact_service.find_duplicates(
            db, current_user, phone=phone, email=email, exclude_contact_id=exclude_contact_id
        )
    except InvalidPhoneError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post(
    "",
    response_model=ContactRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a contact",
)
async def create_contact(
    payload: ContactInput, current_user: CurrentUser, db: DbSession
) -> ContactRead:
    contact = await contact_service.create_contact(db, current_user, payload)
    return ContactRead.model_validate(contact)


@router.get("", response_model=ContactListResponse, summary="List contacts the caller may see")
async def read_contacts(
    current_user: CurrentUser,
    db: DbSession,
    q: Annotated[str | None, Query(max_length=100, description="Search text")] = None,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ContactListResponse:
    contacts, next_cursor = await contact_service.list_contacts(
        db, current_user, q=q, cursor=cursor, limit=limit
    )
    return ContactListResponse(
        items=[ContactRead.model_validate(contact) for contact in contacts],
        next_cursor=next_cursor,
    )


@router.get("/{contact_id}", response_model=ContactRead, summary="Get one contact")
async def read_contact(
    contact_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> ContactRead:
    contact = await contact_service.get_contact(db, current_user, contact_id)
    return ContactRead.model_validate(contact)


@router.patch("/{contact_id}", response_model=ContactRead, summary="Update a contact")
async def update_contact(
    contact_id: uuid.UUID, payload: ContactUpdate, current_user: CurrentUser, db: DbSession
) -> ContactRead:
    contact = await contact_service.update_contact(db, current_user, contact_id, payload)
    return ContactRead.model_validate(contact)


@router.delete(
    "/{contact_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft delete a contact that has no leads",
)
async def delete_contact(contact_id: uuid.UUID, current_user: CurrentUser, db: DbSession) -> None:
    await contact_service.delete_contact(db, current_user, contact_id)
