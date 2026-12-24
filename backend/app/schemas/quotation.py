import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.quotation import DiscountType, QuotationStatus


class QuotationItemInput(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    quantity: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    unit: str = Field(default="unit", min_length=1, max_length=30)
    unit_price: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    discount_pct: Decimal = Field(
        default=Decimal("0"), ge=0, le=100, max_digits=5, decimal_places=2
    )
    tax_rate: Decimal = Field(default=Decimal("0"), ge=0, le=100, max_digits=5, decimal_places=2)

    @field_validator("name", "unit")
    @classmethod
    def strip_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("This field cannot be blank.")
        return stripped

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class QuotationCreate(BaseModel):
    deal_id: uuid.UUID
    currency: str = Field(default="BDT", pattern=r"^[A-Z]{3}$")
    discount_type: DiscountType | None = None
    discount_value: Decimal = Field(default=Decimal("0"), ge=0, max_digits=14, decimal_places=2)
    valid_until: date | None = None
    terms: str | None = Field(default=None, max_length=5000)
    items: list[QuotationItemInput] = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def check_discount(self) -> "QuotationCreate":
        if self.discount_value > 0 and self.discount_type is None:
            raise ValueError("Choose a discount type (percent or amount).")
        if self.discount_type == DiscountType.PERCENT and self.discount_value > Decimal("100"):
            raise ValueError("Percent discount cannot exceed 100.")
        return self


class QuotationUpdate(BaseModel):
    version: int = Field(ge=1)
    discount_type: DiscountType | None = None
    discount_value: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    valid_until: date | None = None
    terms: str | None = Field(default=None, max_length=5000)
    items: list[QuotationItemInput] | None = Field(default=None, min_length=1, max_length=200)


class QuotationStatusUpdate(BaseModel):
    version: int = Field(ge=1)
    status: QuotationStatus


class QuotationItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    position: int
    name: str
    description: str | None = None
    quantity: Decimal
    unit: str
    unit_price: Decimal
    discount_pct: Decimal
    tax_rate: Decimal
    line_total: Decimal


class QuotationLeadRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    status: str


class QuotationContactRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    primary_email: str | None = None
    primary_phone_e164: str | None = None


class QuotationCompanyRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    address: str | None = None
    city: str | None = None
    website: str | None = None


class QuotationDealRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    status: str
    amount: Decimal | None = None
    currency: str
    lead_id: uuid.UUID | None = None
    contact_id: uuid.UUID
    company_id: uuid.UUID | None = None
    lead: QuotationLeadRef | None = None
    contact: QuotationContactRef | None = None
    company: QuotationCompanyRef | None = None


class QuotationCreatorRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str


class QuotationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    deal_id: uuid.UUID
    quote_number: str
    revision: int
    status: QuotationStatus
    currency: str
    subtotal: Decimal
    discount_type: DiscountType | None = None
    discount_value: Decimal
    tax_total: Decimal
    grand_total: Decimal
    valid_until: date | None = None
    terms: str | None = None
    sent_at: datetime | None = None
    responded_at: datetime | None = None
    version: int
    created_by: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime
    items: list[QuotationItemRead] = Field(default_factory=list)
    deal: QuotationDealRef | None = None
    creator: QuotationCreatorRef | None = None


class QuotationListResponse(BaseModel):
    items: list[QuotationRead]
    total: int = Field(ge=0)


class QuotationSummary(BaseModel):
    total: int = Field(ge=0)
    draft: int = Field(ge=0)
    sent: int = Field(ge=0)
    accepted: int = Field(ge=0)
    rejected: int = Field(ge=0)
    accepted_value: Decimal
    total_value: Decimal
    currency: str = "BDT"
