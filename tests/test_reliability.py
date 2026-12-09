import asyncio
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx

from app import cache, drive, events, i70, main, snow_history


def test_cache_cools_down_after_initial_failure_and_serves_last_good_data(monkeypatch, caplog):
    clock = [100.0]
    monkeypatch.setattr(cache, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    # Use a dummy credential to confirm HTTP errors never log complete request URLs.
    request = httpx.Request("GET", "https://example.com", params={"apiKey": "test-credential"})
    response = httpx.Response(503, request=request)
    fail = httpx.HTTPStatusError(f"Request failed for {request.url}", request=request, response=response)
    fetch = AsyncMock(side_effect=[fail, [1], fail, [2]])
    feed = cache.Cached("test feed", 120, fetch)

    async def exercise():
        initial = await asyncio.gather(*(feed.get() for _ in range(5)))
        assert fetch.call_count == 1
        assert initial == [(None, "Couldn't reach test feed just now.")] * 5

        clock[0] += 61
        assert await feed.get() == ([1], None)
        clock[0] += 121
        stale = await asyncio.gather(*(feed.get() for _ in range(5)))
        assert fetch.call_count == 3 and all(value == [1] and error for value, error in stale)
        clock[0] += 61
        assert await feed.get() == ([2], None)

    asyncio.run(exercise())
    assert "HTTP 503" in caplog.text
    assert "test-credential" not in caplog.text


def test_comparison_year_checks_its_format_before_conversion():
    assert main.comparison_year("2024") == 2024
    for invalid in ("", "00000", "not-a-year", "２０２４", "1" * 5000):
        assert main.comparison_year(invalid) is None


def test_snotel_skips_invalid_readings_without_discarding_good_ones():
    document = [{"data": [{
        "stationElement": {"elementCode": "SNWD"},
        "values": [
            {"date": "2026-12-09", "value": "14"},
            {"date": "2026-12-08", "value": 0},
            {"date": "2026-12-07", "value": "nan"},
            {"date": "2026-12-06", "value": "inf"},
            {"date": "2026-12-05", "value": -99.9},
            {"date": "2026-12-04", "value": "1000000000000"},
            {"date": "2026-12-03", "value": "missing"},
            {"date": "invalid", "value": "12"},
        ],
    }]}]

    async def fetch():
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, json=document))) as client:
            return await snow_history.fetch_history(client, date(2026, 12, 9))

    assert asyncio.run(fetch()) == {"SNWD": {date(2026, 12, 9): 14, date(2026, 12, 8): 0}, "WTEQ": {}}


def test_calendar_skips_invalid_datetimes_and_host_values():
    assert events._discover_row({"title": "Bad date", "permalink": "https://discovervail.com/event/example",
                                 "start_time": "not-a-date"}) is None
    assert events._link("https://[", "discovervail.com") == ""
    calendar = """BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Bad date
URL:https://vaillibrary.libcal.com/event/1
DTSTART:invalid
END:VEVENT
BEGIN:VEVENT
SUMMARY:Library event
URL:https://vaillibrary.libcal.com/event/2
DTSTART:20261209T150000
END:VEVENT
END:VCALENDAR
"""
    assert [event.title for event in events.library_calendar(calendar)] == ["Library event"]


def test_cdot_skips_invalid_travel_times_and_filter_entries():
    bad_route = {"name": "Denver to Vail", "travelTime": "nan"}
    good_route = {"name": "Denver to Vail", "travelTime": 83}
    assert drive.routes({"features": [None, bad_route, good_route]}) == [
        {"name": "Denver to Vail", "now": 83, "usual": None},
    ]
    assert i70.markers({"mileMarker": "inf", "endMarker": "170"}) == [170]
