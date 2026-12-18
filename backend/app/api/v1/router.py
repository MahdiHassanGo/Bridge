from fastapi import APIRouter

from app.api.v1.endpoints import auth

api_router = APIRouter()
api_router.include_router(auth.router)

# Teammates: mount feature routers here as each module is merged into dev, e.g.:
# api_router.include_router(leads.router)
# api_router.include_router(pipeline.router)
