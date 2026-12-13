"""Remember each data source's answer for a while so the page loads fast and
we don't hammer the free services. If a refresh fails, keep showing the last
good answer and say so."""
import asyncio
import logging
import time
from typing import Any, Awaitable, Callable

import httpx

log = logging.getLogger("snow")


class Cached:
    def __init__(self, name: str, ttl_seconds: int, fetch: Callable[[], Awaitable[Any]]):
        self.name = name
        self.ttl = ttl_seconds
        self.fetch = fetch
        self.value: Any = None
        self.fetched_at: float | None = None
        self.error: str | None = None
        self.retry_at = 0.0
        self._lock = asyncio.Lock()
        self._refreshing: asyncio.Task | None = None

    def _can_reuse(self) -> bool:
        now = time.monotonic()
        return now < self.retry_at or (self.fetched_at is not None and now - self.fetched_at < self.ttl)

    async def get(self) -> tuple[Any, str | None]:
        """Return (value, error message or None). Value is None if we never succeeded.

        Once we have an answer, an expired one is still returned straight away
        and refreshed in the background, so no visitor waits on a slow source."""
        if self._can_reuse():
            return self.value, self.error
        if self.value is not None:
            if self._refreshing is None or self._refreshing.done():
                self._refreshing = asyncio.create_task(self._refresh())
            return self.value, self.error
        return await self._refresh()

    async def _refresh(self) -> tuple[Any, str | None]:
        async with self._lock:
            if self._can_reuse():
                return self.value, self.error
            try:
                self.value = await self.fetch()
                self.fetched_at = time.monotonic()
                self.error = None
                self.retry_at = 0.0
            except Exception as exc:  # any network or format problem
                # HTTP exception text can include credentials from request URLs.
                reason = f"HTTP {exc.response.status_code}" if isinstance(exc, httpx.HTTPStatusError) else type(exc).__name__
                log.warning("%s refresh failed: %s", self.name, reason)
                self.error = f"Couldn't reach {self.name} just now."
                if self.value is not None:
                    self.error += " Showing the last update we have."
                # "not authorized", "forbidden" or "too many requests": the site is turning
                # us away, so wait 15 minutes instead of asking again every minute.
                refused = isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code in (401, 403, 429)
                self.retry_at = time.monotonic() + (15 * 60 if refused else 60)
            return self.value, self.error
