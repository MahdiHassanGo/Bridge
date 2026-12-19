from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access import visible_users_clause
from app.core.security import create_access_token, hash_password, verify_password
from app.models.mixins import utcnow
from app.models.user import User, UserRole
from app.schemas.auth import TokenResponse, UserLogin, UserRead, UserRegister


async def register_user(db: AsyncSession, payload: UserRegister) -> User:
    """Create a new active user with the default sales_rep role."""
    normalized_email = payload.email.strip().lower()
    existing = await db.execute(select(User).where(User.email == normalized_email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=normalized_email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role=UserRole.SALES_REP,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def authenticate_user(db: AsyncSession, payload: UserLogin) -> TokenResponse:
    """Validate credentials and return a signed access token."""
    normalized_email = payload.email.strip().lower()
    result = await db.execute(select(User).where(User.email == normalized_email))
    user = result.scalar_one_or_none()

    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    user.last_login_at = utcnow()
    await db.commit()

    token = create_access_token(subject=str(user.id), role=user.role.value)
    return TokenResponse(access_token=token, user=UserRead.model_validate(user))


async def list_active_users(db: AsyncSession, current_user: User) -> list[User]:
    """Return active users visible to `current_user` (admins: all, team heads: their teams)."""
    stmt = select(User).where(User.is_active.is_(True)).order_by(User.full_name.asc())
    clause = visible_users_clause(current_user)
    if clause is not None:
        stmt = stmt.where(clause)
    result = await db.execute(stmt)
    return list(result.scalars().all())
