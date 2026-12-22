from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

import helpers.date_helper
import helpers.file_helper
import helpers.string_helper
import helpers.validation_helper

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.deps import DbSession
from app.realtime.sio import mount_socketio


def create_app() -> FastAPI:
    """Create and configure the Bridge FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.PROJECT_NAME,
        version="0.1.0",
        openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health", tags=["Health"])
    async def health_check(db: DbSession) -> dict[str, str]:
        await db.execute(text("SELECT 1"))
        return {"status": "ok", "database": "connected"}

    app.include_router(api_router, prefix=settings.API_V1_PREFIX)
    mount_socketio(app)
    return app


app = create_app()
