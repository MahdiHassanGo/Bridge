import math
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.pipeline import (
    CreatePipelineDealRequest,
    MoveDealRequest,
    UpdateDealRequest,
)


def test_create_pipeline_deal_request_validates_fields():
    lead_id = uuid4()
    stage_id = uuid4()
    req = CreatePipelineDealRequest(
        lead_id=lead_id,
        lead_version=1,
        title="  Enterprise Plan  ",
        amount=Decimal("100000.00"),
        stage_id=stage_id,
    )
    assert req.title == "Enterprise Plan"
    assert req.currency == "BDT"
    assert req.stage_id == stage_id

    with pytest.raises(ValidationError):
        CreatePipelineDealRequest(
            lead_id=lead_id,
            lead_version=0,
            title="Invalid",
        )


def test_move_deal_request_normalizes_and_validates():
    stage_id = uuid4()
    req = MoveDealRequest(
        version=2,
        stage_id=stage_id,
        kanban_position=1500.5,
        lost_competitor="   ",
        lost_note="  Budget frozen  ",
    )
    assert req.lost_competitor is None
    assert req.lost_note == "Budget frozen"

    for bad_pos in (math.nan, math.inf, -math.inf):
        with pytest.raises(ValidationError):
            MoveDealRequest(version=1, stage_id=stage_id, kanban_position=bad_pos)

    with pytest.raises(ValidationError):
        MoveDealRequest(version=0, stage_id=stage_id)

    with pytest.raises(ValidationError):
        MoveDealRequest(version=1, stage_id=stage_id, extra_field="nope")  # type: ignore[call-arg]


def test_update_deal_request_rejects_empty_and_invalid_values():
    with pytest.raises(ValidationError, match="at least one field"):
        UpdateDealRequest(version=1)

    with pytest.raises(ValidationError, match="Title cannot be empty"):
        UpdateDealRequest(version=1, title=None)

    with pytest.raises(ValidationError, match="Currency cannot be empty"):
        UpdateDealRequest(version=1, currency=None)

    with pytest.raises(ValidationError):
        UpdateDealRequest(version=1, currency="bdt")

    with pytest.raises(ValidationError):
        UpdateDealRequest(version=1, amount=Decimal("-10.00"))

    valid = UpdateDealRequest(version=3, title="Enterprise Plan", amount=Decimal("25000.50"))
    assert valid.title == "Enterprise Plan"
    assert valid.amount == Decimal("25000.50")
