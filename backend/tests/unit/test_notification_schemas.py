import uuid
from datetime import UTC, datetime

from app.realtime.sio import _extract_token, user_room
from app.schemas.notification import (
    MarkAllReadResponse,
    NotificationRead,
    UnreadCountResponse,
)


def test_user_room_format() -> None:
    uid = uuid.uuid4()
    assert user_room(uid) == f"user:{uid}"


def test_extract_token_prefers_auth_dict_then_header() -> None:
    assert _extract_token({}, {"token": "abc.def.ghi"}) == "abc.def.ghi"
    assert _extract_token({"HTTP_AUTHORIZATION": "Bearer xyz"}, None) == "xyz"
    assert _extract_token({}, None) is None
    assert _extract_token({"HTTP_AUTHORIZATION": "Basic 123"}, {}) is None


def test_notification_schemas_serialize() -> None:
    now = datetime.now(UTC)
    item = NotificationRead(
        id=uuid.uuid4(),
        recipient_id=uuid.uuid4(),
        type="lead.assigned",
        title="Lead assigned: CRM Upgrade",
        body="Manager assigned this lead to you.",
        link_path="/leads/123",
        payload={"lead_id": "123"},
        created_at=now,
    )
    dumped = item.model_dump(mode="json")
    assert dumped["type"] == "lead.assigned"
    assert dumped["link_path"] == "/leads/123"
    assert UnreadCountResponse(unread_count=3).unread_count == 3
    assert MarkAllReadResponse(updated_count=2).updated_count == 2
