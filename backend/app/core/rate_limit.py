"""Small in-memory rate limiter for public endpoints.

Counts are kept per process. That fits the current single-instance deployment; move the counters
to a shared store before running more than one API instance.
"""

import math
import time
from collections import deque
from collections.abc import Callable

from fastapi import HTTPException, Request, status

MAX_TRACKED_KEYS = 10_000


class RateLimiter:
    """Sliding window: at most `limit` hits per key in `window_seconds`."""

    def __init__(
        self, limit: int, window_seconds: int, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}

    def reset(self) -> None:
        self._hits.clear()

    def _drop_expired(self, now: float) -> None:
        cutoff = now - self.window_seconds
        self._hits = {key: hits for key, hits in self._hits.items() if hits[-1] > cutoff}

    def hit(self, key: str) -> None:
        """Record one request, or raise 429 when the key is over its limit."""
        now = self._clock()
        if len(self._hits) >= MAX_TRACKED_KEYS:
            self._drop_expired(now)
        hits = self._hits.setdefault(key, deque())
        while hits and hits[0] <= now - self.window_seconds:
            hits.popleft()
        if len(hits) >= self.limit:
            retry_after = max(1, math.ceil(hits[0] + self.window_seconds - now))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again later.",
                headers={"Retry-After": str(retry_after)},
            )
        hits.append(now)


def client_ip(request: Request, trusted_proxy_hops: int) -> str:
    """Address of the caller.

    X-Forwarded-For can be forged, so it is ignored unless the deployment says how many proxies
    it sits behind. The address is then counted from the right, where our own proxies write.
    """
    if trusted_proxy_hops > 0:
        forwarded = [
            part.strip()
            for value in request.headers.getlist("x-forwarded-for")
            for part in value.split(",")
            if part.strip()
        ]
        if len(forwarded) >= trusted_proxy_hops:
            return forwarded[-trusted_proxy_hops]
    return request.client.host if request.client else "unknown"
