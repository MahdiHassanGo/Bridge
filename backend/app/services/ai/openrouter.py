"""OpenRouter fallback client for Chat-to-Lead extraction and CRM Assistant planning.

Called only when Gemini is unavailable, hits quota, or returns an invalid answer.
Reuses the exact same JSON schemas, grounding checks, and rule cross-checks as Gemini.
"""

import json
import logging
import re
from datetime import date
from typing import Any

import httpx
from pydantic import SecretStr

from app.services.ai.chat_plan import MAX_RECORDS, ChatContext, Plan
from app.services.ai.gemini_extractor import (
    INSTRUCTIONS as EXTRACT_INSTRUCTIONS,
)
from app.services.ai.gemini_extractor import NOT_STATED, _check_against_chat
from app.services.ai.gemini_extractor import SCHEMA as EXTRACT_SCHEMA
from app.services.ai.gemini_extractor import _plain as _plain_chat
from app.services.ai.gemini_planner import (
    INSTRUCTIONS as PLAN_INSTRUCTIONS,
)
from app.services.ai.gemini_planner import (
    SCHEMA as PLAN_SCHEMA,
)
from app.services.ai.gemini_planner import (
    _check_against_question,
)
from app.services.ai.lead_extraction import ExtractorUnavailable, LeadExtraction
from app.services.ai.rule_extractor import RuleBasedLeadExtractor, clean_chat, said_on
from app.services.capture_fields import normalize_extraction

logger = logging.getLogger(__name__)

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
TIMEOUT = httpx.Timeout(15, connect=5)
_FENCE_RE = re.compile(r"^\s*```(?:json)?\s*|\s*```\s*$", re.IGNORECASE)


def _strip_fences(raw: str) -> str:
    return _FENCE_RE.sub("", raw.strip())


async def _ask_openrouter(
    *,
    api_key: SecretStr,
    model: str,
    instructions: str,
    schema: dict[str, Any],
    data: dict[str, Any],
    transport: httpx.AsyncBaseTransport | None = None,
) -> Any:
    system_prompt = (
        f"{instructions}\n\n"
        "Respond with ONLY a valid JSON object matching this JSON Schema:\n"
        f"{json.dumps(schema, ensure_ascii=False)}"
    )
    body = {
        "model": model.strip(),
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": json.dumps(data, ensure_ascii=False)},
        ],
        "response_format": {"type": "json_object"},
        "max_tokens": 2048,
    }
    headers = {
        "Authorization": f"Bearer {api_key.get_secret_value().strip()}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, transport=transport) as client:
            response = await client.post(OPENROUTER_URL, json=body, headers=headers)
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("OpenRouter request failed: %s", type(exc).__name__)
        raise ExtractorUnavailable from None
    if response.status_code != 200:
        logger.warning("OpenRouter answered with status %s", response.status_code)
        raise ExtractorUnavailable("quota" if response.status_code == 429 else "unavailable")

    payload = response.json()
    content = payload["choices"][0]["message"]["content"]
    if not isinstance(content, str) or not content.strip():
        raise ValueError("Empty OpenRouter response.")
    return json.loads(_strip_fences(content))


class OpenRouterLeadExtractor:
    def __init__(
        self, api_key: SecretStr, model: str, transport: httpx.AsyncBaseTransport | None = None
    ) -> None:
        self._api_key = api_key
        self._model = model
        self._transport = transport

    async def extract(
        self, text: str, *, today: date, own_name: str | None = None
    ) -> LeadExtraction:
        chat = clean_chat(text)
        data: dict[str, Any] = {"chat": chat}
        if own_name and _plain_chat(own_name) in _plain_chat(chat):
            data["our_name"] = own_name
        raw = await _ask_openrouter(
            api_key=self._api_key,
            model=self._model,
            instructions=EXTRACT_INSTRUCTIONS,
            schema=EXTRACT_SCHEMA,
            data=data,
            transport=self._transport,
        )
        for name in ("urgency", "language"):
            if isinstance(raw.get(name), dict) and raw[name].get("value") == NOT_STATED:
                raw[name] = {}

        found = LeadExtraction.model_validate(raw)
        for field in (found.name, found.phone, found.email, found.budget, found.follow_up):
            _check_against_chat(field, chat)
        _check_against_chat(found.requirement, chat, may_rephrase=True)
        words = found.follow_up.text
        found.follow_up.said_on = said_on(words, chat, today) if words else None

        rules = await RuleBasedLeadExtractor().extract(text, today=today, own_name=own_name)
        ours, theirs = (normalize_extraction(item, today).fields for item in (found, rules))
        for field, names in (
            (found.phone, ("phone",)),
            (found.email, ("email",)),
            (found.budget, ("budget_min", "budget_max")),
            (found.follow_up, ("follow_up_date",)),
        ):
            other = [getattr(theirs, name) for name in names]
            if any(other) and other != [getattr(ours, name) for name in names]:
                field.confidence = min(field.confidence, 0.6)
        return found


class OpenRouterPlanner:
    def __init__(
        self, api_key: SecretStr, model: str, transport: httpx.AsyncBaseTransport | None = None
    ) -> None:
        self._api_key = api_key
        self._model = model
        self._transport = transport

    async def plan(self, question: str, context: ChatContext) -> Plan:
        data: dict[str, Any] = {"question": question}
        if context.questions:
            data["earlier_questions"] = context.questions
            data["previous_records"] = min(context.record_count, MAX_RECORDS)
        if context.last_step:
            data["previous_lookup"] = context.last_step.model_dump(exclude_defaults=True)
        raw = await _ask_openrouter(
            api_key=self._api_key,
            model=self._model,
            instructions=PLAN_INSTRUCTIONS,
            schema=PLAN_SCHEMA,
            data=data,
            transport=self._transport,
        )
        return _check_against_question(Plan.model_validate(raw), question, context)
