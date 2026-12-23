import json

import httpx
import pytest

from app.services.ai import interaction_summary


@pytest.mark.parametrize(
    "excerpt,expected_source", [("Needs SSO.", "gemini"), ("Needs VPN.", "rules")]
)
async def test_gemini_cannot_include_an_excerpt_missing_from_the_history(
    monkeypatch,
    excerpt,
    expected_source,
):
    entries = [
        {
            "date": "2026-12-20T08:00:00+00:00",
            "type": "note",
            "subject": "Discovery",
            "body": "Needs SSO.",
            "outcome": "",
        }
    ]

    def answer(request):
        payload = json.loads(request.content)
        assert json.loads(payload["contents"][0]["parts"][0]["text"]) == entries
        result = {
            "summary": "SSO came up.",
            "requirements": [excerpt],
            "objections": [],
            "decisions": [],
            "open_questions": [],
            "next_steps": ["Send SSO documentation."],
            "sentiment": "positive",
        }
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "finishReason": "STOP",
                        "content": {"parts": [{"text": json.dumps(result)}]},
                    }
                ]
            },
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(answer))
    monkeypatch.setattr(interaction_summary.httpx, "AsyncClient", lambda **_: client)
    monkeypatch.setattr(interaction_summary, "gemini_enabled", lambda: True)
    monkeypatch.setattr(interaction_summary, "openrouter_enabled", lambda: False)
    story, source, _ = await interaction_summary.summarize(entries)
    assert source == expected_source
    assert story.requirements == ["Needs SSO."]


async def test_falls_back_to_openrouter_when_gemini_fails(monkeypatch):
    entries = [
        {
            "date": "2026-12-15T01:17:00+00:00",
            "type": "whatsapp",
            "direction": "inbound",
            "by": "Nafis Karim",
            "subject": "WhatsApp inquiry (Banglish)",
            "body": "vai location pin ta pathaben? friday bikale family niye dekhte ashte chai.",
            "outcome": "interested",
        }
    ]

    async def failing_gemini(_entries):
        raise httpx.HTTPStatusError(
            "429", request=httpx.Request("POST", "https://example.com"),
            response=httpx.Response(429),
        )

    async def working_openrouter(_entries):
        return interaction_summary.InteractionSummary(
            summary="Customer asked for the location pin and wants a Friday afternoon visit.",
            requirements=[],
            objections=[],
            decisions=[],
            open_questions=["vai location pin ta pathaben?"],
            next_steps=["Send Google Maps location pin.", "Confirm Friday afternoon visit."],
            sentiment="positive",
        )

    monkeypatch.setattr(interaction_summary, "gemini_enabled", lambda: True)
    monkeypatch.setattr(interaction_summary, "openrouter_enabled", lambda: True)
    monkeypatch.setattr(interaction_summary, "gemini_summary", failing_gemini)
    monkeypatch.setattr(interaction_summary, "openrouter_summary", working_openrouter)

    story, source, fallback = await interaction_summary.summarize(entries)
    assert source == "openrouter"
    assert fallback == "gemini_HTTPStatusError"
    assert story.open_questions == ["vai location pin ta pathaben?"]
    assert story.sentiment == "positive"
    assert len(story.next_steps) == 2


def test_rules_summary_captures_banglish_question_and_next_step():
    entries = [
        {
            "date": "2026-12-15T01:17:00+00:00",
            "type": "whatsapp",
            "direction": "inbound",
            "by": "Nafis Karim",
            "subject": "WhatsApp inquiry (Banglish)",
            "body": "vai location pin ta pathaben? friday bikale family niye dekhte ashte chai.",
            "outcome": "interested",
        }
    ]
    story = interaction_summary.rules_summary(entries)
    assert "vai location pin ta pathaben?" in story.open_questions
    assert story.sentiment == "positive"
    assert len(story.next_steps) >= 1
    assert "Whatsapp" in story.summary
