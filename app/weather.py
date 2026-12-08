"""Forecasts from Open-Meteo (free, no key)."""
from datetime import date, datetime, time, timedelta

import httpx

from app.places import Place

OPEN_METEO = "https://api.open-meteo.com/v1/forecast"

# Weather codes used by Open-Meteo (WMO standard) -> (words, icon name).
# Icon names match the drawings in templates/icons.html.
WEATHER_CODES = {
    0: ("Clear", "clear"), 1: ("Mostly clear", "partly"), 2: ("Partly cloudy", "partly"),
    3: ("Cloudy", "cloudy"), 45: ("Fog", "fog"), 48: ("Freezing fog", "fog"),
    51: ("Light drizzle", "rain"), 53: ("Drizzle", "rain"), 55: ("Heavy drizzle", "rain"),
    56: ("Freezing drizzle", "sleet"), 57: ("Freezing drizzle", "sleet"),
    61: ("Light rain", "rain"), 63: ("Rain", "rain"), 65: ("Heavy rain", "rain"),
    66: ("Freezing rain", "sleet"), 67: ("Freezing rain", "sleet"),
    71: ("Light snow", "snow"), 73: ("Snow", "snow"), 75: ("Heavy snow", "heavy-snow"),
    77: ("Snow grains", "snow"), 80: ("Rain showers", "rain"), 81: ("Rain showers", "rain"),
    82: ("Heavy rain showers", "rain"), 85: ("Snow showers", "snow"),
    86: ("Heavy snow showers", "heavy-snow"), 95: ("Thunderstorm", "storm"),
    96: ("Thunderstorm with hail", "storm"), 99: ("Thunderstorm with hail", "storm"),
}

# Which animated background goes with each icon
SCENES = {"clear": "clear", "partly": "partly", "cloudy": "cloudy", "fog": "fog",
          "rain": "rain", "sleet": "rain", "snow": "snow", "heavy-snow": "heavy-snow",
          "storm": "storm"}


def describe(code) -> tuple[str, str]:
    try:
        return WEATHER_CODES.get(int(code), ("—", "cloudy"))
    except (TypeError, ValueError):
        return ("—", "cloudy")


def scene(code, is_day=True) -> dict:
    """The page background for the current weather: {'name': 'snow', 'night': False}."""
    return {"name": SCENES[describe(code)[1]], "night": not is_day}


def _round(value, digits=0):
    if value is None:
        return None
    return round(value, digits) if digits else int(round(value))


async def fetch_open_meteo(client: httpx.AsyncClient, place: Place) -> dict:
    params = {
        "latitude": place.lat,
        "longitude": place.lon,
        "elevation": place.elevation_m,
        "current": "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,is_day",
        "hourly": "snowfall",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,"
                 "precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max",
        "past_days": 7,
        "forecast_days": 7,
        "timezone": "America/Denver",
        "temperature_unit": "fahrenheit",
        "precipitation_unit": "inch",
        "wind_speed_unit": "mph",
    }
    r = await client.get(OPEN_METEO, params=params)
    r.raise_for_status()
    return r.json()


def summarize(data: dict) -> dict:
    """Turn Open-Meteo's answer into what the page shows. Pure calculation."""
    now = datetime.fromisoformat(data["current"]["time"])
    times = [datetime.fromisoformat(t) for t in data["hourly"]["time"]]
    snow = data["hourly"]["snowfall"]

    def total(start: datetime, end: datetime) -> float:
        return round(sum((s or 0) for t, s in zip(times, snow) if start < t <= end), 1)

    daily = data["daily"]
    today = now.date()
    days = []
    for i, d in enumerate(daily["time"]):
        day = date.fromisoformat(d)
        if day < today:
            continue
        text, icon = describe(daily["weather_code"][i])
        days.append({
            "date": day,
            "name": "Today" if day == today else day.strftime("%a"),
            "label": f"{day:%b} {day.day}",
            "text": text,
            "icon": icon,
            "high": _round(daily["temperature_2m_max"][i]),
            "low": _round(daily["temperature_2m_min"][i]),
            "snow": _round(daily["snowfall_sum"][i] or 0, 1),
            "chance": daily["precipitation_probability_max"][i],
            "wind": _round(daily["wind_speed_10m_max"][i]),
            "gust": _round((daily.get("wind_gusts_10m_max") or [None] * len(daily["time"]))[i]),
            # snow that falls between 4 pm the day before and 9 am: what you ski that morning
            "overnight": total(datetime.combine(day, time(9)) - timedelta(hours=17),
                               datetime.combine(day, time(9))),
        })
    # Snow bar heights: % of the snowiest day, but never scaled to less than 2"
    # (so a 0.2" day doesn't look like a powder day).
    top = max([2.0] + [d["snow"] for d in days])
    for d in days:
        d["bar"] = round(100 * d["snow"] / top)

    best = best_day(days, now)
    for d in days:
        d["best"] = best is not None and d["date"] == best["date"]

    current = data["current"]
    is_day = bool(current.get("is_day", 1))
    text, icon = describe(current["weather_code"])
    if icon in ("clear", "partly") and not is_day:
        icon += "-night"
    return {
        "as_of": now,
        "temp": _round(current["temperature_2m"]),
        "wind": _round(current["wind_speed_10m"]),
        "gust": _round(current.get("wind_gusts_10m")),
        "feels": _round(current.get("apparent_temperature")),
        "wind_warning": wind_warning(days[0]["gust"] if days else None),
        "best": best,
        "text": text,
        "icon": icon,
        "scene": scene(current["weather_code"], is_day),
        "snow_24h": total(now - timedelta(hours=24), now),
        "snow_7d": total(now - timedelta(days=7), now),
        "snow_next_7d": total(now, now + timedelta(days=7)),
        "days": days,
    }


def wind_note(gust) -> str:
    if gust is None:
        return ""
    if gust < 25:
        return "light wind"
    if gust < 40:
        return f"breezy, gusts {gust} mph"
    return f"windy, gusts {gust} mph"


def wind_warning(gust) -> str | None:
    """Strong gusts make the resort stop lifts ("wind holds")."""
    if gust is None or gust < 40:
        return None
    if gust >= 60:
        return f"Gusts to {gust} mph today: lift closures likely"
    return f"Gusts to {gust} mph today: lift holds possible"


def best_day(days: list[dict], now: datetime) -> dict | None:
    """Pick the best day to ski in the forecast.

    Powder first: the day with the most overnight snow (at least 1"), minus a
    penalty for strong wind and bitter cold. With no powder coming, pick the
    calmest sunny day. Today only counts before noon.
    """
    options = [d for d in days if d["date"] > now.date() or now.hour < 12]
    if not options:
        return None

    def gust(d):
        return d["gust"] if d["gust"] is not None else 0

    def powder_score(d):
        cold = 2 if (d["high"] is not None and d["high"] < 5) else 0
        return d["overnight"] * 10 - max(0, gust(d) - 25) * 0.4 - cold

    top = max(options, key=powder_score)
    if top["overnight"] >= 1:
        pick, kind = top, "powder"
        reason = f'{top["overnight"]}″ overnight'
    else:
        sunny = [d for d in options if d["icon"] in ("clear", "partly")] or options
        pick = min(sunny, key=lambda d: gust(d) + abs((d["high"] or 25) - 25) * 0.3)
        kind, reason = "calm", pick["text"].lower()
    note = wind_note(pick["gust"])
    return {
        "date": pick["date"],
        "name": "Today" if pick["date"] == now.date() else pick["date"].strftime("%A"),
        "kind": kind,
        "reason": f"{reason}, {note}" if note else reason,
    }
