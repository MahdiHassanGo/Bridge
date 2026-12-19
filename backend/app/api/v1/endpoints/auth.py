from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.deps import CurrentUser, DbSession, require_roles
from app.models.user import User, UserRole
from app.schemas.auth import TokenResponse, UserLogin, UserRead, UserRegister
from app.services.auth_service import authenticate_user, list_active_users, register_user

router = APIRouter(prefix="/auth", tags=["Authentication"])
ManagerOrAdmin = Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER))]


@router.post(
    "/register",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new CRM user account",
)
async def register(
    payload: UserRegister,
    db: DbSession,
) -> UserRead:
    user = await register_user(db, payload)
    return UserRead.model_validate(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate and obtain a JWT access token",
)
async def login(
    payload: UserLogin,
    db: DbSession,
) -> TokenResponse:
    return await authenticate_user(db, payload)


@router.get(
    "/me",
    response_model=UserRead,
    summary="Get the currently authenticated user's profile",
)
async def read_current_user(
    current_user: CurrentUser,
) -> UserRead:
    return UserRead.model_validate(current_user)


@router.get(
    "/users",
    response_model=list[UserRead],
    summary="List active users: all for Admin, own teams for Manager",
)
async def read_team_users(
    current_user: ManagerOrAdmin,
    db: DbSession,
) -> list[UserRead]:
    users = await list_active_users(db, current_user)
    return [UserRead.model_validate(user) for user in users]
