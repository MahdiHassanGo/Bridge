from unittest.mock import AsyncMock, patch

import pytest

from app.services.ai.daily_planner import (
    AIPlanResponse,
    AIPlanSuggestion,
    PlanCandidate,
    _sanitize_and_merge,
    adjust_score_for_feedback,
    generate_plan_copy,
    priority_band_for_score,
    rules_plan,
)


def _candidate(
    cid: str = "c1",
    *,
    signal_kind: str = "hot_inactive",
    score: int = 84,
    default_action: str = "call",
    lang: str = "en",
    contact_name: str | None = "Rahim Ahmed",
    entity_type: str = "lead",
    entity_label: str = "Gulshan Duplex",
) -> PlanCandidate:
    return PlanCandidate(
        candidate_id=cid,
        signal_kind=signal_kind,
        priority_score=score,
        priority_band=priority_band_for_score(score),
        default_action=default_action,  # type: ignore[arg-type]
        entity_type=entity_type,  # type: ignore[arg-type]
        entity_label=entity_label,
        contact_name=contact_name,
        preferred_language=lang,  # type: ignore[arg-type]
        has_phone=True,
        has_email=True,
        facts=f"Test fact for {entity_label}.",
    )


def test_priority_band_and_feedback_clamp() -> None:
    assert priority_band_for_score(90) == "urgent"
    assert priority_band_for_score(78) == "urgent"
    assert priority_band_for_score(77) == "high"
    assert priority_band_for_score(58) == "high"
    assert priority_band_for_score(57) == "medium"
    assert priority_band_for_score(10) == "medium"

    assert adjust_score_for_feedback(80, 99) == 85
    assert adjust_score_for_feedback(80, -99) == 75
    assert adjust_score_for_feedback(98, 5) == 100
    assert adjust_score_for_feedback(2, -5) == 0


def test_rules_plan_supports_languages_and_reviews() -> None:
    c_en = _candidate("c1", lang="en", signal_kind="inbound_reply", default_action="whatsapp")
    c_bn = _candidate("c2", lang="bn", signal_kind="hot_inactive", default_action="call")
    c_bg = _candidate("c3", lang="banglish", signal_kind="rotting_deal", entity_type="deal")
    c_rev = _candidate(
        "c4",
        signal_kind="pending_import",
        default_action="review",
        entity_type="conversation_import",
        contact_name=None,
        entity_label="WhatsApp chat",
    )

    plan = rules_plan([c_en, c_bn, c_bg, c_rev])
    assert "urgent" in plan.summary
    assert len(plan.items) == 4
    assert plan.items[0].drafted_message and "Rahim" in plan.items[0].drafted_message
    assert plan.items[1].drafted_message and "আসসালামু আলাইকুম" in plan.items[1].drafted_message
    assert (
        plan.items[2].drafted_message
        and "update jante chaichhilam" in plan.items[2].drafted_message
    )
    assert plan.items[3].drafted_message is None
    assert plan.items[3].action_type == "review"


def test_sanitize_drops_unknown_ids_and_hallucinated_contact_info() -> None:
    c1 = _candidate("c1", entity_label="Banani Office")
    c2 = _candidate("c2", entity_label="Dhanmondi Flat", score=65)

    raw = AIPlanResponse(
        summary="Call +8801711111111 now.",
        items=[
            AIPlanSuggestion(
                candidate_id="c999",
                action_type="call",
                title="Unknown lead call",
                rationale="Should be dropped entirely.",
            ),
            AIPlanSuggestion(
                candidate_id="c1",
                action_type="call",
                title="Call Rahim at +8801712345678",
                rationale="Bad hallucinated phone in title.",
                drafted_message="Email me at fake@example.com",
            ),
        ],
    )

    merged = _sanitize_and_merge(raw, [c1, c2])
    assert len(merged.items) == 2
    assert "+8801711111111" not in merged.summary
    assert "+8801712345678" not in merged.items[0].title
    assert "fake@example.com" not in (merged.items[0].drafted_message or "")
    # Missing c2 is filled from deterministic rules
    assert merged.items[1].candidate_id == "c2"
    assert "Dhanmondi Flat" in merged.items[1].rationale


@pytest.mark.asyncio
async def test_generate_plan_copy_fallback_chain() -> None:
    c1 = _candidate("c1")
    fake_ai = AIPlanResponse(
        summary="One urgent call today.",
        items=[
            AIPlanSuggestion(
                candidate_id="c1",
                action_type="call",
                title="Call Rahim about Gulshan Duplex",
                rationale="Hot lead with no contact in 4 days.",
                drafted_message="Hi Rahim, checking in on Gulshan Duplex.",
                estimated_minutes=10,
            )
        ],
    )

    with (
        patch("app.services.ai.daily_planner.gemini_enabled", return_value=True),
        patch("app.services.ai.daily_planner.openrouter_enabled", return_value=True),
        patch(
            "app.services.ai.daily_planner.gemini_plan", AsyncMock(side_effect=ValueError("bad"))
        ),
        patch("app.services.ai.daily_planner.openrouter_plan", AsyncMock(return_value=fake_ai)),
    ):
        plan, engine, fallback_reason = await generate_plan_copy([c1])
        assert engine == "openrouter"
        assert fallback_reason == "gemini_ValueError"
        assert plan.items[0].title == "Call Rahim about Gulshan Duplex"

    with (
        patch("app.services.ai.daily_planner.gemini_enabled", return_value=False),
        patch("app.services.ai.daily_planner.openrouter_enabled", return_value=False),
    ):
        plan, engine, fallback_reason = await generate_plan_copy([c1])
        assert engine == "rules"
        assert fallback_reason is None
        assert len(plan.items) == 1
