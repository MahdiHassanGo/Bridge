"""Route-level checks that need no database: wiring, OpenAPI contract and the auth gate."""

import uuid

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app

LEAD_ID = uuid.uuid4()
PROTECTED = [
    ("GET", "/api/v1/leads"),
    ("POST", "/api/v1/leads"),
    ("GET", "/api/v1/leads/sources"),
    ("GET", f"/api/v1/leads/{LEAD_ID}"),
    ("PATCH", f"/api/v1/leads/{LEAD_ID}"),
    ("POST", f"/api/v1/leads/{LEAD_ID}/assign"),
    ("DELETE", f"/api/v1/leads/{LEAD_ID}"),
    ("GET", "/api/v1/contacts"),
    ("POST", "/api/v1/contacts"),
    ("GET", "/api/v1/contacts/duplicates?phone=01712345678"),
    ("GET", f"/api/v1/contacts/{LEAD_ID}"),
    ("PATCH", f"/api/v1/contacts/{LEAD_ID}"),
    ("DELETE", f"/api/v1/contacts/{LEAD_ID}"),
]


def test_openapi_lists_lead_and_contact_routes() -> None:
    paths = app.openapi()["paths"]
    assert set(paths["/api/v1/leads"]) == {"get", "post"}
    assert set(paths["/api/v1/leads/{lead_id}"]) == {"get", "patch", "delete"}
    assert set(paths["/api/v1/leads/{lead_id}/assign"]) == {"post"}
    assert set(paths["/api/v1/leads/sources"]) == {"get"}
    assert set(paths["/api/v1/contacts"]) == {"get", "post"}
    assert set(paths["/api/v1/contacts/{contact_id}"]) == {"get", "patch", "delete"}
    assert set(paths["/api/v1/contacts/duplicates"]) == {"get"}


@pytest.mark.parametrize(("method", "path"), PROTECTED)
async def test_every_route_rejects_anonymous_callers(method: str, path: str) -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as http:
        response = await http.request(method, path, json={})
    assert response.status_code == 401, response.text
