"""Contract between Chat-to-Lead and whatever reads the conversation.

An extractor only finds the words that hold each field. Phones, amounts and dates are turned into
values by `app/services/normalizers`, never by the extractor. The built-in engine is the local
rule-based one. Gemini reads the chat instead when GEMINI_API_KEY is set, and the rules take over
whenever Gemini cannot answer.
"""

import logging
from dataclasses import dataclass
from datetime import date
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.config import get_settings

logger = logging.getLogger(__name__)

Language = Literal["bn", "en", "banglish", "mixed"]
Urgency = Literal["high", "normal", "low"]
Engine = Literal["rules", "gemini"]
FallbackReason = Literal["quota", "unavailable", "invalid_answer"]


class TextField(BaseModel):
    """Words copied from the conversation, and how sure the extractor is (0 to 1)."""

    model_config = ConfigDict(extra="forbid")

    text: str | None = Field(default=None, max_length=1000)
    confidence: float = Field(default=0, ge=0, le=1)


class FollowUpField(TextField):
    # Day the message was sent, when the chat shows it. Relative days are counted from it.
    said_on: date | None = None


class UrgencyField(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: Urgency | None = None
    confidence: float = Field(default=0, ge=0, le=1)


class LanguageField(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: Language | None = None
    confidence: float = Field(default=0, ge=0, le=1)


class LeadExtraction(BaseModel):
    """What an extractor must return. Anything else is rejected."""

    model_config = ConfigDict(extra="forbid")

    name: TextField = Field(default_factory=TextField)
    phone: TextField = Field(default_factory=TextField)
    email: TextField = Field(default_factory=TextField)
    requirement: TextField = Field(default_factory=TextField)
    budget: TextField = Field(default_factory=TextField)
    follow_up: FollowUpField = Field(default_factory=FollowUpField)
    urgency: UrgencyField = Field(default_factory=UrgencyField)
    language: LanguageField = Field(default_factory=LanguageField)


class LeadExtractor(Protocol):
    async def extract(
        self, text: str, *, today: date, own_name: str | None = None
    ) -> LeadExtraction | dict[str, Any]: ...


class ExtractorUnavailable(Exception):
    """The engine cannot answer now, so asking again at once is pointless."""

    def __init__(self, reason: FallbackReason = "unavailable") -> None:
        super().__init__(reason)
        self.reason: FallbackReason = reason


@dataclass(frozen=True)
class ChatReading:
    extraction: LeadExtraction | None  # None means manual entry
    engine: Engine
    # Why Gemini was switched on but did not produce this result.
    fallback_reason: FallbackReason | None = None


def gemini_enabled() -> bool:
    return bool(get_settings().GEMINI_API_KEY.get_secret_value().strip())


def openrouter_enabled() -> bool:
    return bool(get_settings().OPENROUTER_API_KEY.get_secret_value().strip())


def get_gemini_extractor() -> LeadExtractor:
    from app.services.ai.gemini_extractor import GeminiLeadExtractor

    settings = get_settings()
    return GeminiLeadExtractor(settings.GEMINI_API_KEY, settings.GEMINI_MODEL)


def get_openrouter_extractor() -> LeadExtractor:
    from app.services.ai.openrouter import OpenRouterLeadExtractor

    settings = get_settings()
    return OpenRouterLeadExtractor(settings.OPENROUTER_API_KEY, settings.OPENROUTER_MODEL)


def get_lead_extractor() -> LeadExtractor:
    """The built-in engine."""
    from app.services.ai.rule_extractor import RuleBasedLeadExtractor

    return RuleBasedLeadExtractor()


async def run_extraction(
    extractor: LeadExtractor, text: str, *, today: date, own_name: str | None = None
) -> LeadExtraction | None:
    """Validate the answer. A bad answer is retried once, then None means manual entry."""
    for attempt in (1, 2):
        try:
            answer = await extractor.extract(text, today=today, own_name=own_name)
            return LeadExtraction.model_validate(answer)
        except ValidationError as exc:
            # Only our own field names are logged. The message itself can hold customer details.
            fields = sorted(
                {str(error["loc"][0]) for error in exc.errors() if error["loc"]}
                & set(LeadExtraction.model_fields)
            )
            logger.warning("Extraction attempt %s returned invalid fields: %s", attempt, fields)
        except ExtractorUnavailable:
            raise
        except Exception as exc:  # noqa: BLE001 - the manual form must always stay usable
            logger.warning("Extraction attempt %s failed: %s", attempt, type(exc).__name__)
    return None


async def read_chat(text: str, *, today: date, own_name: str | None = None) -> ChatReading:
    """Read a chat with Gemini, fall back to OpenRouter, then fall back to built-in rules."""
    reason: FallbackReason | None = None
    if gemini_enabled():
        try:
            extraction = await run_extraction(
                get_gemini_extractor(), text, today=today, own_name=own_name
            )
        except ExtractorUnavailable as exc:
            reason = exc.reason
        else:
            if extraction is not None:
                return ChatReading(extraction, "gemini")
            reason = "invalid_answer"
        logger.warning("Gemini did not read the chat (%s). Trying fallback.", reason)
    if openrouter_enabled():
        try:
            extraction = await run_extraction(
                get_openrouter_extractor(), text, today=today, own_name=own_name
            )
        except ExtractorUnavailable as exc:
            reason = exc.reason
        else:
            if extraction is not None:
                # shortcut: DB CHECK constrains engine to ('rules','gemini'); add 'openrouter'
                # in a later migration if separate telemetry is needed.
                return ChatReading(extraction, "gemini")
            reason = "invalid_answer"
        logger.warning("OpenRouter did not read the chat (%s). Using the built-in rules.", reason)
    extraction = await run_extraction(get_lead_extractor(), text, today=today, own_name=own_name)
    return ChatReading(extraction, "rules", reason)
