"""Forecasts from Open-Meteo (free, no key)."""
from datetime import date, datetime, time, timedelta

import asyncio
import logging
import time as _time

import httpx

from app import nws
from app.places import Place

log = logging.getLogger("snow")
from app.resort_reports import VailConditions, VailForecastDay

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
          "storm": "storm", "wind": "cloudy"}


def describe(code) -> tuple[str, str]:
    try:
        return WEATHER_CODES.get(int(code), ("—", "cloudy"))
    except (TypeError, ValueError):
        return ("—", "cloudy")


def scene(code, is_day=True) -> dict:
    """The page background for the current weather: {'name': 'snow', 'night': False}."""
    return {"name": SCENES[describe(code)[1]], "night": not is_day}


def vail_icon(description: str) -> str:
    text = description.lower()
    if "thunder" in text:
        return "storm"
    if "sleet" in text or "freezing rain" in text or ("rain" in text and "snow" in text):
        return "sleet"
    if "blizzard" in text or ("heavy" in text and "snow" in text):
        return "heavy-snow"
    if "snow" in text or "flurr" in text:
        return "snow"
    if "rain" in text or "drizzle" in text:
        return "rain"
    if "fog" in text:
        return "fog"
    if "partly cloudy" in text or "partly sunny" in text or "mostly clear" in text or "mostly sunny" in text:
        return "partly"
    if text.strip() == "windy":
        return "wind"
    if text in ("clear", "sunny", "fair"):
        return "clear"
    return "cloudy"


def vail_header(forecast: dict | None, resort: VailConditions | None, now: datetime) -> dict | None:
    if not resort or not resort.is_recent(now):
        if not forecast:
            return None
        name = "National Weather Service" if forecast.get("source") == "nws" else "Open-Meteo"
        return {**forecast, "source": f"{name} estimate"}
    icon = vail_icon(resort.text)
    # Vail's weather feed doesn't include a day/night flag or sunrise and sunset.
    night = forecast["scene"]["night"] if forecast else not 7 <= now.hour < 17
    return {
        "as_of": resort.as_of, "text": resort.text, "temp": resort.temp, "wind": resort.wind,
        "wind_direction": resort.wind_direction, "feels": None, "gust": None,
        "icon": f"{icon}-night" if night and icon in ("clear", "partly") else icon,
        "scene": {"name": SCENES[icon], "night": night}, "source": "Vail Mountain",
    }


def vail_days(forecast: tuple[VailForecastDay, ...], today: date, model_days: list[dict]) -> list[dict]:
    estimates = {day["date"]: day for day in model_days if day["has_snowfall"]}
    days = []
    for day in forecast:
        if not today <= day.day < today + timedelta(days=7):
            continue
        estimate = estimates.get(day.day, {})
        days.append({
            "name": "Today" if day.day == today else day.day.strftime("%a"),
            "label": f"{day.day:%b} {day.day.day}", "text": day.text, "icon": vail_icon(day.text),
            "high": day.high, "low": day.low, "wind": day.wind,
            "snow": estimate.get("snow"), "bar": estimate.get("bar"),
        })
    return days


def _round(value, digits=0):
    if value is None:
        return None
    return round(value, digits) if digits else int(round(value))


def _base_depth_inches(data: dict) -> int | None:
    value = data["current"].get("snow_depth")
    unit = data.get("current_units", {}).get("snow_depth")
    # Open-Meteo returns feet when precipitation_unit=inch and meters for metric requests.
    factor = {"ft": 12, "m": 1 / .0254}.get(unit)
    return _round(value * factor) if value is not None and factor is not None else None

# When Open-Meteo says "too many requests" (HTTP 429), leave it alone for a while
# and use the National Weather Service instead.
OPEN_METEO_PAUSE = 30 * 60
_open_meteo_paused_until = 0.0


def _note_open_meteo_refusal(exc: Exception) -> None:
    global _open_meteo_paused_until
    if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 429:
        try:
            wait = max(OPEN_METEO_PAUSE, int(exc.response.headers.get("retry-after", 0)))
        except ValueError:
            wait = OPEN_METEO_PAUSE
        _open_meteo_paused_until = _time.monotonic() + wait


