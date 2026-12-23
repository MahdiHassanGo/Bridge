from fastapi import APIRouter, Request, status

from app.core.config import get_settings
from app.core.deps import DbSession
from app.core.rate_limit import RateLimiter, client_ip
from app.schemas.public_lead import PublicLeadCreate, PublicLeadReceived
from app.services import public_lead_service

router = APIRouter(prefix="/public/leads", tags=["Public"])

per_visitor_limit = RateLimiter(limit=5, window_seconds=10 * 60)
# Backstop for a flood that comes from many addresses.
overall_limit = RateLimiter(limit=200, window_seconds=60 * 60)


@router.post(
    "",
    response_model=PublicLeadReceived,
    status_code=status.HTTP_201_CREATED,
    summary="Receive an enquiry from the landing page (no sign-in, rate limited)",
    responses={429: {"description": "Too many requests"}},
)
async def submit_public_lead(
    payload: PublicLeadCreate, request: Request, db: DbSession
) -> PublicLeadReceived:
    per_visitor_limit.hit(client_ip(request, get_settings().TRUSTED_PROXY_HOPS))
    overall_limit.hit("all")
    await public_lead_service.receive_lead(db, payload)
    return PublicLeadReceived()
