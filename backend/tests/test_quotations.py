"""Feature 9: Automated Quotation & Proposal Generator tests."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.company import Company
from app.models.contact import Contact
from app.models.deal import Deal, Pipeline, PipelineStage
from app.models.lead import Lead
from app.models.quotation import DiscountType, QuotationStatus
from app.models.user import User, UserRole
from app.schemas.quotation import QuotationItemInput
from app.services.pdf.quotation_pdf import (
    QuotationPdfData,
    QuotationPdfItem,
    render_quotation_pdf,
)
from app.services.quotation_service import calculate_quotation

PASSWORD = "Password123!"
QUOTATIONS = "/api/v1/quotations"
ACTIVITIES = "/api/v1/activities"


def dec(value: Any) -> Decimal:
    return Decimal(str(value))


def make_user(email: str = "rep@example.com") -> User:
    return User(
        email=email,
        full_name="Sales Rep",
        hashed_password=hash_password(PASSWORD),
        role=UserRole.SALES_REP,
    )


async def seed_rep_with_deal(db: AsyncSession, email: str = "rep@example.com") -> dict[str, Any]:
    rep = make_user(email)
    company = Company(name="Uddin Traders", address="House 12, Road 5", city="Dhaka")
    db.add_all([rep, company])
    await db.flush()
    contact = Contact(
        full_name="Rahim Uddin",
        primary_email="rahim@example.com",
        primary_phone_e164="+8801712345678",
        company_id=company.id,
        owner_id=rep.id,
    )
    db.add(contact)
    await db.flush()
    lead = Lead(
        title="Dhanmondi flat",
        contact_id=contact.id,
        company_id=company.id,
        owner_id=rep.id,
        status="qualified",
        budget_max=Decimal("8000000"),
    )
    pipeline = Pipeline(name="Sales", is_default=True)
    db.add_all([lead, pipeline])
    await db.flush()
    stage = PipelineStage(pipeline_id=pipeline.id, name="New Lead", position=0, stage_type="open")
    db.add(stage)
    await db.flush()
    deal = Deal(
        lead_id=lead.id,
        contact_id=contact.id,
        company_id=company.id,
        pipeline_id=pipeline.id,
        stage_id=stage.id,
        owner_id=rep.id,
        title="Dhanmondi flat deal",
        amount=Decimal("7800000"),
        kanban_position=1000,
    )
    db.add(deal)
    await db.commit()
    return {
        "rep": rep,
        "company": company,
        "contact": contact,
        "lead": lead,
        "deal": deal,
    }


async def login(client: AsyncClient, user: User) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": PASSWORD}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def sample_payload(deal_id: str, **overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "deal_id": deal_id,
        "currency": "BDT",
        "discount_type": "percent",
        "discount_value": "5",
        "valid_until": (date.today() + timedelta(days=14)).isoformat(),
        "terms": "50% advance, balance before handover.",
        "items": [
            {
                "name": "Interior design",
                "description": "Full apartment design package",
                "quantity": "2",
                "unit": "unit",
                "unit_price": "50000",
                "discount_pct": "10",
                "tax_rate": "5",
            }
        ],
    }
    payload.update(overrides)
    return payload


async def create_quotation(
    client: AsyncClient, headers: dict[str, str], payload: dict[str, Any]
) -> dict[str, Any]:
    response = await client.post(QUOTATIONS, json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


# ---------------------------------------------------------------------------
# Pure calculation / PDF tests
# ---------------------------------------------------------------------------


def test_calculate_line_item_and_overall_discount_tax() -> None:
    item = QuotationItemInput(
        name="Interior design",
        quantity=Decimal("2"),
        unit_price=Decimal("50000"),
        discount_pct=Decimal("10"),
        tax_rate=Decimal("5"),
    )
    result = calculate_quotation([item], DiscountType.PERCENT, Decimal("5"))

    line = result.items[0]
    assert line.line_total == Decimal("94500.00")
    assert result.subtotal == Decimal("90000.00")
    assert result.discount_amount == Decimal("4500.00")
    assert result.tax_total == Decimal("4500.00")
    assert result.grand_total == Decimal("90000.00")


def test_calculate_fixed_amount_discount_and_rounding() -> None:
    items = [
        {
            "name": "Consulting",
            "quantity": "1.5",
            "unit_price": "333.33",
            "discount_pct": "0",
            "tax_rate": "0",
        },
        {
            "name": "Support",
            "quantity": "1",
            "unit_price": "100",
            "discount_pct": "10",
            "tax_rate": "15",
        },
    ]
    result = calculate_quotation(items, DiscountType.AMOUNT, Decimal("50"))

    # 1.5 * 333.33 = 499.995 + 90 = 589.995 -> rounds half-up to 590.00.
    assert result.subtotal == Decimal("590.00")
    assert result.discount_amount == Decimal("50.00")
    assert result.tax_total == Decimal("13.50")
    assert result.grand_total == Decimal("553.50")


def test_calculate_validation_errors() -> None:
    item = QuotationItemInput(name="Item", quantity=Decimal("1"), unit_price=Decimal("100"))
    import pytest

    with pytest.raises(ValueError, match="At least one"):
        calculate_quotation([], None, 0)
    with pytest.raises(ValueError, match="Discount cannot exceed"):
        calculate_quotation([item], DiscountType.AMOUNT, Decimal("500"))
    with pytest.raises(ValueError, match="Choose a discount type"):
        calculate_quotation([item], None, Decimal("10"))
    with pytest.raises(ValueError, match="Percent discount"):
        calculate_quotation([item], DiscountType.PERCENT, Decimal("150"))


def test_pdf_renderer_produces_valid_downloadable_document() -> None:
    pdf = render_quotation_pdf(
        QuotationPdfData(
            quote_number="QT-2026-0007",
            revision=1,
            status="draft",
            currency="BDT",
            issue_date=date(2026, 12, 25),
            valid_until=date(2027, 1, 8),
            deal_title="Dhanmondi flat deal",
            contact_name="Rahim Uddin",
            contact_email="rahim@example.com",
            contact_phone="+8801712345678",
            company_name="Uddin Traders",
            company_address="House 12, Road 5",
            company_city="Dhaka",
            lead_title="Dhanmondi flat",
            items=[
                QuotationPdfItem(
                    position=1,
                    name="Interior design",
                    description="Full apartment design package",
                    quantity=Decimal("2"),
                    unit="unit",
                    unit_price=Decimal("50000"),
                    discount_pct=Decimal("10"),
                    tax_rate=Decimal("5"),
                    line_total=Decimal("94500.00"),
                )
            ],
            subtotal=Decimal("90000.00"),
            discount_type="percent",
            discount_value=Decimal("5"),
            discount_amount=Decimal("4500.00"),
            tax_total=Decimal("4500.00"),
            grand_total=Decimal("90000.00"),
            terms="50% advance, balance before handover.",
            created_by_name="Sales Rep",
        )
    )

    assert pdf.startswith(b"%PDF-1.4")
    assert pdf.rstrip().endswith(b"%%EOF")
    assert b"QUOTATION" in pdf
    assert b"QT-2026-0007" in pdf
    assert b"Dhanmondi flat deal" in pdf
    assert b"Uddin Traders" in pdf
    assert b"Interior design" in pdf
    assert b"GRAND TOTAL" in pdf
    assert b"90,000.00" in pdf
    assert b"50% advance" in pdf
    assert len(pdf) > 1500


# ---------------------------------------------------------------------------
# API integration tests
# ---------------------------------------------------------------------------


async def test_create_edit_and_calculate_quotation(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    seeded = await seed_rep_with_deal(db_session)
    headers = await login(client, seeded["rep"])
    payload = sample_payload(str(seeded["deal"].id))

    quotation = await create_quotation(client, headers, payload)

    assert quotation["quote_number"].startswith(f"QT-{datetime.now(UTC).year}-")
    assert quotation["quote_number"].endswith("-0001")
    assert quotation["status"] == "draft"
    assert quotation["version"] == 1
    assert dec(quotation["subtotal"]) == Decimal("90000.00")
    assert dec(quotation["discount_value"]) == Decimal("5")
    assert dec(quotation["tax_total"]) == Decimal("4500.00")
    assert dec(quotation["grand_total"]) == Decimal("90000.00")
    assert len(quotation["items"]) == 1
    assert dec(quotation["items"][0]["line_total"]) == Decimal("94500.00")
    assert quotation["deal"]["title"] == "Dhanmondi flat deal"
    assert quotation["deal"]["contact"]["full_name"] == "Rahim Uddin"
    assert quotation["deal"]["company"]["name"] == "Uddin Traders"
    assert quotation["creator"]["full_name"] == "Sales Rep"

    # Edit draft: replace items and switch to fixed amount discount.
    update = await client.patch(
        f"{QUOTATIONS}/{quotation['id']}",
        json={
            "version": quotation["version"],
            "discount_type": "amount",
            "discount_value": "1000",
            "terms": "Updated terms",
            "items": [
                {
                    "name": "Site supervision",
                    "quantity": "1",
                    "unit": "month",
                    "unit_price": "20000",
                    "discount_pct": "0",
                    "tax_rate": "0",
                }
            ],
        },
        headers=headers,
    )
    assert update.status_code == 200, update.text
    updated = update.json()
    assert updated["version"] == 2
    assert updated["quote_number"] == quotation["quote_number"]
    assert dec(updated["subtotal"]) == Decimal("20000.00")
    assert dec(updated["grand_total"]) == Decimal("19000.00")
    assert updated["terms"] == "Updated terms"
    assert [item["name"] for item in updated["items"]] == ["Site supervision"]

    stale = await client.patch(
        f"{QUOTATIONS}/{quotation['id']}",
        json={"version": quotation["version"], "terms": "stale"},
        headers=headers,
    )
    assert stale.status_code == 409


async def test_status_lifecycle_logs_activity_and_blocks_edits(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    seeded = await seed_rep_with_deal(db_session)
    headers = await login(client, seeded["rep"])
    quotation = await create_quotation(client, headers, sample_payload(str(seeded["deal"].id)))

    sent = await client.post(
        f"{QUOTATIONS}/{quotation['id']}/status",
        json={"version": quotation["version"], "status": "sent"},
        headers=headers,
    )
    assert sent.status_code == 200, sent.text
    sent_data = sent.json()
    assert sent_data["status"] == "sent"
    assert sent_data["sent_at"] is not None
    assert sent_data["version"] == 2

    # Edit is blocked once the quotation has been sent.
    edit_blocked = await client.patch(
        f"{QUOTATIONS}/{quotation['id']}",
        json={"version": sent_data["version"], "terms": "Too late"},
        headers=headers,
    )
    assert edit_blocked.status_code == 409

    accepted = await client.post(
        f"{QUOTATIONS}/{quotation['id']}/status",
        json={"version": sent_data["version"], "status": "accepted"},
        headers=headers,
    )
    assert accepted.status_code == 200, accepted.text
    accepted_data = accepted.json()
    assert accepted_data["status"] == "accepted"
    assert accepted_data["responded_at"] is not None

    invalid = await client.post(
        f"{QUOTATIONS}/{quotation['id']}/status",
        json={"version": accepted_data["version"], "status": "rejected"},
        headers=headers,
    )
    assert invalid.status_code == 409

    activities = await client.get(f"{ACTIVITIES}?lead_id={seeded['lead'].id}", headers=headers)
    assert activities.status_code == 200, activities.text
    items = activities.json()["items"]
    assert [item["outcome"] for item in items] == ["accepted", "sent"]
    assert all(item["deal_id"] == str(seeded["deal"].id) for item in items)
    activity_meta = items[0].get("metadata") or items[0].get("extra_metadata") or {}
    assert activity_meta["quote_number"] == quotation["quote_number"]

    # A fresh quotation can be rejected directly from sent.
    second = await create_quotation(
        client, headers, sample_payload(str(seeded["deal"].id), title="Second")
    )
    assert second["quote_number"].endswith("-0002")
    second_sent = await client.post(
        f"{QUOTATIONS}/{second['id']}/status",
        json={"version": second["version"], "status": "sent"},
        headers=headers,
    )
    rejected = await client.post(
        f"{QUOTATIONS}/{second['id']}/status",
        json={"version": second_sent.json()["version"], "status": "rejected"},
        headers=headers,
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "rejected"


async def test_list_summary_filter_and_role_scoping(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    seeded = await seed_rep_with_deal(db_session)
    owner_headers = await login(client, seeded["rep"])
    first = await create_quotation(client, owner_headers, sample_payload(str(seeded["deal"].id)))
    second = await create_quotation(
        client, owner_headers, sample_payload(str(seeded["deal"].id), title="Two")
    )

    # Send + accept first quotation.
    sent = await client.post(
        f"{QUOTATIONS}/{first['id']}/status",
        json={"version": first["version"], "status": "sent"},
        headers=owner_headers,
    )
    await client.post(
        f"{QUOTATIONS}/{first['id']}/status",
        json={"version": sent.json()["version"], "status": "accepted"},
        headers=owner_headers,
    )
    await client.post(
        f"{QUOTATIONS}/{second['id']}/status",
        json={"version": second["version"], "status": "sent"},
        headers=owner_headers,
    )

    summary = await client.get(f"{QUOTATIONS}/summary", headers=owner_headers)
    assert summary.status_code == 200, summary.text
    data = summary.json()
    assert data["total"] == 2
    assert data["draft"] == 0
    assert data["sent"] == 1
    assert data["accepted"] == 1
    assert dec(data["accepted_value"]) == Decimal("90000.00")

    accepted_list = await client.get(f"{QUOTATIONS}?status=accepted", headers=owner_headers)
    assert accepted_list.status_code == 200
    assert [item["id"] for item in accepted_list.json()["items"]] == [first["id"]]

    other = make_user("other@example.com")
    db_session.add(other)
    await db_session.commit()
    other_headers = await login(client, other)

    assert (
        await client.get(f"{QUOTATIONS}/{first['id']}", headers=other_headers)
    ).status_code == 404
    assert (
        await client.patch(
            f"{QUOTATIONS}/{second['id']}",
            json={"version": second["version"], "terms": "hack"},
            headers=other_headers,
        )
    ).status_code == 404
    assert (
        await client.get(f"{QUOTATIONS}/{first['id']}/pdf", headers=other_headers)
    ).status_code == 404
    other_list = await client.get(QUOTATIONS, headers=other_headers)
    assert other_list.status_code == 200
    assert other_list.json()["items"] == []
    other_summary = await client.get(f"{QUOTATIONS}/summary", headers=other_headers)
    assert other_summary.json()["total"] == 0

    # Owner cannot create a quotation for a deal they cannot access.
    hidden = await client.post(
        QUOTATIONS, json=sample_payload(str(seeded["deal"].id)), headers=other_headers
    )
    assert hidden.status_code == 404


async def test_pdf_download_endpoint(client: AsyncClient, db_session: AsyncSession) -> None:
    seeded = await seed_rep_with_deal(db_session)
    headers = await login(client, seeded["rep"])
    quotation = await create_quotation(client, headers, sample_payload(str(seeded["deal"].id)))

    response = await client.get(f"{QUOTATIONS}/{quotation['id']}/pdf", headers=headers)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert quotation["quote_number"] in response.headers["content-disposition"]
    pdf = response.content
    assert pdf.startswith(b"%PDF-1.4")
    assert b"QUOTATION" in pdf
    assert quotation["quote_number"].encode() in pdf
    assert b"Uddin Traders" in pdf
    assert b"Interior design" in pdf
    assert b"GRAND TOTAL" in pdf
    assert b"50% advance" in pdf


async def test_validation_errors(client: AsyncClient, db_session: AsyncSession) -> None:
    seeded = await seed_rep_with_deal(db_session)
    headers = await login(client, seeded["rep"])
    deal_id = str(seeded["deal"].id)

    bad_qty = await client.post(
        QUOTATIONS,
        json=sample_payload(
            deal_id,
            items=[
                {
                    "name": "Bad",
                    "quantity": "0",
                    "unit_price": "100",
                }
            ],
        ),
        headers=headers,
    )
    assert bad_qty.status_code == 422

    bad_discount = await client.post(
        QUOTATIONS,
        json=sample_payload(
            deal_id,
            discount_type="amount",
            discount_value="1000000",
        ),
        headers=headers,
    )
    assert bad_discount.status_code == 422
    assert "Discount cannot exceed subtotal" in bad_discount.json()["detail"]

    unknown_deal = await client.post(
        QUOTATIONS,
        json=sample_payload("00000000-0000-0000-0000-000000000000"),
        headers=headers,
    )
    assert unknown_deal.status_code == 404

    assert DiscountType.PERCENT.value == "percent"
    assert QuotationStatus.DRAFT.value == "draft"
