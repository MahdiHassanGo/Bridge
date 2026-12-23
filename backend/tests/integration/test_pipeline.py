from datetime import timedelta

from app.models import Deal, LostReason, Pipeline, PipelineStage
from app.models.mixins import utcnow
from tests.integration.test_leads import create_lead, login, seed_org


async def _seed_pipeline(db_session):
    pipeline = Pipeline(name="Bangladesh Sales", is_default=True)
    reason = LostReason(code="pricing", label="Pricing Too High")
    db_session.add_all([pipeline, reason])
    await db_session.flush()
    stages = {}
    specs = [
        (0, "New Lead", "open", 5, 7, "#64748B"),
        (1, "Contacted", "open", 15, 10, "#2563EB"),
        (2, "Qualified", "open", 35, 14, "#0D9488"),
        (3, "Proposal Sent", "open", 55, 10, "#7C3AED"),
        (4, "Negotiation", "open", 75, 7, "#D97706"),
        (5, "Won", "won", 100, None, "#15803D"),
        (6, "Lost", "lost", 0, None, "#BE123C"),
    ]
    for position, name, stage_type, probability, rotting_days, color in specs:
        stage = PipelineStage(
            pipeline_id=pipeline.id,
            name=name,
            position=position,
            stage_type=stage_type,
            win_probability=probability,
            rotting_days=rotting_days,
            color=color,
        )
        db_session.add(stage)
        stages[name] = stage
    await db_session.commit()
    return pipeline, stages, reason


async def test_pipeline_board_scoping_pagination_and_sql_aggregates(client, db_session):
    users = await seed_org(db_session)
    _, stages, _ = await _seed_pipeline(db_session)
    rep = await login(client, users["rep_a"])
    manager = await login(client, users["head_a"])
    outsider = await login(client, users["rep_b"])
    admin = await login(client, users["admin"])

    lead_a = await create_lead(client, rep, title="Alpha Towers Deal", budget_max="1000.00")
    lead_b = await create_lead(client, rep, title="Gamma Suites Deal", budget_max="3000.00")

    # Leads automatically appear as deals in New Lead
    board_init = await client.get("/api/v1/pipeline/board", headers=rep)
    assert board_init.status_code == 200
    assert board_init.json()["summary"]["total_open_deals"] == 2
    new_col_init = next(
        c for c in board_init.json()["stages"] if c["id"] == str(stages["New Lead"].id)
    )
    deal_a_id = next(d["id"] for d in new_col_init["deals"] if d["lead_id"] == lead_a["id"])
    assert any(d["lead_id"] == lead_b["id"] for d in new_col_init["deals"])

    # Force deal_a to be rotting
    deal_row = await db_session.get(Deal, deal_a_id)
    assert deal_row is not None
    deal_row.stage_entered_at = utcnow() - timedelta(days=10)
    await db_session.commit()

    # per_stage_limit=1 returns 1 card, while SQL aggregates keep exact count=2 and total=4000.00
    for headers, expected_cnt in [(rep, 2), (manager, 2), (admin, 2), (outsider, 0)]:
        resp = await client.get("/api/v1/pipeline/board?per_stage_limit=1", headers=headers)
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["summary"]["total_open_deals"] == expected_cnt
        if expected_cnt == 2:
            assert body["summary"]["rotting_count"] == 1
            assert body["summary"]["total_open_value_by_currency"] == {"BDT": "4000.00"}
            assert body["summary"]["weighted_pipeline_value_by_currency"] == {"BDT": "200.00"}
            new_col = next(c for c in body["stages"] if c["id"] == str(stages["New Lead"].id))
            assert new_col["deal_count"] == 2
            assert len(new_col["deals"]) == 1
            assert new_col["has_more"] is True
            assert new_col["next_offset"] == 1

    # Load second page of New Lead stage
    page2 = await client.get(
        f"/api/v1/pipeline/stages/{stages['New Lead'].id}/deals?offset=1&limit=1",
        headers=rep,
    )
    assert page2.status_code == 200
    assert page2.json()["total"] == 2
    assert len(page2.json()["items"]) == 1
    assert page2.json()["has_more"] is False

    # Server-side rotting_only filter
    rotting_board = await client.get("/api/v1/pipeline/board?rotting_only=true", headers=rep)
    assert rotting_board.json()["summary"]["total_open_deals"] == 1

    # List endpoint with sort=amount_desc
    listed = await client.get("/api/v1/pipeline/deals?status=open&sort=amount_desc", headers=rep)
    assert listed.status_code == 200
    assert [item["title"] for item in listed.json()["items"]] == [
        "Gamma Suites Deal",
        "Alpha Towers Deal",
    ]


