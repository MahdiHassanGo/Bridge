import json
from datetime import date

import httpx
from pydantic import SecretStr

from app.services.ai import chat_plan, lead_extraction
from app.services.ai.chat_plan import ChatContext
from app.services.ai.lead_extraction import ExtractorUnavailable
from app.services.ai.openrouter import OpenRouterLeadExtractor, OpenRouterPlanner


async def test_openrouter_extractor_handles_fenced_json_and_grounding() -> None:
    payload = {
        "name": {"text": "Rahim", "confidence": 0.9},
        "phone": {"text": "01712345678", "confidence": 0.95},
        "email": {"text": "hallucinated@example.com", "confidence": 0.9},
        "requirement": {"text": "3 bed flat", "confidence": 0.85},
        "budget": {"text": "80 lakh", "confidence": 0.9},
        "follow_up": {"text": None, "confidence": 0},
        "urgency": {"value": "not_stated", "confidence": 0},
        "language": {"value": "banglish", "confidence": 0.9},
    }

    def handler(_request: httpx.Request) -> httpx.Response:
        content = f"```json\n{json.dumps(payload)}\n```"
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    extractor = OpenRouterLeadExtractor(
        SecretStr("test-key"), "openrouter/free", transport=httpx.MockTransport(handler)
    )
    result = await extractor.extract(
        "Amar nam Rahim, 3 bed flat chai, budget 80 lakh, 01712345678",
        today=date(2026, 12, 21),
    )
    assert result.phone.text == "01712345678"
    assert result.email.text is None  # dropped because not in chat
    assert result.urgency.value is None  # not_stated cleared


async def test_openrouter_planner_parses_plan() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        plan = {"language": "en", "steps": [{"lookup": "find_leads"}], "not_covered": None}
        return httpx.Response(
            200, json={"choices": [{"message": {"content": json.dumps(plan)}}]}
        )

    planner = OpenRouterPlanner(
        SecretStr("test-key"), "openrouter/free", transport=httpx.MockTransport(handler)
    )
    result = await planner.plan("show all leads", ChatContext())
    assert result.steps[0].lookup == "find_leads"


async def test_read_chat_falls_back_gemini_to_openrouter(monkeypatch) -> None:
    class FailingGemini:
        async def extract(self, _text: str, *, today: date, own_name: str | None = None):
            raise ExtractorUnavailable("quota")

    class WorkingOpenRouter:
        async def extract(self, _text: str, *, today: date, own_name: str | None = None):
            return {"phone": {"text": "01712345678", "confidence": 0.9}}

    monkeypatch.setattr(lead_extraction, "gemini_enabled", lambda: True)
    monkeypatch.setattr(lead_extraction, "openrouter_enabled", lambda: True)
    monkeypatch.setattr(lead_extraction, "get_gemini_extractor", lambda: FailingGemini())
    monkeypatch.setattr(lead_extraction, "get_openrouter_extractor", lambda: WorkingOpenRouter())

    reading = await lead_extraction.read_chat("01712345678", today=date(2026, 12, 21))
    assert reading.engine == "gemini"
    assert reading.extraction is not None
    assert reading.extraction.phone.text == "01712345678"


async def test_read_question_falls_back_gemini_to_openrouter_to_rules(monkeypatch) -> None:
    class FailingPlanner:
        async def plan(self, _question: str, _context: ChatContext):
            raise ExtractorUnavailable("unavailable")

    monkeypatch.setattr(chat_plan, "gemini_enabled", lambda: True)
    monkeypatch.setattr(chat_plan, "openrouter_enabled", lambda: True)
    monkeypatch.setattr(chat_plan, "get_gemini_planner", lambda: FailingPlanner())
    monkeypatch.setattr(chat_plan, "get_openrouter_planner", lambda: FailingPlanner())

    reading = await chat_plan.read_question("show my leads", ChatContext())
    assert reading.engine == "rules"
    assert reading.fallback_reason == "unavailable"
