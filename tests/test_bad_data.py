"""Bad, late or out-of-date data must never look current or take the page down."""
import asyncio
import time
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pytest

from app import avalanche, cache, i70, main, mountain, nws, resort_reports, snow_history, weather
from app.places import MOUNTAIN, PLACES

CLEAR = {"status": "clear", "alerts": []}
CLOSED = {"status": "closed", "alerts": [{"level": "closed", "text": "Road closed", "where": "", "direction": ""}]}


def clocked(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(cache, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    return clock


def test_first_visitor_after_a_quiet_night_gets_todays_road_status(monkeypatch):
    clock, answers = clocked(monkeypatch), [CLEAR, CLOSED]

    async def fetch():
        return answers.pop(0)

    async def go():
        feed = cache.Cached("CDOT", 300, fetch)
        assert (await feed.get())[0] == CLEAR
        clock[0] += 10 * 3600
        return await feed.get()

    assert asyncio.run(go())[0] == CLOSED


def test_hours_of_failures_stop_showing_an_old_answer(monkeypatch):
    clock, answers = clocked(monkeypatch), [CLEAR]

    async def fetch():
        return answers.pop(0)          # IndexError once empty = source down

    async def go():
        feed = cache.Cached("CDOT", 300, fetch)
        await feed.get()
        clock[0] += 12 * 3600
        await feed.get()
        clock[0] += 61
        return await feed.get()

    value, error = asyncio.run(go())
    assert value is None and "last update" not in error


def test_one_hanging_source_does_not_hold_the_page(monkeypatch):
    monkeypatch.setattr(cache, "MAX_WAIT", .05)

    async def go():
        async def fetch():
            await asyncio.sleep(1)
            return [1]
        feed = cache.Cached("slow", 300, fetch)
        loop = asyncio.get_running_loop()
        start = loop.time()
        first = await feed.get()
        waited = loop.time() - start
        await asyncio.sleep(1.1)
        return first, waited, await feed.get()

    first, waited, later = asyncio.run(go())
    assert first[0] is None and waited < .5 and later == ([1], None)


@pytest.mark.parametrize("body", [{"message": "Service unavailable"}, {"features": []}])
def test_unreadable_cdot_answer_is_not_an_open_road(body):
    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=body))) as c:
            return await i70.fetch_i70(c, "k")
    with pytest.raises(ValueError):
        asyncio.run(go())


@pytest.mark.parametrize("text", ["All eastbound lanes closed due to a crash", "The road is closed. Use the shoulder"])
def test_a_whole_direction_closed_is_a_closure(text):
    assert i70.classify(text) == "closed"
    assert i70.classify("Eastbound right lane closed") == "caution"


def test_expired_avalanche_rating_is_not_shown():
    box = {"type": "Polygon", "coordinates": [[[-107, 39], [-106, 39], [-106, 40], [-107, 40]]]}
    def feed(end):
        return {"features": [{"geometry": box, "properties": {"danger_level": 1, "end_date": end}}]}
    now = datetime(2026, 12, 23, 23, 0, tzinfo=timezone.utc)
    assert avalanche.zone_danger(feed("2026-12-23T23:30:00"), now=now)["name"] == "Low"
    assert avalanche.zone_danger(feed("2026-12-23T20:00:00"), now=now)["name"] == "No rating today"


def test_evening_nws_backup_does_not_call_the_evening_the_days_high():
    # 11 AM-8 PM gone; only 8 PM onward is left of Dec 22
    start = "2026-12-23T03:00:00+00:00"
    data = nws.to_open_meteo({"temperature": {"values": [{"validTime": f"{start}/P2D", "value": -20}]}},
                             datetime(2026, 12, 23, 3, 29, tzinfo=timezone.utc))
    today, wed = weather.summarize(data)["days"][:2]
    assert today["name"] == "Today" and today["high"] is None and today["low"] is None
    assert wed["high"] == -4 and wed["low"] == -4


def test_nws_header_names_the_nws():
    head = weather.vail_header({"source": "nws", "scene": {}}, None, datetime(2026, 12, 22, 20, tzinfo=MOUNTAIN))
    assert head["source"] == "National Weather Service estimate"


def test_withdrawn_snotel_reading_is_removed():
    doc = [{"data": [{"stationElement": {"elementCode": "SNWD"},
                      "values": [{"date": "2026-12-08", "value": 14}, {"date": "2026-12-09", "value": None}]}]}]
    before = {"SNWD": {date(2020, 1, 1): 30, date(2026, 12, 8): 14, date(2026, 12, 9): 90}, "WTEQ": {date(2026, 12, 9): 3}}

    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=doc))) as c:
            return await snow_history.fetch_history(c, date(2026, 12, 9), before)
    out = asyncio.run(go())
    assert out["SNWD"] == {date(2020, 1, 1): 30, date(2026, 12, 8): 14}
    assert out["WTEQ"] == {date(2026, 12, 9): 3}


