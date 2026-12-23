import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.core import rate_limit
from app.core.rate_limit import RateLimiter, client_ip


def make_request(forwarded: str | None = None, host: str = "10.0.0.1") -> Request:
    headers = [(b"x-forwarded-for", forwarded.encode())] if forwarded else []
    return Request({"type": "http", "headers": headers, "client": (host, 1234)})


def test_limit_is_per_key_and_reopens_after_the_window() -> None:
    now = [100.0]
    limiter = RateLimiter(limit=2, window_seconds=60, clock=lambda: now[0])
    limiter.hit("a")
    now[0] = 110.0
    limiter.hit("a")
    with pytest.raises(HTTPException) as blocked:
        limiter.hit("a")
    assert blocked.value.status_code == 429
    assert blocked.value.headers == {"Retry-After": "50"}
    limiter.hit("b")

    now[0] = 160.0
    limiter.hit("a")
    with pytest.raises(HTTPException):
        limiter.hit("a")


def test_expired_keys_are_dropped_when_many_are_tracked(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rate_limit, "MAX_TRACKED_KEYS", 2)
    now = [0.0]
    limiter = RateLimiter(limit=1, window_seconds=10, clock=lambda: now[0])
    limiter.hit("a")
    limiter.hit("b")
    now[0] = 20.0
    limiter.hit("c")
    assert set(limiter._hits) == {"c"}


def test_forwarded_header_is_used_only_behind_known_proxies() -> None:
    spoofed = make_request("1.1.1.1, 203.0.113.9, 10.1.1.1")
    assert client_ip(spoofed, 0) == "10.0.0.1"
    assert client_ip(spoofed, 2) == "203.0.113.9"
    assert client_ip(make_request("203.0.113.9"), 2) == "10.0.0.1"
    assert client_ip(make_request(), 1) == "10.0.0.1"