async def fetch_open_meteo(client: httpx.AsyncClient, places) -> dict:
    """Forecasts for every place in ONE request (Open-Meteo accepts lists of
    coordinates), so the site asks 1 time instead of once per ski area."""
    places = list(places)
    params = {
        "latitude": ",".join(str(p.lat) for p in places),
        "longitude": ",".join(str(p.lon) for p in places),
        "elevation": ",".join(str(p.elevation_m) for p in places),
        "current": "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,is_day,snow_depth",
        "hourly": "snowfall,temperature_2m,wind_gusts_10m",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,"
                 "precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,"
                 "sunrise,sunset,daylight_duration",
        "past_days": 7,
        "forecast_days": 7,
        "timezone": "America/Denver",
        "temperature_unit": "fahrenheit",
        "precipitation_unit": "inch",
        "wind_speed_unit": "mph",
    }
    r = await client.get(OPEN_METEO, params=params)
    r.raise_for_status()
    data = r.json()
    if isinstance(data, dict):  # one place comes back as a single answer, several as a list
        data = [data]
    if len(data) != len(places):
        raise ValueError("Open-Meteo returned the wrong number of forecasts")
    return {p.key: d for p, d in zip(places, data)}


async def fetch_forecasts(client: httpx.AsyncClient, places) -> dict:
    """{place key: forecast}. Open-Meteo first; if it refuses or fails, the
    National Weather Service for each place (places it can't answer are left out)."""
    places = list(places)
    if _time.monotonic() >= _open_meteo_paused_until:
        try:
            return await fetch_open_meteo(client, places)
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            _note_open_meteo_refusal(exc)
            reason = f"HTTP {exc.response.status_code}" if isinstance(exc, httpx.HTTPStatusError) else type(exc).__name__
            log.warning("Open-Meteo forecasts failed (%s); using the National Weather Service", reason)
    found = await asyncio.gather(*(nws.fetch_nws(client, p) for p in places), return_exceptions=True)
    out = {}
    for p, result in zip(places, found):
        if isinstance(result, Exception):
            log.warning("NWS forecast for %s failed: %s", p.name, type(result).__name__)
        else:
            out[p.key] = result
    if not out:
        raise RuntimeError("no forecast source answered")
    return out


