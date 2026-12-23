from datetime import date
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.deal import CreateDeal, MarkLost, ReportFilters
from app.services.lost_reports import bucket, rate


def test_loss_validation():
    with pytest.raises(ValidationError):
        MarkLost(version=1)
    with pytest.raises(ValidationError):
        MarkLost(version=1, lost_reason_id=1, lost_competitor="x" * 121)
    assert MarkLost(version=2, lost_reason_id=3, lost_note="   ").lost_note is None
    for amount in ("-1", "5.123"):
        with pytest.raises(ValidationError):
            CreateDeal(lead_id=uuid4(), lead_version=1, title="A", amount=amount)
    with pytest.raises(ValidationError):
        ReportFilters(start=date(2026, 12, 31), end=date(2026, 12, 1))


def test_metrics():
    assert rate(58, 22) == 72.5
    assert rate(0, 0) is None
    assert bucket(date(2026, 12, 19), "week") == date(2026, 12, 14)
