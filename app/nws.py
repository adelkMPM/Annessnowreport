"""Backup forecasts from the National Weather Service (api.weather.gov: free, no key).

Used only when Open-Meteo refuses or fails. The NWS "grid" forecast is turned
into the same shape as an Open-Meteo answer, so weather.summarize() can read
either one. The NWS has no past snowfall, sunrise/sunset or snow depth, so
those come back empty and the page shows a dash instead of a wrong number.
"""
import re
from datetime import datetime, timedelta, timezone

import httpx

from app.places import MOUNTAIN, Place

POINTS = "https://api.weather.gov/points/{lat:.4f},{lon:.4f}"
MM_PER_INCH = 25.4
_grid_urls: dict[str, str] = {}  # place key -> NWS grid forecast URL (these don't change)

_DURATION = re.compile(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?)?")


def _interval(valid_time: str) -> tuple[datetime, int]:
    """'2026-12-13T12:00:00+00:00/PT6H' -> (start in UTC, 6 hours)."""
    start, _, duration = valid_time.partition("/")
    m = _DURATION.fullmatch(duration)
    hours = (int(m[1] or 0) * 24 + int(m[2] or 0)) if m else 1
    return datetime.fromisoformat(start).astimezone(timezone.utc), max(1, hours)


def hourly_series(layer: dict | None, spread: bool = False) -> dict[datetime, float]:
    """Hour -> value. NWS gives values over stretches of hours ("PT6H"); a level
    (temperature) applies to each hour, an amount (snowfall) is split evenly."""
    out = {}
    for item in (layer or {}).get("values", []):
        value = item.get("value")
        if not isinstance(value, (int, float)):
            continue
        start, hours = _interval(item["validTime"])
        for h in range(hours):
            out[start + timedelta(hours=h)] = value / hours if spread else value
    return out


def _f(c):
    return None if c is None else c * 9 / 5 + 32


def _mph(kmh):
    return None if kmh is None else kmh / 1.609344


def weather_code(snow_in: float | None, sky: float | None) -> int:
    """WMO-style code like Open-Meteo's, from snow amount and cloud cover."""
    if snow_in and snow_in > 0:
        return 75 if snow_in >= 0.4 else 73 if snow_in >= 0.1 else 71
    if sky is None:
        return 3
    return 0 if sky < 20 else 1 if sky < 45 else 2 if sky < 80 else 3


def daily_code(snow_in: float, sky: float | None) -> int:
    """A whole day's weather code: snowy if at least 0.1" is forecast."""
    if snow_in >= 0.1:
        return 75 if snow_in >= 4 else 73 if snow_in >= 1 else 71
    return weather_code(None, sky)


def to_open_meteo(props: dict, now: datetime) -> dict:
    """An NWS grid forecast in Open-Meteo's shape. `now` is a UTC datetime."""
    temp = hourly_series(props.get("temperature"))
    feels = hourly_series(props.get("apparentTemperature"))
    wind = hourly_series(props.get("windSpeed"))
    gust = hourly_series(props.get("windGust"))
    snow = hourly_series(props.get("snowfallAmount"), spread=True)  # mm per hour
    chance = hourly_series(props.get("probabilityOfPrecipitation"))
    sky = hourly_series(props.get("skyCover"))

    start = now.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    future = [start + timedelta(hours=h) for h in range(0, 7 * 24) if start + timedelta(hours=h) in temp]
    if not future:
        raise ValueError("NWS forecast has no hourly temperatures")
    past = [start - timedelta(hours=h) for h in range(7 * 24, 0, -1)]

    def local(t):
        return t.astimezone(MOUNTAIN).strftime("%Y-%m-%dT%H:%M")

    def snow_in(t):
        return round(snow[t] / MM_PER_INCH, 3) if t in snow else None

    hours = past + future
    hourly = {
        "time": [local(t) for t in hours],
        # no past readings from the NWS: left empty so "last 24 hours" shows a dash, not 0
        "snowfall": [None] * len(past) + [snow_in(t) or 0.0 for t in future],
        "temperature_2m": [None] * len(past) + [_f(temp.get(t)) for t in future],
        "wind_gusts_10m": [None] * len(past) + [_mph(gust.get(t)) for t in future],
    }

    by_day: dict[str, list[datetime]] = {}
    for t in future:
        by_day.setdefault(t.astimezone(MOUNTAIN).date().isoformat(), []).append(t)
    daily = {k: [] for k in ("time", "weather_code", "temperature_2m_max", "temperature_2m_min", "snowfall_sum",
                             "precipitation_probability_max", "wind_speed_10m_max", "wind_gusts_10m_max")}
    for day, ts in by_day.items():
        temps = [temp[t] for t in ts if t in temp]
        clock = {t.astimezone(MOUNTAIN).hour for t in ts}  # part of a day can't tell us its high or low
        total = sum(snow_in(t) or 0 for t in ts)
        skies = sorted(sky[t] for t in ts if t in sky)
        daily["time"].append(day)
        daily["weather_code"].append(daily_code(total, skies[len(skies) // 2] if skies else None))
        daily["temperature_2m_max"].append(_f(max(temps)) if temps and 14 in clock else None)
        daily["temperature_2m_min"].append(_f(min(temps)) if temps and 6 in clock else None)
        daily["snowfall_sum"].append(round(total, 2))
        daily["precipitation_probability_max"].append(max((chance[t] for t in ts if t in chance), default=None))
        daily["wind_speed_10m_max"].append(_mph(max((wind[t] for t in ts if t in wind), default=None)))
        daily["wind_gusts_10m_max"].append(_mph(max((gust[t] for t in ts if t in gust), default=None)))

    first = future[0]
    local_hour = first.astimezone(MOUNTAIN).hour
    return {
        "source": "nws",
        "current": {
            "time": local(first),
            "temperature_2m": _f(temp.get(first)),
            "apparent_temperature": _f(feels.get(first)),
            "weather_code": weather_code(snow_in(first), sky.get(first)),
            "wind_speed_10m": _mph(wind.get(first)),
            "wind_gusts_10m": _mph(gust.get(first)),
            "is_day": 1 if 7 <= local_hour < 17 else 0,
        },
        "hourly": hourly,
        "daily": daily,
    }


async def fetch_nws(client: httpx.AsyncClient, place: Place) -> dict:
    if place.key not in _grid_urls:
        r = await client.get(POINTS.format(lat=place.lat, lon=place.lon), headers={"Accept": "application/geo+json"})
        r.raise_for_status()
        _grid_urls[place.key] = r.json()["properties"]["forecastGridData"]
    r = await client.get(_grid_urls[place.key], headers={"Accept": "application/geo+json"})
    r.raise_for_status()
    return to_open_meteo(r.json()["properties"], datetime.now(timezone.utc))
