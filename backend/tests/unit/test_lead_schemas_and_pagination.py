import uuid
from datetime import UTC, datetime
from decimal import Decimal

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateIndex, CreateTable

from app.core.access import scope_to_user
from app.models import Base
from app.models.lead import Lead
from app.models.user import User, UserRole
from app.schemas.contact import ContactInput, ContactUpdate
from app.schemas.lead import LeadCreate, LeadUpdate
from app.services.contact_service import escape_like
from app.services.pagination import decode_cursor, encode_cursor

CONTACT = {"full_name": "Rahim Uddin", "phone": "01712-345678"}


def test_lead_create_needs_exactly_one_contact_reference() -> None:
    LeadCreate(title="Flat in Dhanmondi", contact=CONTACT)
    LeadCreate(title="Flat in Dhanmondi", contact_id=uuid.uuid4())
    with pytest.raises(ValidationError, match="exactly one"):
        LeadCreate(title="Flat in Dhanmondi")
    with pytest.raises(ValidationError, match="exactly one"):
        LeadCreate(title="Flat in Dhanmondi", contact=CONTACT, contact_id=uuid.uuid4())


def test_lead_create_rejects_inverted_budget_and_bad_currency() -> None:
    with pytest.raises(ValidationError, match="Maximum budget"):
        LeadCreate(title="Office space", contact=CONTACT, budget_min=900, budget_max=100)
    with pytest.raises(ValidationError):
        LeadCreate(title="Office space", contact=CONTACT, currency="taka")
    with pytest.raises(ValidationError):
        LeadCreate(title="Office space", contact=CONTACT, budget_min=-1)
    lead = LeadCreate(title="Office space", contact=CONTACT, budget_min="8000000.00")
    assert lead.budget_min == Decimal("8000000.00")
    assert lead.currency == "BDT"


def test_tags_are_trimmed_lower_cased_and_deduplicated() -> None:
    lead = LeadCreate(title="Office space", contact=CONTACT, tags=[" VIP ", "vip", "", "Urgent"])
    assert lead.tags == ["vip", "urgent"]
    with pytest.raises(ValidationError, match="at most"):
        LeadCreate(title="Office space", contact=CONTACT, tags=[f"t{i}" for i in range(21)])


def test_title_and_name_cannot_be_blank_padding() -> None:
    with pytest.raises(ValidationError):
        LeadCreate(title="   a   ", contact=CONTACT)
    with pytest.raises(ValidationError):
        ContactInput(full_name=" x ")


def test_contact_input_validates_phone_but_keeps_what_was_typed() -> None:
    contact = ContactInput(full_name="Rahim Uddin", phone=" 01712-345678 ", email="")
    assert contact.phone == "01712-345678"
    assert contact.email is None
    with pytest.raises(ValidationError, match="Bangladeshi mobile"):
        ContactInput(full_name="Rahim Uddin", phone="01212345678")


def test_update_models_track_which_fields_were_sent() -> None:
    update = LeadUpdate(version=3, requirements=None)
    assert update.model_fields_set == {"version", "requirements"}
    with pytest.raises(ValidationError):
        LeadUpdate(title="No version")
    with pytest.raises(ValidationError):
        LeadUpdate(version=1, status="won")
    cleared = ContactUpdate(phone="")
    assert "phone" in cleared.model_fields_set and cleared.phone is None


def test_cursor_roundtrip_and_tamper_rejection() -> None:
    created_at = datetime(2026, 12, 18, 10, 30, 15, 123456, tzinfo=UTC)
    row_id = uuid.uuid4()
    assert decode_cursor(encode_cursor(created_at, row_id)) == (created_at, row_id)
    for bad in ("not-a-cursor", "", "!!!!", "YWJj"):
        with pytest.raises(HTTPException) as error:
            decode_cursor(bad)
        assert error.value.status_code == 400


def test_escape_like_neutralizes_wildcards() -> None:
    assert escape_like("50%_off\\") == "50\\%\\_off\\\\"


def test_lead_queries_are_scoped_by_role() -> None:
    def sql_for(role: UserRole) -> str:
        user = User(id=uuid.uuid4(), role=role)
        stmt = scope_to_user(select(Lead.id), Lead, user)
        return str(stmt.compile(dialect=postgresql.dialect()))

    assert "WHERE" not in sql_for(UserRole.ADMIN)
    assert "leads.owner_id" in sql_for(UserRole.SALES_REP)
    assert "leads.team_id" not in sql_for(UserRole.SALES_REP)
    manager_sql = sql_for(UserRole.MANAGER)
    assert "leads.owner_id" in manager_sql and "leads.team_id IN" in manager_sql


def test_crm_tables_render_valid_postgres_ddl() -> None:
    dialect = postgresql.dialect()
    rendered = {}
    for name in ("companies", "contacts", "contact_identifiers", "lead_sources", "leads"):
        table = Base.metadata.tables[name]
        ddl = str(CreateTable(table).compile(dialect=dialect))
        ddl += "".join(str(CreateIndex(ix).compile(dialect=dialect)) for ix in table.indexes)
        rendered[name] = ddl

    leads = rendered["leads"]
    assert "CONSTRAINT ck_leads_status CHECK" in leads
    assert "CONSTRAINT ck_leads_budget_range CHECK" in leads
    assert "fk_leads_contact_id_contacts" in leads and "ON DELETE RESTRICT" in leads
    assert "USING gin (tags)" in leads
    assert "WHERE deleted_at IS NULL" in leads
    assert "GENERATED ALWAYS AS IDENTITY" in rendered["lead_sources"]
    assert "gin_trgm_ops" in rendered["contacts"]
    assert "UNIQUE INDEX uq_contact_identifiers_primary" in rendered["contact_identifiers"]
    assert "WHERE is_primary" in rendered["contact_identifiers"]
