"""Foundation: extensions, users hardening, teams

- Enables citext + pg_trgm (pgvector is enabled later by the AI migration).
- users: UUIDv7/now() server defaults, CITEXT email with partial unique index (soft delete),
  role CHECK constraint, new profile columns, team membership.
- teams: team head (lead_id) sees all records scoped to the team.
- Renames the PK to the project naming convention (pk_<table>).

Requires PostgreSQL 18+ (native uuidv7()).

Revision ID: 0002_foundation_users_teams
Revises: 0001_create_users
Create Date: 2026-12-18 16:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0002_foundation_users_teams"
down_revision: str | Sequence[str] | None = "0001_create_users"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROLE_VALUES = ("admin", "manager", "sales_rep")


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS citext")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")

    # ---- users: align with naming convention + server defaults -------------------------------
    # DBs created before the naming convention existed have `users_pkey`; fresh ones already get
    # `pk_users` from 0001 (Alembic applies the convention), so rename only when needed.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conname = 'users_pkey' AND conrelid = 'users'::regclass
            ) THEN
                ALTER TABLE users RENAME CONSTRAINT users_pkey TO pk_users;
            END IF;
        END $$;
        """
    )
    op.alter_column("users", "id", server_default=sa.text("uuidv7()"))
    op.alter_column("users", "created_at", server_default=sa.func.now())
    op.alter_column("users", "updated_at", server_default=sa.func.now())

    # 0001 ORM stored enum *names* ('SALES_REP'); normalize to the declared values.
    op.execute("UPDATE users SET role = lower(role)")
    op.alter_column("users", "role", server_default="sales_rep")
    op.create_check_constraint(
        op.f("ck_users_user_role"),
        "users",
        sa.column("role").in_(ROLE_VALUES),
    )

    # Case-insensitive email, unique among non-deleted users only.
    op.drop_index("ix_users_email", table_name="users")
    op.alter_column(
        "users",
        "email",
        type_=postgresql.CITEXT(),
        existing_type=sa.String(length=255),
        existing_nullable=False,
    )

    op.add_column("users", sa.Column("phone_e164", sa.String(length=20), nullable=True))
    op.add_column(
        "users",
        sa.Column("timezone", sa.String(length=64), nullable=False, server_default="Asia/Dhaka"),
    )
    op.add_column(
        "users",
        sa.Column(
            "preferences",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
    )
    op.add_column("users", sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("team_id", sa.Uuid(as_uuid=True), nullable=True))

    op.create_index(
        "uq_users_email_active",
        "users",
        ["email"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    # ---- teams --------------------------------------------------------------------------------
    op.create_table(
        "teams",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("lead_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_teams")),
        sa.ForeignKeyConstraint(
            ["lead_id"], ["users.id"], name=op.f("fk_teams_lead_id_users"), ondelete="SET NULL"
        ),
    )
    op.create_index(op.f("ix_teams_lead_id"), "teams", ["lead_id"])
    op.create_index(
        "uq_teams_name_active",
        "teams",
        ["name"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_foreign_key(
        op.f("fk_users_team_id_teams"),
        "users",
        "teams",
        ["team_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_users_team_id"), "users", ["team_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_users_team_id"), table_name="users")
    op.drop_constraint(op.f("fk_users_team_id_teams"), "users", type_="foreignkey")

    op.drop_index("uq_teams_name_active", table_name="teams")
    op.drop_index(op.f("ix_teams_lead_id"), table_name="teams")
    op.drop_table("teams")

    op.drop_index("uq_users_email_active", table_name="users")
    for column in (
        "team_id",
        "deleted_at",
        "last_login_at",
        "preferences",
        "timezone",
        "phone_e164",
    ):
        op.drop_column("users", column)

    op.alter_column(
        "users",
        "email",
        type_=sa.String(length=255),
        existing_type=postgresql.CITEXT(),
        existing_nullable=False,
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.drop_constraint(op.f("ck_users_user_role"), "users", type_="check")
    op.alter_column("users", "role", server_default=None)
    op.execute("UPDATE users SET role = upper(role)")

    op.alter_column("users", "updated_at", server_default=None)
    op.alter_column("users", "created_at", server_default=None)
    op.alter_column("users", "id", server_default=None)
    # PK keeps the `pk_users` name: it is valid for 0001 and matches the naming convention.
    # Extensions are left installed on purpose (other objects may depend on them).
