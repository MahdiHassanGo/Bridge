"""CRM core: companies, contacts, contact_identifiers, lead_sources, leads

Feature 1 (Lead & Contact Management).
`leads.conversation_import_id` has no foreign key yet. The Chat-to-Lead migration adds it once
`conversation_imports` exists.

Revision ID: 0003_crm_core
Revises: 0002_foundation_users_teams
Create Date: 2026-12-18 22:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0003_crm_core"
down_revision: str | Sequence[str] | None = "0002_foundation_users_teams"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LEAD_SOURCES = (
    ("whatsapp", "WhatsApp"),
    ("messenger", "Messenger"),
    ("facebook", "Facebook"),
    ("phone_call", "Phone call"),
    ("referral", "Referral"),
    ("walk_in", "Walk-in"),
    ("website", "Website"),
    ("other", "Other"),
)
ACTIVE = sa.text("deleted_at IS NULL")


def _id() -> sa.Column:
    return sa.Column(
        "id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")
    )


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    ]


def upgrade() -> None:
    # ---- companies ----------------------------------------------------------------------------
    op.create_table(
        "companies",
        _id(),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("industry", sa.String(length=80), nullable=True),
        sa.Column("website", sa.String(length=255), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("city", sa.String(length=80), nullable=True),
        sa.Column("owner_id", sa.Uuid(as_uuid=True), nullable=True),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_companies")),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name=op.f("fk_companies_owner_id_users"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(op.f("ix_companies_owner_id"), "companies", ["owner_id"])
    op.create_index(
        "ix_companies_name_trgm",
        "companies",
        ["name"],
        postgresql_using="gin",
        postgresql_ops={"name": "gin_trgm_ops"},
        postgresql_where=ACTIVE,
    )

    # ---- contacts -----------------------------------------------------------------------------
    op.create_table(
        "contacts",
        _id(),
        sa.Column("company_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("full_name", sa.String(length=160), nullable=False),
        sa.Column("job_title", sa.String(length=120), nullable=True),
        sa.Column("preferred_language", sa.String(length=8), nullable=True),
        sa.Column("primary_email", postgresql.CITEXT(), nullable=True),
        sa.Column("primary_phone_e164", sa.String(length=20), nullable=True),
        sa.Column("owner_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("team_id", sa.Uuid(as_uuid=True), nullable=True),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contacts")),
        sa.ForeignKeyConstraint(
            ["company_id"],
            ["companies.id"],
            name=op.f("fk_contacts_company_id_companies"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["users.id"], name=op.f("fk_contacts_owner_id_users"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["team_id"], ["teams.id"], name=op.f("fk_contacts_team_id_teams"), ondelete="SET NULL"
        ),
        sa.CheckConstraint(
            "preferred_language IN ('bn','en','banglish')",
            name=op.f("ck_contacts_preferred_language"),
        ),
    )
    op.create_index("ix_contacts_company", "contacts", ["company_id"])
    op.create_index(op.f("ix_contacts_owner_id"), "contacts", ["owner_id"])
    op.create_index(op.f("ix_contacts_team_id"), "contacts", ["team_id"])
    op.create_index(
        "ix_contacts_team_owner", "contacts", ["team_id", "owner_id"], postgresql_where=ACTIVE
    )
    op.create_index(
        "ix_contacts_name_trgm",
        "contacts",
        ["full_name"],
        postgresql_using="gin",
        postgresql_ops={"full_name": "gin_trgm_ops"},
        postgresql_where=ACTIVE,
    )

    # ---- contact_identifiers ------------------------------------------------------------------
    op.create_table(
        "contact_identifiers",
        _id(),
        sa.Column("contact_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("value_raw", sa.String(length=255), nullable=False),
        sa.Column("value_normalized", sa.String(length=255), nullable=False),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contact_identifiers")),
        sa.ForeignKeyConstraint(
            ["contact_id"],
            ["contacts.id"],
            name=op.f("fk_contact_identifiers_contact_id_contacts"),
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "kind IN ('phone','email','whatsapp','messenger','other')",
            name=op.f("ck_contact_identifiers_kind"),
        ),
    )
    # Not unique on purpose: a shared family or office phone can belong to several contacts.
    op.create_index(
        "ix_contact_identifiers_lookup", "contact_identifiers", ["kind", "value_normalized"]
    )
    op.create_index(
        "uq_contact_identifiers_primary",
        "contact_identifiers",
        ["contact_id", "kind"],
        unique=True,
        postgresql_where=sa.text("is_primary"),
    )

    # ---- lead_sources -------------------------------------------------------------------------
    lead_sources = op.create_table(
        "lead_sources",
        sa.Column("id", sa.SmallInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("code", sa.String(length=40), nullable=False),
        sa.Column("label", sa.String(length=80), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lead_sources")),
        sa.UniqueConstraint("code", name=op.f("uq_lead_sources_code")),
    )
    op.bulk_insert(lead_sources, [{"code": code, "label": label} for code, label in LEAD_SOURCES])

    # ---- leads --------------------------------------------------------------------------------
    op.create_table(
        "leads",
        _id(),
        sa.Column("contact_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("company_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("source_id", sa.SmallInteger(), nullable=True),
        sa.Column("owner_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("team_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="new"),
        sa.Column("requirements", sa.Text(), nullable=True),
        sa.Column("budget_min", sa.Numeric(14, 2), nullable=True),
        sa.Column("budget_max", sa.Numeric(14, 2), nullable=True),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="BDT"),
        sa.Column(
            "tags", postgresql.ARRAY(sa.Text()), nullable=False, server_default=sa.text("'{}'")
        ),
        sa.Column(
            "custom_data", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")
        ),
        sa.Column("score", sa.SmallInteger(), nullable=True),
        sa.Column("score_band", sa.String(length=8), nullable=True),
        sa.Column("scored_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("converted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("conversation_import_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_leads")),
        sa.ForeignKeyConstraint(
            ["contact_id"],
            ["contacts.id"],
            name=op.f("fk_leads_contact_id_contacts"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["company_id"],
            ["companies.id"],
            name=op.f("fk_leads_company_id_companies"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["source_id"], ["lead_sources.id"], name=op.f("fk_leads_source_id_lead_sources")
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["users.id"], name=op.f("fk_leads_owner_id_users"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["team_id"], ["teams.id"], name=op.f("fk_leads_team_id_teams"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_leads_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "status IN ('new','contacted','qualified','unqualified','converted')",
            name=op.f("ck_leads_status"),
        ),
        sa.CheckConstraint("score BETWEEN 0 AND 100", name=op.f("ck_leads_score_range")),
        sa.CheckConstraint("score_band IN ('hot','warm','cold')", name=op.f("ck_leads_score_band")),
        sa.CheckConstraint(
            "budget_max IS NULL OR budget_min IS NULL OR budget_max >= budget_min",
            name=op.f("ck_leads_budget_range"),
        ),
    )
    op.create_index(
        "ix_leads_owner_status",
        "leads",
        ["owner_id", "status", sa.text("created_at DESC")],
        postgresql_where=ACTIVE,
    )
    op.create_index(
        "ix_leads_team_status",
        "leads",
        ["team_id", "status", sa.text("created_at DESC")],
        postgresql_where=ACTIVE,
    )
    op.create_index(
        "ix_leads_priority",
        "leads",
        ["score_band", sa.text("score DESC")],
        postgresql_where=sa.text("deleted_at IS NULL AND status <> 'converted'"),
    )
    op.create_index(
        "ix_leads_inactive",
        "leads",
        ["last_activity_at"],
        postgresql_where=sa.text(
            "deleted_at IS NULL AND status IN ('new','contacted','qualified')"
        ),
    )
    op.create_index("ix_leads_contact", "leads", ["contact_id"])
    op.create_index("ix_leads_company", "leads", ["company_id"])
    op.create_index("ix_leads_source", "leads", ["source_id", "created_at"])
    op.create_index("ix_leads_tags", "leads", ["tags"], postgresql_using="gin")
    op.create_index(op.f("ix_leads_created_by"), "leads", ["created_by"])


def downgrade() -> None:
    op.drop_table("leads")
    op.drop_table("lead_sources")
    op.drop_table("contact_identifiers")
    op.drop_table("contacts")
    op.drop_table("companies")