def test_old_acreage_is_not_shown_beside_a_fresh_lift_check():
    now = datetime(2026, 12, 22, 21, tzinfo=MOUNTAIN)
    r = mountain.MountainReport()
    r.record_terrain(mountain.Terrain({"a": True}, {"b": True}, mountain.APP_URL), now)
    r.acres, r.acres_checked = 1405, now - timedelta(hours=23)
    assert r.view(now)["operations"]["acres"] is None


# ---- whole page ----
def render(monkeypatch, forecast=None, snow=None, now=None):
    if now:
        class Frozen(datetime):
            @classmethod
            def now(cls, tz=None):
                return now.astimezone(tz)
        monkeypatch.setattr(main, "datetime", Frozen)
    values = {"vail:conditions": resort_reports.VailFeed(snow, None) if snow else None,
              "forecasts": {"vail": forecast} if forecast else None,
              "history": None, "airport": None, "models": None, "avalanche": None}

    async def go():
        main.caches.clear()
        for k, v in values.items():
            async def fetch(v=v):
                return v
            main.caches[k] = cache.Cached(k, 60, fetch)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(main.app, raise_app_exceptions=False),
                                     base_url="http://t") as c:
            return await c.get("/")
    try:
        return asyncio.run(go())
    finally:
        main.caches.clear()


def om(now="2026-12-23T05:15"):
    day = datetime.fromisoformat(now).replace(hour=0, minute=0)
    days = [(day + timedelta(days=i)).date().isoformat() for i in range(7)]
    return {"current": {"time": now, "temperature_2m": 10, "weather_code": 3, "wind_speed_10m": 5},
            "hourly": {"time": [(day + timedelta(hours=h)).isoformat() for h in range(168)], "snowfall": [0.0] * 168},
            "daily": {"time": days, "weather_code": [3] * 7, "temperature_2m_max": [20] * 7, "temperature_2m_min": [1] * 7,
                      "snowfall_sum": [0] * 7, "precipitation_probability_max": [0] * 7, "wind_speed_10m_max": [5] * 7}}


def test_powder_day_needs_todays_report(monkeypatch):
    now = datetime(2026, 12, 23, 5, 15, tzinfo=MOUNTAIN)
    today = render(monkeypatch, om(), resort_reports.ResortReport(date(2026, 12, 23), "6"), now)
    assert today.status_code == 200 and "Powder day!" in today.text
    old = render(monkeypatch, om(), resort_reports.ResortReport(date(2026, 12, 22), "6"), now)
    assert "Powder day!" not in old.text


def test_short_forecast_column_loses_the_forecast_not_the_page(monkeypatch):
    data = om()
    data["daily"]["snowfall_sum"].pop()
    assert render(monkeypatch, data).status_code == 200


def test_acreage_reader_stays_fast_on_odd_markup():
    page = "Snow Report Last Updated: Dec 22. >12" + "<!-- -->" * 5000 + " of 40 lifts<"
    start = time.perf_counter()
    with pytest.raises(ValueError):
        mountain.parse_acreage(page, datetime(2026, 12, 22, 9, tzinfo=MOUNTAIN))
    assert time.perf_counter() - start < 1


def test_absurd_snow_readings_are_ignored():
    assert resort_reports._reading({"snowReading": "15.5in"}) == 15.5
    assert resort_reports._reading({"snowReading": "9" * 400 + "in"}) is None


def test_history_is_worked_out_once_per_station_update():
    calls = []
    first, second = {"SNWD": {}}, {"SNWD": {}}
    for history in (first, first, second):
        main.once_per_history(history, "graph", lambda: calls.append(1))
    assert len(calls) == 2


def test_unprintable_browser_text_is_refused_not_a_crash(monkeypatch):
    async def go():
        main.caches.clear()
        for key in ("vail:conditions", "forecasts", "history", "airport", "models", "avalanche"):
            async def fetch():
                return None
            main.caches[key] = cache.Cached(key, 60, fetch)
        now = datetime.now(MOUNTAIN)
        incoming = resort_reports.VailFeed(
            resort_reports.ResortReport(now.date(), "6", conditions="\ud800"), None)
        monkeypatch.setattr(resort_reports, "parse_vail_feed", lambda data: incoming)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(main.app, raise_app_exceptions=False),
                                     base_url="http://t") as c:
            return await c.post("/resort-refresh", json={"vail": {}})
    try:
        assert asyncio.run(go()).status_code == 400
    finally:
        main.caches.clear()


def test_only_files_with_this_releases_version_are_kept_for_good(monkeypatch):
    monkeypatch.setattr(main, "APP_VERSION", "abc")

    async def go():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(main.app), base_url="http://t") as c:
            return [(await c.get("/static/app.js" + query)).headers["cache-control"] for query in ("?v=abc", "?v=old", "")]
    current, old, plain = asyncio.run(go())
    assert "immutable" in current and old == plain == "public, max-age=3600"
