import uuid

import pytest
from pydantic import ValidationError

from app.models.activity import ActivityDirection, ActivityType
from app.schemas.activity import ActivityCreate, ActivityUpdate


def test_activity_create_requires_parent_record() -> None:
    with pytest.raises(ValidationError, match="At least one of lead_id"):
        ActivityCreate(type=ActivityType.CALL, subject="Quick intro")


def test_activity_create_accepts_lead_or_contact_parent() -> None:
    lead_id = uuid.uuid4()
    payload = ActivityCreate(
        type=ActivityType.CALL,
        direction=ActivityDirection.OUTBOUND,
        subject="Discovery call",
        body="Confirmed budget and timeline.",
        outcome="connected",
        duration_seconds=420,
        lead_id=lead_id,
    )
    assert payload.lead_id == lead_id
    assert payload.type == ActivityType.CALL
    assert payload.duration_seconds == 420


def test_activity_create_rejects_negative_duration() -> None:
    with pytest.raises(ValidationError):
        ActivityCreate(
            type=ActivityType.CALL,
            duration_seconds=-10,
            lead_id=uuid.uuid4(),
        )


def test_activity_update_allows_partial_fields() -> None:
    payload = ActivityUpdate(subject="Updated subject", outcome="follow_up_needed")
    assert payload.subject == "Updated subject"
    assert payload.outcome == "follow_up_needed"
    assert "body" not in payload.model_fields_set
