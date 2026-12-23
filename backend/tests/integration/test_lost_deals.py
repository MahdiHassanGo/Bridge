import csv
import io

from app.models import LostReason, Pipeline, PipelineStage
from tests.integration.test_leads import create_lead, login, seed_org


async def test_loss_lifecycle(client, db_session):
    users = await seed_org(db_session)
    rep = await login(client, users["rep_a"])
    manager = await login(client, users["head_a"])
    outsider = await login(client, users["rep_b"])
    admin = await login(client, users["admin"])
    pipeline = Pipeline(name="Sales", is_default=True)
    reason = LostReason(code="pricing", label="Pricing")
    db_session.add_all([pipeline, reason])
    await db_session.flush()
    for position, name, kind in [(0, "New", "open"), (6, "Lost", "lost")]:
        db_session.add(
            PipelineStage(pipeline_id=pipeline.id, name=name, position=position, stage_type=kind)
        )
    await db_session.commit()
    reason_id = reason.id
    lead = await create_lead(client, rep)
    payload = {
        "lead_id": lead["id"],
        "lead_version": lead["version"],
        "title": "Flat",
        "amount": "500.25",
    }
    path = "/api/v1/deals"
    report = "/api/v1/lost-deals"
    assert (await client.post(path, json=payload, headers=outsider)).status_code == 404
    response = await client.post(path, json=payload, headers=rep)
    assert response.status_code == 201, response.text
    deal = response.json()
    assert len(deal["history"]) == 1
    assert (await client.post(path, json=payload, headers=rep)).status_code == 409
    key = path + "/" + deal["id"]
    mark = key + "/mark-lost"
    loss = {"version": deal["version"], "lost_reason_id": reason_id, "lost_note": "=text,\nবাংলা"}
    assert (await client.post(mark, json={"version": 1}, headers=rep)).status_code == 422
    assert (await client.post(mark, json=loss, headers=outsider)).status_code == 404
    result = await client.post(mark, json=loss, headers=rep)
    assert result.status_code == 200, result.text
    lost = result.json()
    assert lost["previous_stage"] == "New" and lost["status"] == "lost"
    assert (await client.post(mark, json=loss, headers=rep)).status_code == 409
    assert (await client.get(key, headers=outsider)).status_code == 404
    for headers, count in [(rep, 1), (manager, 1), (admin, 1), (outsider, 0)]:
        result = await client.get(report + "/dashboard?reason=pricing", headers=headers)
        assert result.json()["summary"]["count"] == count
        export = await client.get(report + "/export", headers=headers)
        rows = list(csv.reader(io.StringIO(export.text)))
        assert len(rows) == count + 1
        if count:
            assert rows[1][-1] == "'=text,\nবাংলা"
    reason_path = report + "/reasons/" + str(reason_id)
    assert (
        await client.patch(reason_path, json={"is_active": False}, headers=rep)
    ).status_code == 403
    assert (
        await client.patch(reason_path, json={"is_active": False}, headers=admin)
    ).status_code == 200
    edited = (
        await client.patch(
            key + "/loss", json={"version": lost["version"], "lost_note": None}, headers=manager
        )
    ).json()
    assert edited["closed_at"] == lost["closed_at"]
    assert edited["lost_note"] is None and len(edited["history"]) == 2
    assert (await client.patch(key + "/loss", json=loss, headers=rep)).status_code == 409
