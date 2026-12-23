"""Load the original Bridge snapshot and loss fixture into an isolated local demo DB."""

import argparse
import ast
import asyncio
import csv
import io
import os
import zipfile
from pathlib import Path

from sqlalchemy import insert, select, update

from app.core.database import Base, engine
from app.core.security import hash_password
from app.models import LeadSource, LostReason, Pipeline, PipelineStage, Team

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "tests/fixtures/lost-deal-analysis"
ORDER = [
    "teams",
    "users",
    "companies",
    "contacts",
    "contact_identifiers",
    "leads",
    "deals",
    "deal_stage_history",
]


def parse(table, rows):
    result = []
    columns = Base.metadata.tables[table].c
    header = rows.fieldnames or []
    if len(header) != len(set(header)) or "id" not in header or set(header) - set(columns.keys()):
        raise ValueError(f"Invalid {table} header")
    if table in {"deals", "deal_stage_history", "pipelines", "pipeline_stages", "lost_reasons"}:
        if set(header) != set(columns.keys()):
            raise ValueError(f"Incomplete {table} header")
    for row in rows:
        if None in row or None in row.values():
            raise ValueError(f"Malformed {table} row at line {rows.line_num}")
        item = {}
        for key, value in row.items():
            typ = columns[key].type.python_type
            if not value:
                if not columns[key].nullable:
                    raise ValueError(f"Missing {table}.{key} at line {rows.line_num}")
                item[key] = None
            elif key == "tags":
                item[key] = ast.literal_eval(value)
            elif typ is bool:
                item[key] = {"true": True, "false": False}[value.lower()]
            elif hasattr(typ, "fromisoformat"):
                item[key] = typ.fromisoformat(value)
            else:
                item[key] = typ(value)
        result.append(item)
    if len({r["id"] for r in result}) != len(result):
        raise ValueError(f"Duplicate {table} IDs")
    return result


def load(path):
    data = {}
    with zipfile.ZipFile(path) as archive:
        for name in [*ORDER[:6], "lead_sources"]:
            with archive.open("bridge_dummy_data_csv/" + name + ".csv") as file:
                data[name] = parse(
                    name, csv.DictReader(io.TextIOWrapper(file, encoding="utf-8-sig"))
                )
    for file in DATA.glob("*.csv"):
        with file.open(encoding="utf8", newline="") as stream:
            data[file.stem] = parse(file.stem, csv.DictReader(stream, strict=True))
    for table, rows in data.items():
        for fk in Base.metadata.tables[table].foreign_keys:
            ids = {r["id"] for r in data[fk.column.table.name]}
            for row in rows:
                value = row.get(fk.parent.name)
                if value is not None and value not in ids:
                    raise ValueError(f"Missing parent for {table}.{fk.parent.name}")
    stages = {s["id"]: s for s in data["pipeline_stages"]}
    for deal in data["deals"]:
        events = sorted(
            [e for e in data["deal_stage_history"] if e["deal_id"] == deal["id"]],
            key=lambda e: e["changed_at"],
        )
        previous = None
        last = None
        for event in events:
            duration = None if last is None else int((event["changed_at"] - last).total_seconds())
            if duration != event["seconds_in_prev_stage"] or (last and event["changed_at"] < last):
                raise ValueError("Invalid stage duration")
            last = event["changed_at"]
            if (
                event["from_stage_id"] != previous
                or stages[event["to_stage_id"]]["pipeline_id"] != deal["pipeline_id"]
            ):
                raise ValueError("Broken stage history")
            previous = event["to_stage_id"]
        if (
            previous != deal["stage_id"]
            or stages[previous]["stage_type"] != deal["status"]
            or events[-1]["changed_at"] != deal["stage_entered_at"]
        ):
            raise ValueError("Stage mismatch")
        if (
            (deal["amount"] is not None and deal["amount"] < 0)
            or (deal["status"] == "open") != (deal["closed_at"] is None)
            or (deal["status"] == "lost") != (deal["lost_reason_id"] is not None)
        ):
            raise ValueError("Invalid amount or outcome")
    return data


async def seed(data, apply):
    if engine.url.host not in {"localhost", "127.0.0.1", "::1"} or engine.url.database not in {
        "bridge_demo",
        "bridge_test",
    }:
        raise ValueError("Use a local bridge_demo or bridge_test database")
    async with engine.begin() as conn:
        pipeline = (
            await conn.execute(
                select(Pipeline.id).where(Pipeline.is_default, Pipeline.deleted_at.is_(None))
            )
        ).scalar_one()
        stages = {
            position: (stage_id, kind)
            for position, stage_id, kind in (
                await conn.execute(
                    select(
                        PipelineStage.position, PipelineStage.id, PipelineStage.stage_type
                    ).where(PipelineStage.pipeline_id == pipeline)
                )
            ).all()
        }
        mapping = {}
        for stage in data["pipeline_stages"]:
            stage_id, kind = stages[stage["position"]]
            if stage["stage_type"] != kind:
                raise ValueError(f"Pipeline mismatch at {stage['name']}")
            mapping[stage["id"]] = stage_id
        for table, model, child, key in [
            ("lost_reasons", LostReason, "deals", "lost_reason_id"),
            ("lead_sources", LeadSource, "leads", "source_id"),
        ]:
            current = dict((await conn.execute(select(model.code, model.id))).all())
            ids = {r["id"]: current[r["code"]] for r in data[table]}
            for row in data[child]:
                if row[key] is not None:
                    row[key] = ids[row[key]]
        for row in data["deals"]:
            row.update(pipeline_id=pipeline, stage_id=mapping[row["stage_id"]])
        for row in data["deal_stage_history"]:
            row["from_stage_id"] = mapping.get(row["from_stage_id"])
            row["to_stage_id"] = mapping[row["to_stage_id"]]
        password = hash_password(os.environ["SEED_PASSWORD"])
        heads = {row["id"]: row.pop("lead_id") for row in data["teams"]}
        for row in data["users"]:
            row["hashed_password"] = password
        new_teams = set()
        for name in ORDER:
            table = Base.metadata.tables[name]
            existing = set((await conn.scalars(select(table.c.id))).all())
            pending = [row for row in data[name] if row["id"] not in existing]
            if name == "teams":
                new_teams = {r["id"] for r in pending}
            if pending:
                await conn.execute(insert(table), pending)
            print(name, len(pending), "new")
            if name == "users":
                for key in new_teams:
                    await conn.execute(
                        update(Team).where(Team.id == key).values(lead_id=heads[key])
                    )
        if not apply:
            await conn.rollback()
    await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--parents", type=Path, default=ROOT.parent / "bridge_dummy_data_csv.zip")
    mode = parser.add_mutually_exclusive_group(required=True)
    for flag in ("apply", "dry-run", "validate-only"):
        mode.add_argument("--" + flag, action="store_true")
    args = parser.parse_args()
    data = load(args.parents)
    print("Validated", len(data["deals"]), "deals and", len(data["deal_stage_history"]), "events")
    if not args.validate_only:
        asyncio.run(seed(data, args.apply))
