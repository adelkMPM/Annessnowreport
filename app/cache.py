"""Remember each data source's answer for a while so the page loads fast and
we don't hammer the free services. If a refresh fails, keep showing the last
good answer and say so."""
import asyncio
import logging
import time
from typing import Any, Awaitable, Callable

log = logging.getLogger("snow")


class Cached:
    def __init__(self, name: str, ttl_seconds: int, fetch: Callable[[], Awaitable[Any]]):
        self.name = name
        self.ttl = ttl_seconds
        self.fetch = fetch
        self.value: Any = None
        self.fetched_at: float | None = None
        self.error: str | None = None
        self._lock = asyncio.Lock()

    def _fresh(self) -> bool:
        return self.fetched_at is not None and time.monotonic() - self.fetched_at < self.ttl

    async def get(self) -> tuple[Any, str | None]:
        """Return (value, error message or None). Value is None if we never succeeded."""
        if self._fresh():
            return self.value, None
        async with self._lock:
            if self._fresh():
                return self.value, None
            try:
                self.value = await self.fetch()
                self.fetched_at = time.monotonic()
                self.error = None
            except Exception as exc:  # any network or format problem
                log.warning("%s refresh failed: %r", self.name, exc)
                self.error = f"Couldn't reach {self.name} just now."
                if self.value is not None:
                    self.error += " Showing the last update we have."
                # try again in a minute rather than on every page view
                self.fetched_at = time.monotonic() - self.ttl + 60 if self.value is not None else None
            return self.value, self.error
