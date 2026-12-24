from fastapi import APIRouter

from app.api.v1.endpoints import (
    activities,
    analytics,
    assistant,
    auth,
    contacts,
    deals,
    follow_ups,
    interaction_summary,
    lead_capture,
    lead_scoring,
    leads,
    notifications,
    pipeline,
    public_leads,
    quotations,
    todays_plan,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(deals.router)
api_router.include_router(lead_capture.router)
api_router.include_router(leads.router)
api_router.include_router(lead_scoring.router)
api_router.include_router(contacts.router)
api_router.include_router(analytics.router)
api_router.include_router(activities.router)
api_router.include_router(follow_ups.router)
api_router.include_router(pipeline.router)
api_router.include_router(assistant.router)
api_router.include_router(interaction_summary.router)
api_router.include_router(notifications.router)
api_router.include_router(public_leads.router)
api_router.include_router(quotations.router)
api_router.include_router(todays_plan.router)

# Teammates: mount feature routers here as each module is merged into dev, e.g.:
# api_router.include_router(pipeline.router)
