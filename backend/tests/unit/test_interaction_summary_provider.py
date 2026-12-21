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
    story, source = await interaction_summary.summarize(entries)
    assert source == expected_source
    assert story.requirements == ["Needs SSO."]
