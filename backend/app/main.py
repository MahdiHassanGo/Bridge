import asyncio
import os
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import helpers.date_helper
import helpers.file_helper
import helpers.string_helper
import helpers.validation_helper

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from starlette.types import ASGIApp, Receive, Scope, Send

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.deps import DbSession
from app.realtime.sio import mount_socketio
from app.services import follow_up_engine


def _follow_up_sweep_disabled() -> bool:
    flag = os.getenv("DISABLE_FOLLOW_UP_SWEEP", "").strip().lower()
    if flag in {"1", "true", "yes", "on"}:
        return True
    return "pytest" in sys.modules or bool(os.getenv("PYTEST_CURRENT_TEST"))


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    sweep_task: asyncio.Task[None] | None = None
    if not _follow_up_sweep_disabled():
        sweep_task = asyncio.create_task(follow_up_engine.reminder_sweep_loop())
    try:
        yield
    finally:
        if sweep_task is not None:
            sweep_task.cancel()
            try:
                await sweep_task
            except asyncio.CancelledError:
                pass


class _RestCORSMiddleware:
    """Apply FastAPI CORS headers to HTTP routes while letting Socket.IO own `/socket.io` CORS."""

    def __init__(self, app: ASGIApp, **cors_kwargs: Any) -> None:
        self._plain_app = app
        self._cors_app = CORSMiddleware(app, **cors_kwargs)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope.get("path", "").startswith("/socket.io"):
            await self._plain_app(scope, receive, send)
            return
        await self._cors_app(scope, receive, send)


def create_app() -> FastAPI:
    """Create and configure the Bridge FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.PROJECT_NAME,
        version="0.1.0",
        openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        _RestCORSMiddleware,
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
