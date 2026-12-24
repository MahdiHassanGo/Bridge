import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status
from fastapi.responses import StreamingResponse

from app.core.deps import CurrentUser, DbSession
from app.models.quotation import QuotationStatus
from app.schemas.quotation import (
    QuotationCreate,
    QuotationListResponse,
    QuotationRead,
    QuotationStatusUpdate,
    QuotationSummary,
    QuotationUpdate,
)
from app.services import quotation_service

router = APIRouter(prefix="/quotations", tags=["Quotations"])


@router.get(
    "",
    response_model=QuotationListResponse,
    summary="List quotations visible to the caller, newest first",
)
async def read_quotations(
    current_user: CurrentUser,
    db: DbSession,
    quote_status: Annotated[QuotationStatus | None, Query(alias="status")] = None,
    deal_id: uuid.UUID | None = None,
) -> QuotationListResponse:
    quotations = await quotation_service.list_quotations(
        db, current_user, status_filter=quote_status, deal_id=deal_id
    )
    items = await quotation_service.quotation_reads(db, quotations)
    return QuotationListResponse(items=items, total=len(items))


@router.get(
    "/summary",
    response_model=QuotationSummary,
    summary="Quotation counts and accepted/total values for the caller",
)
async def read_quotation_summary(current_user: CurrentUser, db: DbSession) -> QuotationSummary:
    return await quotation_service.get_summary(db, current_user)


@router.post(
    "",
    response_model=QuotationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a draft quotation for a deal",
)
async def create_quotation(
    payload: QuotationCreate, current_user: CurrentUser, db: DbSession
) -> QuotationRead:
    quotation = await quotation_service.create_quotation(db, current_user, payload)
    return await quotation_service.quotation_read(db, quotation)


@router.get(
    "/{quotation_id}",
    response_model=QuotationRead,
    summary="Get one quotation with line items and customer details",
)
async def read_quotation(
    quotation_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> QuotationRead:
    quotation = await quotation_service.get_quotation(db, current_user, quotation_id)
    return await quotation_service.quotation_read(db, quotation)


@router.patch(
    "/{quotation_id}",
    response_model=QuotationRead,
    summary="Edit a draft quotation and recalculate totals",
)
async def update_quotation(
    quotation_id: uuid.UUID,
    payload: QuotationUpdate,
    current_user: CurrentUser,
    db: DbSession,
) -> QuotationRead:
    quotation = await quotation_service.update_quotation(db, current_user, quotation_id, payload)
    return await quotation_service.quotation_read(db, quotation)


@router.delete(
    "/{quotation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft delete a quotation",
)
async def delete_quotation(
    quotation_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> None:
    await quotation_service.delete_quotation(db, current_user, quotation_id)


@router.post(
    "/{quotation_id}/status",
    response_model=QuotationRead,
    summary="Move a quotation through sent / accepted / rejected statuses",
)
async def update_quotation_status(
    quotation_id: uuid.UUID,
    payload: QuotationStatusUpdate,
    current_user: CurrentUser,
    db: DbSession,
) -> QuotationRead:
    quotation = await quotation_service.update_quotation_status(
        db, current_user, quotation_id, payload
    )
    return await quotation_service.quotation_read(db, quotation)


@router.get(
    "/{quotation_id}/pdf",
    summary="Download a quotation as a PDF document",
    response_class=StreamingResponse,
)
async def download_quotation_pdf(
    quotation_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> StreamingResponse:
    quotation, pdf_bytes = await quotation_service.get_quotation_pdf(db, current_user, quotation_id)
    filename = f"{quotation.quote_number}.pdf"
    return StreamingResponse(
        iter([pdf_bytes]),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
