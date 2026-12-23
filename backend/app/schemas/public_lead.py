from typing import Literal, Self

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.schemas.contact import ContactInput, _blank_to_none, _validate_phone


class PublicLeadCreate(BaseModel):
    """What a visitor may send from the landing page. No owner, status, source or tags."""

    full_name: str = Field(min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    company_name: str | None = Field(default=None, max_length=200)
    message: str | None = Field(default=None, max_length=2000)
    # Hidden on the page. People leave it empty, form-filling bots usually do not.
    website: str = Field(default="", max_length=500)

    @field_validator("full_name", "company_name", "message", mode="before")
    @classmethod
    def clean_text(cls, value: object) -> object:
        """PostgreSQL text cannot hold NUL characters."""
        return value.replace("\x00", "").strip() if isinstance(value, str) else value

    _blank = field_validator("phone", "email", "company_name", "message", mode="before")(
        _blank_to_none
    )
    _phone = field_validator("phone")(_validate_phone)

    @model_validator(mode="after")
    def require_phone_or_email(self) -> Self:
        if self.phone is None and self.email is None:
            raise ValueError("Enter a phone number or an email address.")
        return self

    def to_contact(self) -> ContactInput:
        return ContactInput(
            full_name=self.full_name,
            phone=self.phone,
            email=self.email,
            company_name=self.company_name,
        )


class PublicLeadReceived(BaseModel):
    """Deliberately empty of data: a public caller must not learn anything about the CRM."""

    status: Literal["received"] = "received"
