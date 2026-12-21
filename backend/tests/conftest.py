import os
from collections.abc import AsyncGenerator

# A key in a developer's .env must never make the tests call Gemini or OpenRouter.
os.environ["GEMINI_API_KEY"] = ""
os.environ["OPENROUTER_API_KEY"] = ""

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import app.models  # noqa: F401 - register all ORM models on Base.metadata
from app.core.config import get_settings
from app.core.database import Base, get_db
from app.main import app

# Tests run against real PostgreSQL 18 (JSONB, CITEXT, partial indexes, uuidv7() ...).
# Start it with `docker compose up -d db`; the bridge_test database is created automatically.
TEST_DB_URL = get_settings().TEST_DATABASE_URL
REQUIRED_EXTENSIONS = ("citext", "pg_trgm")


async def reset_schema(engine, *, create_extensions: bool = True) -> None:  # type: ignore[no-untyped-def]
    async with engine.begin() as conn:
        await conn.execute(text("DROP SCHEMA public CASCADE"))
        await conn.execute(text("CREATE SCHEMA public"))
        if create_extensions:
            for extension in REQUIRED_EXTENSIONS:
                await conn.execute(text(f"CREATE EXTENSION IF NOT EXISTS {extension}"))


@pytest.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    engine = create_async_engine(TEST_DB_URL, echo=False)
    try:
        await reset_schema(engine)
    except OSError as exc:  # connection refused
        pytest.exit(
            f"PostgreSQL test database unreachable at {TEST_DB_URL}. "
            f"Run `docker compose up -d db` first. ({exc})",
            returncode=1,
        )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    async with session_factory() as session:
        yield session

    await engine.dispose()


@pytest.fixture
async def client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as async_client:
        yield async_client
    app.dependency_overrides.clear()
