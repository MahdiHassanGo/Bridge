import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import UserRole


class UserRegister(BaseModel):
    """Payload to register a new CRM user account."""

    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=72)


class UserLogin(BaseModel):
    """Payload to authenticate with email and password."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


class UserRead(BaseModel):
    """Public user representation returned by API endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str
    role: UserRole
    is_active: bool
    team_id: uuid.UUID | None = None
    created_at: datetime


class TokenResponse(BaseModel):
    """JWT access token response paired with the authenticated user."""

    access_token: str
    token_type: str = "bearer"
    user: UserRead