def summarize(data: dict) -> dict:
    """Turn Open-Meteo's answer into what the page shows. Pure calculation."""
    now = datetime.fromisoformat(data["current"]["time"])
    times = [datetime.fromisoformat(t) for t in data["hourly"]["time"]]
    snow = data["hourly"]["snowfall"]

    def readings(start: datetime, end: datetime) -> list:
        return [value for t, value in zip(times, snow) if start < t <= end]

    def total(start: datetime, end: datetime) -> float:
        return round(sum(value or 0 for value in readings(start, end)), 1)

    daily = data["daily"]
    today = now.date()
    days = []
    for i, d in enumerate(daily["time"]):
        day = date.fromisoformat(d)
        if day < today:
            continue
        text, icon = describe(daily["weather_code"][i])
        snowfall = daily["snowfall_sum"][i]
        days.append({
            "date": day,
            "name": "Today" if day == today else day.strftime("%a"),
            "label": f"{day:%b} {day.day}",
            "text": text,
            "icon": icon,
            "high": _round(daily["temperature_2m_max"][i]),
            "low": _round(daily["temperature_2m_min"][i]),
            "snow": _round(snowfall or 0, 1),
            "has_snowfall": snowfall is not None,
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

    current = data["current"]
    past_day = readings(now - timedelta(days=1), now)
    past_snow = readings(now - timedelta(days=7), now)
    day_complete = len(past_day) == 24 and all(value is not None for value in past_day)
    snow_24h = round(sum(value or 0 for value in past_day), 1)
    is_day = bool(current.get("is_day", 1))
    text, icon = describe(current["weather_code"])
    if icon in ("clear", "partly") and not is_day:
        icon += "-night"
    return {
        "as_of": now,
        "source": data.get("source", "open-meteo"),
        "temp": _round(current["temperature_2m"]),
        "wind": _round(current["wind_speed_10m"]),
        "gust": _round(current.get("wind_gusts_10m")),
        "feels": _round(current.get("apparent_temperature")),
        "wind_warning": wind_warning(days[0]["gust"] if days else None),
        "text": text,
        "icon": icon,
        "scene": scene(current["weather_code"], is_day),
        "snow_24h": snow_24h,
        "snow_24h_complete": day_complete,
        "snow_7d": round(sum(s or 0 for s in past_snow), 1),
        "snow_7d_complete": len(past_snow) == 7 * 24 and all(s is not None for s in past_snow),
        "base_depth": _base_depth_inches(data),
        "snow_next_7d": total(now, now + timedelta(days=7)),
        "days": days,
        "sun": sun_times(data.get("daily", {}), now.date()),
        "hours": next_hours(data.get("hourly", {}), now),
    }


def comparison_periods(places: list[dict]) -> list[dict]:
    """Build comparable calendar-day windows from the same Mountain Time forecast date."""
    dates = [item["w"]["as_of"].date() for item in places if item["w"]]
    if not dates:
        return []

    today = max(dates)
    tomorrow = today + timedelta(days=1)
    saturday = today + timedelta(days=(5 - today.weekday()) % 7)
    weekend = [today] if today.weekday() == 6 else [saturday, saturday + timedelta(days=1)]
    windows = [("today", "Today", [today]), ("tomorrow", "Tomorrow", [tomorrow]),
               ("weekend", "Weekend", weekend)]
    periods = []
    for key, label, dates in windows:
        rows = [_comparison_row(item, dates) for item in places]
        date_labels = " – ".join(day.strftime("%a, %b ") + str(day.day) for day in dates)
        periods.append({"key": key, "label": label, "dates": date_labels, "rows": rows})

    values = [row["snow"] for period in periods for row in period["rows"] if row["snow"] is not None]
    scale = max([2.0, *values])
    for period in periods:
        highest = max((row["snow"] or 0 for row in period["rows"]), default=0)
        for row in period["rows"]:
            row["bar"] = round(100 * (row["snow"] or 0) / scale)
            row["lead"] = highest > 0 and row["snow"] == highest
    return periods


def _comparison_row(item: dict, dates: list[date]) -> dict:
    summary = item["w"] or {}
    by_date = {day["date"]: day for day in summary.get("days", [])}
    days = [by_date.get(day, {}) for day in dates]

    def extreme(key, choose):
        values = [day.get(key) for day in days]
        return choose(values) if all(value is not None for value in values) else None

    return {
        "key": item["place"].key,
        "name": item["place"].name,
        "report_url": item["place"].snow_report_url,
        "snow": round(sum(day["snow"] for day in days), 1) if all(day.get("has_snowfall") for day in days) else None,
        "high": extreme("high", max),
        "low": extreme("low", min),
        "gust": extreme("gust", max),
        "base": summary.get("base_depth"),
        "estimated_24h": summary["snow_24h"] if summary.get("snow_24h_complete") else None,
        "past_snow": summary["snow_7d"] if summary.get("snow_7d_complete") else None,
    }


def _clock(t: datetime) -> str:
    return t.strftime("%I:%M %p").lstrip("0")


def sun_times(daily: dict, today: date) -> dict | None:
    """Sunrise, sunset and hours of daylight for today."""
    try:
        i = daily["time"].index(today.isoformat())
        rise = datetime.fromisoformat(daily["sunrise"][i])
        sets = datetime.fromisoformat(daily["sunset"][i])
    except (KeyError, ValueError, IndexError, TypeError):
        return None
    minutes = int((sets - rise).total_seconds() // 60)
    return {"rise": _clock(rise), "set": _clock(sets), "daylight": f"{minutes // 60} h {minutes % 60:02d} m"}


def next_hours(hourly: dict, now: datetime, count: int = 48) -> list[dict]:
    """Hour-by-hour snow, temperature and gusts, starting with the current hour."""
    start = now.replace(minute=0, second=0, microsecond=0)
    out = []
    temps = hourly.get("temperature_2m") or []
    gusts = hourly.get("wind_gusts_10m") or []
    for i, t in enumerate(hourly.get("time", [])):
        t = datetime.fromisoformat(t)
        if t < start:
            continue
        if len(out) == count:
            break
        out.append({
            "time": t,
            "snow": round(hourly["snowfall"][i] or 0, 2),
            "temp": _round(temps[i]) if i < len(temps) else None,
            "gust": _round(gusts[i]) if i < len(gusts) else None,
        })
    return out


# ---------- forecast confidence: several weather models side by side ----------

MODELS = [  # (Open-Meteo model, who runs it, short name)
    ("gfs_seamless", "American", "GFS"),
    ("ecmwf_ifs025", "European", "ECMWF"),
    ("gem_seamless", "Canadian", "GEM"),
    ("icon_seamless", "German", "ICON"),
]


async def fetch_models(client: httpx.AsyncClient, place: Place) -> dict:
    params = {
        "latitude": place.lat,
        "longitude": place.lon,
        "elevation": place.elevation_m,
        "daily": "snowfall_sum",
        "models": ",".join(m for m, _, _ in MODELS),
        "forecast_days": 8,
        "timezone": "America/Denver",
        "precipitation_unit": "inch",
    }
    # Open-Meteo is the only source for the model comparison. While it's turning
    # us away, don't ask again: that only stretches out its limit for the main forecast too.
    if _time.monotonic() < _open_meteo_paused_until:
        raise RuntimeError("Open-Meteo is paused after a too-many-requests answer")
    try:
        r = await client.get(OPEN_METEO, params=params)
        r.raise_for_status()
    except httpx.HTTPStatusError as exc:
        _note_open_meteo_refusal(exc)
        raise
    return r.json()


def inches(x: float) -> str:
    return f"{x:.1f}" if x < 1 else f"{x:.0f}"


def agreement(totals: list[float]) -> tuple[str, str]:
    """('agree' | 'mostly' | 'disagree' | 'none', words). The spread between
    models is compared with their average: 4 to 6 inches agrees, 1 to 9 doesn't."""
    low, high = min(totals), max(totals)
    if high < 1:
        return "none", "Little or no snow in any model"
    mean = sum(totals) / len(totals)
    spread = high - low
    if spread <= max(1.0, 0.45 * mean):
        return "agree", "Models agree"
    if spread <= max(2.0, 0.8 * mean):
        return "mostly", "Models mostly agree"
    return "disagree", "Models disagree: low confidence"


def models_summary(data: dict) -> dict | None:
    """Snow totals per model for the next 3 and 7 days (starting tomorrow)."""
    daily = data.get("daily") or {}
    days = [date.fromisoformat(t) for t in daily.get("time", [])]
    if len(days) < 4:
        return None
    windows = []
    for n in (3, 7):
        idx = range(1, min(n, len(days) - 1) + 1)
        models = []
        for key, who, short in MODELS:
            vals = daily.get(f"snowfall_sum_{key}")
            if not vals or any(vals[i] is None for i in idx):
                continue
            models.append({"who": who, "short": short, "total": round(sum(vals[i] for i in idx), 1)})
        if len(models) < 2:
            continue
        totals = [m["total"] for m in models]
        top = max(max(totals), 1.0)
        for m in models:
            m["bar"] = round(100 * m["total"] / top)
            m["text"] = inches(m["total"])
        level, words = agreement(totals)
        low, high = inches(min(totals)), inches(max(totals))
        windows.append({
            "label": f"Next {n} days",
            "span": f"{days[idx[0]]:%a}–{days[idx[-1]]:%a}",
            "range": low if low == high else f"{low}–{high}",
            "level": level,
            "words": words,
            "models": models,
        })
    return {"windows": windows} if windows else None



def wind_warning(gust) -> str | None:
    """Strong gusts make the resort stop lifts ("wind holds")."""
    if gust is None or gust < 40:
        return None
    if gust >= 60:
        return f"Gusts to {gust} mph today: lift closures likely"
    return f"Gusts to {gust} mph today: lift holds possible"


def snow_window(hours: list[dict], span: int = 6) -> str | None:
    """When the most snow falls: the snowiest `span`-hour stretch, e.g.
    "Wed 2 AM–8 AM". None if less than 1/2 inch falls in any such stretch."""
    best, best_i = 0.0, None
    for i in range(0, max(1, len(hours) - span + 1)):
        amount = sum(h["snow"] for h in hours[i:i + span])
        if amount > best:
            best, best_i = amount, i
    if best_i is None or best < 0.5:
        return None
    start = hours[best_i]["time"]
    end = hours[min(best_i + span, len(hours)) - 1]["time"].replace(minute=0)
    end_hour = (end.hour + 1) % 24

    def clock(h):
        return f"{h % 12 or 12} {'AM' if h < 12 else 'PM'}"
    return f"{start:%a} {clock(start.hour)}–{clock(end_hour)}"