async def test_parallel_lead_pipeline_sync_and_lifecycle(client, db_session):
    users = await seed_org(db_session)
    _, stages, reason = await _seed_pipeline(db_session)
    rep = await login(client, users["rep_a"])
    manager = await login(client, users["head_a"])
    outsider = await login(client, users["rep_b"])

    # 1. Creating a lead auto-creates its deal in New Lead
    lead = await create_lead(client, rep, title="Beta CRM Suite", budget_max="5000.00")
    listed = (await client.get("/api/v1/pipeline/deals?status=open", headers=rep)).json()
    assert listed["total"] == 1
    deal = listed["items"][0]
    assert deal["lead_id"] == lead["id"]
    assert deal["stage"] == "New Lead"
    deal_id = deal["id"]
    move_url = f"/api/v1/pipeline/deals/{deal_id}/move"
    patch_url = f"/api/v1/pipeline/deals/{deal_id}"

    # 2. Updating lead status new -> contacted -> qualified moves deal in parallel
    lead_c = (
        await client.patch(
            f"/api/v1/leads/{lead['id']}",
            json={"version": lead["version"], "status": "contacted"},
            headers=rep,
        )
    ).json()
    deal_c = (
        await client.get("/api/v1/pipeline/deals?status=open", headers=rep)
    ).json()["items"][0]
    assert deal_c["stage"] == "Contacted"

    # 3. Outsider cannot move
    assert (
        await client.patch(
            move_url,
            json={"version": deal_c["version"], "stage_id": str(stages["Qualified"].id)},
            headers=outsider,
        )
    ).status_code == 404

    # 4. Moving deal to Qualified keeps lead at qualified (not converted yet)
    moved_q = await client.patch(
        move_url,
        json={"version": deal_c["version"], "stage_id": str(stages["Qualified"].id)},
        headers=rep,
    )
    assert moved_q.status_code == 200, moved_q.text
    lead_q = (await client.get(f"/api/v1/leads/{lead['id']}", headers=rep)).json()
    assert lead_q["status"] == "qualified"
    assert lead_q["converted_at"] is None

    # 5. Moving deal past Qualified (Proposal Sent) marks lead as converted
    moved_p = await client.patch(
        move_url,
        json={"version": moved_q.json()["version"], "stage_id": str(stages["Proposal Sent"].id)},
        headers=rep,
    )
    assert moved_p.status_code == 200, moved_p.text
    lead_conv = (await client.get(f"/api/v1/leads/{lead['id']}", headers=rep)).json()
    assert lead_conv["status"] == "converted"
    assert lead_conv["converted_at"] is not None

    # 6. Moving to Lost requires active reason and leaves lead status as converted
    assert (
        await client.patch(
            move_url,
            json={"version": moved_p.json()["version"], "stage_id": str(stages["Lost"].id)},
            headers=rep,
        )
    ).status_code == 422

    lost_resp = await client.patch(
        move_url,
        json={
            "version": moved_p.json()["version"],
            "stage_id": str(stages["Lost"].id),
            "lost_reason_id": reason.id,
        },
        headers=rep,
    )
    assert lost_resp.status_code == 200
    assert (await client.get(f"/api/v1/leads/{lead['id']}", headers=rep)).json()[
        "status"
    ] == "converted"

    # 7. Marking lead unqualified removes its active deal from the pipeline
    unqual_lead = await create_lead(client, rep, title="Drop Me Lead")
    assert (
        await client.get("/api/v1/pipeline/deals?status=open", headers=rep)
    ).json()["total"] == 1
    lead_unq = (
        await client.patch(
            f"/api/v1/leads/{unqual_lead['id']}",
            json={"version": unqual_lead["version"], "status": "unqualified"},
            headers=rep,
        )
    ).json()
    assert (
        await client.get("/api/v1/pipeline/deals?status=open", headers=rep)
    ).json()["total"] == 0

    # Reopening lead from unqualified re-adds it to the pipeline
    await client.patch(
        f"/api/v1/leads/{unqual_lead['id']}",
        json={"version": lead_unq["version"], "status": "new"},
        headers=rep,
    )
    assert (
        await client.get("/api/v1/pipeline/deals?status=open", headers=rep)
    ).json()["total"] == 1

    # Soft delete removes deal
    deleted = await client.delete(patch_url, headers=manager)
    assert deleted.status_code == 204
    assert lead_c["id"] == lead["id"]
