"""Forecasts: Open-Meteo for numbers (free, no key) and the National Weather
Service for the written forecast."""
from datetime import date, datetime, timedelta

import httpx

from app.places import Place

OPEN_METEO = "https://api.open-meteo.com/v1/forecast"
NWS_POINT = "https://api.weather.gov/points/{lat:.4f},{lon:.4f}"

# Weather codes used by Open-Meteo (WMO standard) -> (words, picture)
WEATHER_CODES = {
    0: ("Clear", "☀️"), 1: ("Mostly clear", "🌤️"), 2: ("Partly cloudy", "⛅"),
    3: ("Cloudy", "☁️"), 45: ("Fog", "🌫️"), 48: ("Freezing fog", "🌫️"),
    51: ("Light drizzle", "🌦️"), 53: ("Drizzle", "🌦️"), 55: ("Heavy drizzle", "🌧️"),
    56: ("Freezing drizzle", "🌧️"), 57: ("Freezing drizzle", "🌧️"),
    61: ("Light rain", "🌧️"), 63: ("Rain", "🌧️"), 65: ("Heavy rain", "🌧️"),
    66: ("Freezing rain", "🌧️"), 67: ("Freezing rain", "🌧️"),
    71: ("Light snow", "🌨️"), 73: ("Snow", "🌨️"), 75: ("Heavy snow", "❄️"),
    77: ("Snow grains", "🌨️"), 80: ("Rain showers", "🌦️"), 81: ("Rain showers", "🌧️"),
    82: ("Heavy rain showers", "🌧️"), 85: ("Snow showers", "🌨️"),
    86: ("Heavy snow showers", "❄️"), 95: ("Thunderstorm", "⛈️"),
    96: ("Thunderstorm with hail", "⛈️"), 99: ("Thunderstorm with hail", "⛈️"),
}


def describe(code) -> tuple[str, str]:
    try:
        return WEATHER_CODES.get(int(code), ("—", "🌡️"))
    except (TypeError, ValueError):
        return ("—", "🌡️")


def _round(value, digits=0):
    if value is None:
        return None
    return round(value, digits) if digits else int(round(value))


async def fetch_open_meteo(client: httpx.AsyncClient, place: Place) -> dict:
    params = {
        "latitude": place.lat,
        "longitude": place.lon,
        "elevation": place.elevation_m,
        "current": "temperature_2m,weather_code,wind_speed_10m",
        "hourly": "snowfall",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,"
                 "precipitation_probability_max,wind_speed_10m_max",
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
            "name": "Today" if day == today else day.strftime("%a"),
            "label": f"{day:%b} {day.day}",
            "text": text,
            "icon": icon,
            "high": _round(daily["temperature_2m_max"][i]),
            "low": _round(daily["temperature_2m_min"][i]),
            "snow": _round(daily["snowfall_sum"][i] or 0, 1),
            "chance": daily["precipitation_probability_max"][i],
            "wind": _round(daily["wind_speed_10m_max"][i]),
        })

    text, icon = describe(data["current"]["weather_code"])
    return {
        "as_of": now,
        "temp": _round(data["current"]["temperature_2m"]),
        "wind": _round(data["current"]["wind_speed_10m"]),
        "text": text,
        "icon": icon,
        "snow_24h": total(now - timedelta(hours=24), now),
        "snow_7d": total(now - timedelta(days=7), now),
        "snow_next_7d": total(now, now + timedelta(days=7)),
        "days": days,
    }


async def fetch_nws_text(client: httpx.AsyncClient, lat: float, lon: float, periods: int = 6) -> list[dict]:
    """The National Weather Service's written forecast, e.g. 'Tonight: Snow likely...'"""
    r = await client.get(NWS_POINT.format(lat=lat, lon=lon))
    r.raise_for_status()
    forecast_url = r.json()["properties"]["forecast"]
    r = await client.get(forecast_url)
    r.raise_for_status()
    return [
        {"name": p["name"], "text": p["detailedForecast"]}
        for p in r.json()["properties"]["periods"][:periods]
    ]
