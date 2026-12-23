"""Socket.IO server and real-time event emission helpers (Feature 12)."""

import logging
import uuid
from typing import Any

import jwt
import socketio
from fastapi import FastAPI

from app.core.config import get_settings
from app.core.security import decode_access_token

logger = logging.getLogger(__name__)

_settings = get_settings()

sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins=_settings.CORS_ORIGINS,
)


def user_room(user_id: uuid.UUID | str) -> str:
    return f"user:{user_id}"


def _extract_token(environ: dict[str, Any], auth: dict[str, Any] | None) -> str | None:
    if isinstance(auth, dict) and isinstance(auth.get("token"), str) and auth["token"].strip():
        return auth["token"].strip()
    header = environ.get("HTTP_AUTHORIZATION")
    if isinstance(header, str) and header.lower().startswith("bearer "):
        return header[7:].strip() or None
    return None


@sio.event
async def connect(sid: str, environ: dict[str, Any], auth: dict[str, Any] | None = None) -> bool:
    """Authenticate Socket.IO connections with the existing JWT and join the user's room."""
    token = _extract_token(environ, auth)
    if not token:
        logger.debug("Rejected Socket.IO connection %s: missing token", sid)
        return False
    try:
        claims = decode_access_token(token)
        subject = claims.get("sub")
        if not subject:
            return False
        user_id = str(uuid.UUID(str(subject)))
    except (jwt.PyJWTError, ValueError):
        logger.debug("Rejected Socket.IO connection %s: invalid token", sid)
        return False

    await sio.save_session(sid, {"user_id": user_id})
    await sio.enter_room(sid, user_room(user_id))
    return True


@sio.event
async def disconnect(sid: str) -> None:
    try:
        session = await sio.get_session(sid)
    except KeyError:
        return
    user_id = session.get("user_id") if isinstance(session, dict) else None
    if user_id:
        await sio.leave_room(sid, user_room(user_id))


async def emit_notification(recipient_id: uuid.UUID | str, payload: dict[str, Any]) -> None:
    """Push a committed notification to every active Socket.IO session for `recipient_id`."""
    try:
        await sio.emit("notification:new", payload, room=user_room(recipient_id))
    except Exception:
        # Delivery failure must never break the already-committed HTTP write.
        logger.exception("Failed to emit Socket.IO notification to %s", recipient_id)


def mount_socketio(app: FastAPI) -> None:
    """Mount the Socket.IO ASGI sub-app on `/socket.io` of the FastAPI app."""
    sio.eio.cors_allowed_origins = get_settings().CORS_ORIGINS
    app.mount("/socket.io", socketio.ASGIApp(sio, socketio_path=""))
