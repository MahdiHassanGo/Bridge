"""Runs the real Alembic migrations (upgrade -> downgrade -> upgrade) against the test database."""

import asyncio

import pytest
from alembic.config import Config
from sqlalchemy import inspect
from sqlalchemy.ext.asyncio import create_async_engine

from alembic import command
from tests.conftest import TEST_DB_URL, reset_schema


def _alembic_config() -> Config:
    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", TEST_DB_URL)
    return config


async def _reset() -> None:
    engine = create_async_engine(TEST_DB_URL)
    try:
        await reset_schema(engine, create_extensions=False)
    except OSError as exc:  # connection refused
        await engine.dispose()
        pytest.exit(
            f"PostgreSQL test database unreachable at {TEST_DB_URL}. "
            f"Run `docker compose up -d db` first. ({exc})",
            returncode=1,
        )
    await engine.dispose()


async def _tables_and_indexes() -> tuple[set[str], set[str]]:
    engine = create_async_engine(TEST_DB_URL)
    async with engine.connect() as conn:

        def _inspect(sync_conn):  # type: ignore[no-untyped-def]
            insp = inspect(sync_conn)
            tables = set(insp.get_table_names())
            indexes = (
                {ix["name"] for ix in insp.get_indexes("users")} if "users" in tables else set()
            )
            return tables, indexes

        result = await conn.run_sync(_inspect)
    await engine.dispose()
    return result


def test_migrations_upgrade_downgrade_roundtrip() -> None:
    asyncio.run(_reset())
    config = _alembic_config()

    command.upgrade(config, "head")
    tables, user_indexes = asyncio.run(_tables_and_indexes())
    assert {"users", "teams"} <= tables
    assert {"uq_users_email_active", "ix_users_team_id"} <= user_indexes

    command.downgrade(config, "base")
    tables, _ = asyncio.run(_tables_and_indexes())
    assert tables == {"alembic_version"}

    command.upgrade(config, "head")
    asyncio.run(_reset())
