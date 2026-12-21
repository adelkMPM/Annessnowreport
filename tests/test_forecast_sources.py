"""Forecast sources: one combined Open-Meteo request, and the National
Weather Service backup when Open-Meteo says "too many requests"."""
import asyncio
from datetime import datetime, timezone

import httpx

from app import nws, weather
from app.places import PLACES


def grid(start="2026-12-13T12:00:00+00:00"):
    """A tiny NWS grid: 0 °C all day, 12 mm of snow over 6 hours from 18:00 UTC."""
    return {
        "temperature": {"values": [{"validTime": f"{start}/P1DT12H", "value": 0}]},
        "apparentTemperature": {"values": [{"validTime": f"{start}/P1DT12H", "value": -5}]},
        "windSpeed": {"values": [{"validTime": f"{start}/P1DT12H", "value": 16.09344}]},   # 10 mph
        "windGust": {"values": [{"validTime": f"{start}/P1DT12H", "value": 48.28032}]},    # 30 mph
        "snowfallAmount": {"values": [{"validTime": "2026-12-13T12:00:00+00:00/PT6H", "value": 0},
                                      {"validTime": "2026-12-13T18:00:00+00:00/PT6H", "value": 50.8}]},  # 2 in
        "probabilityOfPrecipitation": {"values": [{"validTime": f"{start}/P1DT12H", "value": 70}]},
        "skyCover": {"values": [{"validTime": f"{start}/P1DT12H", "value": 90}]},
    }


def test_nws_intervals_split_amounts_and_repeat_levels():
    snow = nws.hourly_series({"values": [{"validTime": "2026-12-13T18:00:00+00:00/PT6H", "value": 12}]}, spread=True)
    assert len(snow) == 6 and all(v == 2 for v in snow.values())       # 12 mm over 6 hours = 2 mm each hour
    temp = nws.hourly_series({"values": [{"validTime": "2026-12-13T18:00:00+00:00/P1DT2H", "value": -3}]})
    assert len(temp) == 26 and set(temp.values()) == {-3}             # 1 day 2 hours = 26 hours


def test_nws_forecast_reads_like_open_meteo():
    now = datetime(2026, 12, 13, 12, 20, tzinfo=timezone.utc)          # 5:20 AM in Vail
    data = nws.to_open_meteo(grid(), now)
    summary = weather.summarize(data)
    assert summary["source"] == "nws"
    assert summary["temp"] == 32 and summary["feels"] == 23 and summary["wind"] == 10 and summary["gust"] == 30
    assert summary["snow_next_7d"] == 2.0                              # 50.8 mm = 2 in
    assert summary["days"][0]["snow"] == 2.0 and summary["days"][0]["chance"] == 70
    assert summary["days"][0]["text"] == "Snow"                        # 1-4 in in a day
    # no past snowfall from the NWS: shown as unknown, never as 0
    assert not summary["snow_24h_complete"] and not summary["snow_7d_complete"]
    assert summary["sun"] is None


def _client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_one_open_meteo_request_covers_every_ski_area():
    calls = []

    def handler(request):
        calls.append(request.url)
        assert request.url.params["latitude"].count(",") == len(PLACES) - 1
        return httpx.Response(200, json=[{"place": i} for i in range(len(PLACES))])

    weather._open_meteo_paused_until = 0.0
    found = asyncio.run(weather.fetch_forecasts(_client(handler), PLACES))
    assert len(calls) == 1
    assert [found[p.key]["place"] for p in PLACES] == list(range(len(PLACES)))


def test_too_many_requests_switches_to_the_weather_service_and_pauses_open_meteo():
    asked = {"open-meteo": 0, "nws": 0}

    def handler(request):
        if request.url.host == "api.open-meteo.com":
            asked["open-meteo"] += 1
            return httpx.Response(429, headers={"Retry-After": "60"})
        asked["nws"] += 1
        if "/points/" in request.url.path:
            return httpx.Response(200, json={"properties": {"forecastGridData": "https://api.weather.gov/gridpoints/GJT/1,1"}})
        start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0).isoformat()
        return httpx.Response(200, json={"properties": grid(start)})

    weather._open_meteo_paused_until = 0.0
    nws._grid_urls.clear()
    found = asyncio.run(weather.fetch_forecasts(_client(handler), PLACES))
    assert set(found) == {p.key for p in PLACES}
    assert all(d["source"] == "nws" for d in found.values())
    # the next refresh doesn't knock on Open-Meteo's door again right away
    asyncio.run(weather.fetch_forecasts(_client(handler), PLACES))
    assert asked["open-meteo"] == 1
    weather._open_meteo_paused_until = 0.0


def test_model_comparison_waits_while_open_meteo_is_paused(monkeypatch):
    calls = []

    def answer(request):
        calls.append(request)
        return httpx.Response(429, request=request)

    monkeypatch.setattr(weather, "_open_meteo_paused_until", 0.0)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(answer)) as client:
            for _ in range(2):
                try:
                    await weather.fetch_models(client, PLACES[0])
                except Exception:
                    pass

    asyncio.run(run())
    assert len(calls) == 1  # the second try waits instead of asking again
    assert weather._open_meteo_paused_until > 0


def test_windy_icon_keeps_the_cloudy_chalet_scene():
    icon = weather.vail_icon("Windy")
    assert icon == "wind"
    assert weather.SCENES[icon] == "cloudy"
    assert weather.vail_icon("Windy with snow showers") == "snow"
