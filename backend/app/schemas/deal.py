from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CreateDeal(Payload):
    lead_id: UUID
    lead_version: int = Field(ge=1)
    title: str = Field(min_length=1, max_length=200)
    amount: Decimal | None = Field(None, ge=0, max_digits=14, decimal_places=2)
    currency: str = Field("BDT", pattern=r"^[A-Z]{3}$")
    expected_close_date: date | None = None


class EditLoss(Payload):
    version: int = Field(ge=1)
    lost_reason_id: int | None = Field(None, gt=0, le=32767)
    lost_competitor: str | None = Field(None, max_length=120)
    lost_note: str | None = Field(None, max_length=2000)

    @field_validator("lost_competitor", "lost_note")
    @classmethod
    def clean(cls, value):
        return value or None

    @model_validator(mode="after")
    def check_fields(self):
        if "lost_reason_id" in self.model_fields_set and not self.lost_reason_id:
            raise ValueError("Select a reason.")
        if not self.model_fields_set - {"version"}:
            raise ValueError("Provide loss details.")
        return self


class MarkLost(EditLoss):
    lost_reason_id: int = Field(gt=0, le=32767)


Label = Annotated[str, Field(min_length=1, max_length=80)]


class NewReason(Payload):
    label: Label
    code: str = Field(pattern="^[a-z][a-z0-9_]{0,39}$")


class UpdateReason(Payload):
    label: Label | None = None
    is_active: bool | None = None


class ReportFilters(BaseModel):
    start: date | None = None
    end: date | None = None
    team: list[str] = []
    owner: list[str] = []
    source: list[str] = []
    reason: list[str] = []
    stage: list[str] = []
    competitor: list[str] = []
    currency: list[str] = []
    minimum: Decimal | None = Field(None, ge=0)
    maximum: Decimal | None = Field(None, ge=0)
    completeness: Literal["all", "complete", "incomplete"] = "all"
    q: str = Field("", max_length=200)
    cursor: str | None = None
    limit: int = Field(20, ge=1, le=100)

    @model_validator(mode="after")
    def validate_ranges(self):
        if bool(self.start) != bool(self.end) or (
            self.start and (self.start > self.end or self.end.year > 9998 or self.start.year < 1970)
        ):
            raise ValueError("Select a valid start and end date.")
        if self.maximum is not None and self.minimum is not None and self.maximum < self.minimum:
            raise ValueError("Check the amount range.")
        return self
