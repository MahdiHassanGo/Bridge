"""Score the CRM assistant on questions with known answers.

Run from `backend/` with the local PostgreSQL running. The test database is emptied and filled
with invented records first.

    python -m scripts.chatbot_accuracy                                # rules, tuning questions
    python -m scripts.chatbot_accuracy --set new_set                  # questions not tuned on
    python -m scripts.chatbot_accuracy --set new_set --engine gemini  # needs GEMINI_API_KEY

A question is correct only when the lookup, the number, the records and the expected words are all
right. With `--engine gemini`, a question that Gemini could not read counts as wrong. The rules
are never scored as Gemini.
"""

import argparse
import asyncio
import json
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.core.database import Base
from app.models import User
from app.services.ai import chat_plan
from app.services.ai.chat_plan import ChatContext
from app.services.assistant_service import Answer, answer_question
from scripts.chatbot_demo_data import add_demo_crm

FIXTURES = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "chatbot"
SECONDS_PER_REQUEST = 4.2  # below 15 a minute


def problems(expected: dict[str, Any], answer: Answer) -> list[str]:
    """What is wrong with an answer. Empty means correct."""
    found = []
    steps = answer.reading.plan.steps
    if [step.lookup for step in steps] != [expected["lookup"]]:
        found.append(f"lookup {[step.lookup for step in steps]}, expected {expected['lookup']}")
    if "total" in expected and answer.totals != [expected["total"]]:
        found.append(f"total {answer.totals}, expected {expected['total']}")
    if "records" in expected:
        labels = sorted(record["label"] for record in answer.records)
        if labels != sorted(expected["records"]):
            found.append(f"records {labels}, expected {sorted(expected['records'])}")
    content = answer.text.casefold()
    found += [f"missing {t!r}" for t in expected.get("text", []) if t.casefold() not in content]
    found += [f"must not say {t!r}" for t in expected.get("absent", []) if t.casefold() in content]
    return found


async def run_case(
    db: AsyncSession, users: dict[str, User], case: dict[str, Any], now: datetime, pause: float = 0
) -> tuple[Answer, list[str]]:
    user = users[case["as"]]
    context, records = ChatContext(), []
    if case.get("before"):
        await asyncio.sleep(pause)
        first = await answer_question(db, user, case["before"], context, [], now)
        records = first.records
        context = ChatContext([case["before"]], first.reading.plan.steps[-1], len(records))
    await asyncio.sleep(pause)
    answer = await answer_question(db, user, case["question"], context, records, now)
    return answer, problems(case["expected"], answer)


async def score(name: str, engine: str, show: bool, only: str = "") -> None:
    url = get_settings().TEST_DATABASE_URL
    if make_url(url).database != "bridge_test":
        raise SystemExit("Use the local bridge_test database.")
    if engine == "gemini" and not chat_plan.gemini_enabled():
        raise SystemExit("GEMINI_API_KEY is not set.")
    if engine == "rules":
        chat_plan.gemini_enabled = lambda: False
    data = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    now = datetime.fromisoformat(data["reference"])

    db_engine = create_async_engine(url)
    async with db_engine.begin() as conn:
        await conn.execute(text("DROP SCHEMA public CASCADE"))
        await conn.execute(text("CREATE SCHEMA public"))
        for extension in ("citext", "pg_trgm"):
            await conn.execute(text(f"CREATE EXTENSION {extension}"))
        await conn.run_sync(Base.metadata.create_all)
    results: dict[str, list[bool]] = defaultdict(list)
    fallbacks = 0
    async with async_sessionmaker(db_engine, expire_on_commit=False)() as db:
        users = await add_demo_crm(db)
        for case in data["cases"]:
            if only and case["id"] not in only.split(","):
                continue
            pause = SECONDS_PER_REQUEST if engine == "gemini" else 0
            answer, wrong = await run_case(db, users, case, now, pause)
            if answer.reading.engine != engine:
                fallbacks += 1
                wrong.append(f"not read by Gemini ({answer.reading.fallback_reason})")
            for key in ("all", case["language"]):
                results[key].append(not wrong)
            if wrong:
                print(f"{case['id']} {case['question']}\n    " + "\n    ".join(wrong))
            if show:
                print(f"[{case['id']}] {case['question']}\n{answer.text}\n{answer.filters}\n")
    await db_engine.dispose()

    model = f" ({get_settings().GEMINI_MODEL})" if engine == "gemini" else ""
    print(f"\nSet: {name}, engine: {engine}{model}")
    for key, values in results.items():
        print(f"{key:10} {sum(values)}/{len(values)}  {100 * sum(values) / len(values):.1f}%")
    if engine == "gemini":
        print(f"Questions Gemini could not read: {fallbacks}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--set", choices=("tuning_set", "new_set", "new_set_2"), default="tuning_set"
    )
    parser.add_argument("--engine", choices=("rules", "gemini"), default="rules")
    parser.add_argument("--only", default="", help="question ids, comma separated")
    parser.add_argument("--show", action="store_true", help="print every answer")
    options = parser.parse_args()
    asyncio.run(score(options.set, options.engine, options.show, options.only))


if __name__ == "__main__":
    main()
