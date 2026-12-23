"""Score the Chat-to-Lead extractor against the invented sample conversations.

Run from `backend/`:

    python -m scripts.chat_to_lead_accuracy                  # the 30 tuning conversations
    python -m scripts.chat_to_lead_accuracy --set holdout_set_2  # 15 the rules were not tuned on

    python -m scripts.chat_to_lead_accuracy --engine gemini  # needs GEMINI_API_KEY, ~2 minutes

Gemini gets these invented chats only, at most 15 requests a minute. A chat that Gemini cannot
read stops the run, so the built-in rules are never scored as Gemini.

A field is correct when it equals the expected value, or when both are empty. The requirement is
correct when it contains every expected keyword. "Filled" counts only fields the chat really has,
so empty fields cannot lift that score.
"""

import argparse
import asyncio
import json
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any

from app.services.ai.lead_extraction import (
    Engine,
    ExtractorUnavailable,
    LeadExtractor,
    gemini_enabled,
    get_gemini_extractor,
    get_lead_extractor,
    run_extraction,
)
from app.services.capture_fields import normalize_extraction
from app.services.normalizers.text import nfc

FIXTURES = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "chat_to_lead"
FIELDS = ("name", "phone", "email", "requirement", "budget", "urgency", "follow_up", "language")


SECONDS_PER_REQUEST = 4.2  # below 15 a minute


class Paced:
    """Waits before every request, including the retry after an invalid answer."""

    def __init__(self, extractor: LeadExtractor) -> None:
        self.extractor = extractor

    async def extract(self, text: str, **kwargs: Any) -> Any:
        await asyncio.sleep(SECONDS_PER_REQUEST)
        return await self.extractor.extract(text, **kwargs)


async def check_case(
    case: dict[str, Any], reference: datetime, extractor: LeadExtractor
) -> dict[str, tuple[bool, bool, Any]]:
    """Field -> (is correct, the chat has a value, what was found)."""
    today = reference.date()
    extraction = await run_extraction(extractor, case["text"], today=today)
    if extraction is None:
        raise SystemExit(f"{case['id']}: no valid answer. Nothing was scored.")
    found = normalize_extraction(extraction, today).fields
    expected = case["expected"]
    number = lambda value: None if value is None else int(value)  # noqa: E731
    actual: dict[str, Any] = {
        "name": found.name,
        "phone": found.phone,
        "email": found.email,
        "requirement": found.requirement,
        "budget": [number(found.budget_min), number(found.budget_max)],
        "urgency": found.urgency,
        "follow_up": [
            found.follow_up_date and found.follow_up_date.isoformat(),
            found.follow_up_time and found.follow_up_time.strftime("%H:%M"),
        ],
        "language": found.language,
    }
    wanted = {**expected, "language": case["language"]}
    result: dict[str, tuple[bool, bool, Any]] = {}
    for name in FIELDS:
        want, got = wanted[name], actual[name]
        has_value = want is not None and want != [None, None]
        if name == "requirement" and has_value:
            text = (got or "").casefold()
            correct = all(nfc(keyword).casefold() in text for keyword in want)
        else:
            correct = (nfc(want) if isinstance(want, str) else want) == got
        result[name] = (correct, has_value, got)
    return result


async def score(
    path: Path, engine: Engine = "rules"
) -> tuple[dict[str, list[tuple[bool, bool]]], list[str]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    reference = datetime.fromisoformat(data["reference"])
    extractor = Paced(get_gemini_extractor()) if engine == "gemini" else get_lead_extractor()
    groups: dict[str, list[tuple[bool, bool]]] = defaultdict(list)
    misses: list[str] = []
    for case in data["cases"]:
        for name, (correct, has_value, got) in (
            await check_case(case, reference, extractor)
        ).items():
            for key in ("all", f"language {case['language']}", f"field {name}"):
                groups[key].append((correct, has_value))
            if not correct:
                want = case["language"] if name == "language" else case["expected"][name]
                misses.append(f"{case['id']} {name}: expected {want!r}, found {got!r}")
    return groups, misses


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--set", choices=("accuracy_set", "holdout_set", "holdout_set_2"), default="accuracy_set"
    )
    parser.add_argument("--engine", choices=("rules", "gemini"), default="rules")
    options = parser.parse_args()
    if options.engine == "gemini" and not gemini_enabled():
        raise SystemExit("GEMINI_API_KEY is not set, so Gemini cannot be scored.")
    path = FIXTURES / f"{options.set}.json"
    try:
        groups, misses = asyncio.run(score(path, options.engine))
    except ExtractorUnavailable as exc:
        raise SystemExit(f"Gemini stopped answering ({exc.reason}). Nothing was scored.") from None
    print(f"{path.name}, engine: {options.engine}\n{'group':<22}{'correct':>16}{'filled only':>18}")
    for key, results in groups.items():
        filled = [correct for correct, has_value in results if has_value]
        right = sum(correct for correct, _ in results)
        print(
            f"{key:<22}{right:>5}/{len(results):<4}{right / len(results):>6.1%}"
            f"{sum(filled):>6}/{len(filled):<4}{sum(filled) / len(filled):>7.1%}"
        )
    print(f"\nMisses ({len(misses)}):")
    print("\n".join(misses) or "none")


if __name__ == "__main__":
    main()
