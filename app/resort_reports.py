"""Pull weather and 24-hour measurements from public resort reports."""
from dataclasses import dataclass
from datetime import date, datetime, timedelta
import re
from zoneinfo import ZoneInfo

import httpx

from app.places import Place

MOUNTAIN = ZoneInfo("America/Denver")
EPIC_IDS = {"vail": 15, "beaver-creek": 3}
EPIC_WEATHER = "https://digital-gw.azmtn.com/uiservice/api/v1/resorts/{}/weather"
COPPER_REPORT = "https://api.coppercolorado.com/api/v1/dor/agent-friendly/snow-reports"
ASPEN_REPORT = "https://www.aspensnowmass.com/AspenSnowmass/SnowReport/Feed"
REPORT_SOURCES = (*EPIC_IDS, "copper", "aspen-mountain")

COPPER_DATE = re.compile(r"^Published Date:\s*(\d{4}-\d{2}-\d{2})\b", re.M)
COPPER_SNOW = re.compile(r"^24 Hour Total:[ \t]*(\d+(?:\.\d+)?)[ \t]+inch(?:es)?[ \t]*\r?$", re.M)


@dataclass(frozen=True)
class ResortReport:
    reported_on: date
    inches: str
    season_inches: float | None = None
    seven_day_inches: float | None = None   # Vail/Beaver Creek only: reported new snow, last 7 days
    base_inches: float | None = None        # mid-mountain snow depth
    conditions: str | None = None           # e.g. "Snow Groomed"

    @property
    def date_label(self) -> str:
        return f"{self.reported_on:%b} {self.reported_on.day}"

    def is_recent(self, today: date) -> bool:
        return today - timedelta(days=1) <= self.reported_on <= today


@dataclass(frozen=True)
class VailConditions:
    as_of: datetime
    text: str
    temp: int
    wind: int | None
    wind_direction: str

    def is_recent(self, now: datetime) -> bool:
        age = now - self.as_of
        return -timedelta(minutes=5) <= age <= timedelta(minutes=90)


@dataclass(frozen=True)
class VailForecastDay:
    day: date
    text: str
    high: int | None
    low: int | None
    wind: int | None


@dataclass(frozen=True)
class VailFeed:
    snow: ResortReport | None
    current: VailConditions | None
    forecast: tuple[VailForecastDay, ...] = ()


def whole_number(value) -> int | None:
    try:
        return round(float(value))
    except (TypeError, ValueError, OverflowError):
        return None


def parse_vail_conditions(data: dict) -> VailConditions:
    current = data["mainLocation"]["currentWeather"]
    text = current["weatherShortDescription"].strip()
    if not text:
        raise ValueError("Vail weather has no condition description")
    stamp = datetime.fromisoformat(current["date"])
    if stamp.tzinfo is None:
        raise ValueError("Vail weather has no time zone")
    direction = (current.get("wind") or "").strip().upper()
    wind = whole_number(current.get("windSpeed"))
    return VailConditions(stamp.astimezone(MOUNTAIN), text, round(float(current["currentTempStandard"])), wind, direction)


def parse_vail_forecast(data: dict) -> tuple[VailForecastDay, ...]:
    try:
        rows = data["mainLocation"]["dailyForecast"]
    except (KeyError, TypeError):
        return ()
    if not isinstance(rows, list):
        return ()
    days = {}
    for row in rows:
        try:
            stamp = datetime.fromisoformat(row["date"])
            text = row["weatherShortDescription"].strip()
        except (AttributeError, KeyError, TypeError, ValueError):
            continue
        if not text:
            continue
        day = stamp.astimezone(MOUNTAIN).date() if stamp.tzinfo else stamp.date()
        days[day] = VailForecastDay(day, text, whole_number(row.get("highTempStandard")),
                                   whole_number(row.get("lowTempStandard")), whole_number(row.get("windSpeed")))
    return tuple(days[day] for day in sorted(days))


def parse_vail_feed(data: dict) -> VailFeed:
    try:
        current = parse_vail_conditions(data)
    except (AttributeError, KeyError, TypeError, ValueError, OverflowError):
        current = None
    try:
        snow = parse_epic(data)
    except (KeyError, TypeError, ValueError):
        snow = None
    forecast = parse_vail_forecast(data)
    if current is None and snow is None and not forecast:
        raise ValueError("Vail feed has no usable weather or snow report")
    return VailFeed(snow, current, forecast)


def parse_epic(data: dict) -> ResortReport:
    report = data["snowReport"]
    reading = report["newSnowReadings"]["twentyFourHours"]["snowReading"]
    amount = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*in\s*", reading, re.I)
    if amount is None:
        raise ValueError("Epic report has no numeric 24-hour snowfall")
    timestamp = datetime.fromisoformat(report["reportDateTimeAsDate"])
    if timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=MOUNTAIN)
    conditions = report.get("snowConditions")
    conditions = conditions.strip() if isinstance(conditions, str) and conditions.strip() else None
    return ResortReport(
        timestamp.astimezone(MOUNTAIN).date(), inches=amount[1],
        season_inches=_reading(report.get("seasonSnowfall")),
        seven_day_inches=_reading((report.get("newSnowReadings") or {}).get("sevenDays")),
        base_inches=_reading((report.get("baseSnowReadings") or {}).get("midMountain")),
        conditions=conditions,
    )


def _reading(block) -> float | None:
    """{"snowReading": "15in"} -> 15.0; anything else -> None."""
    text = block.get("snowReading") if isinstance(block, dict) else None
    amount = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*in\s*", text, re.I) if isinstance(text, str) else None
    return float(amount[1]) if amount else None


def parse_copper(text: str) -> ResortReport:
    published, amount = COPPER_DATE.search(text), COPPER_SNOW.search(text)
    if published is None or amount is None:
        raise ValueError("Copper report has no dated 24-hour snowfall")
    base = re.search(r"^Base Depth:[ \t]*(\d+(?:\.\d+)?)\b", text, re.M)
    week = re.search(r"^7 Day Total:[ \t]*(\d+(?:\.\d+)?)[ \t]+inch", text, re.M)
    return ResortReport(date.fromisoformat(published[1]), inches=amount[1],
                        base_inches=float(base[1]) if base else None,
                        seven_day_inches=float(week[1]) if week else None)


def parse_aspen(data: dict) -> ResortReport:
    amount = str(data["snow24Hours"]["inches"]).strip()
    if not re.fullmatch(r"\d+(?:\.\d+)?", amount):
        raise ValueError("Aspen Mountain report has no numeric 24-hour snowfall")
    published = datetime.strptime(data["lastUpdated"], "%I:%M %p %b %d, %Y").date()
    return ResortReport(published, inches=amount,
                        base_inches=_number((data.get("snowBase") or {}).get("inches")),
                        seven_day_inches=_number((data.get("snow7Days") or {}).get("inches")))


def _number(value) -> float | None:
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


async def fetch_epic(client: httpx.AsyncClient, key: str) -> dict:
    response = await client.get(EPIC_WEATHER.format(EPIC_IDS[key]), timeout=8)
    response.raise_for_status()
    return response.json()


async def fetch_vail(client: httpx.AsyncClient) -> VailFeed:
    return parse_vail_feed(await fetch_epic(client, "vail"))


async def fetch_report(client: httpx.AsyncClient, place: Place) -> ResortReport:
    if place.key in EPIC_IDS:
        return parse_epic(await fetch_epic(client, place.key))
    if place.key == "copper":
        response = await client.get(COPPER_REPORT, timeout=5)
        response.raise_for_status()
        return parse_copper(response.text)
    if place.key == "aspen-mountain":
        response = await client.get(ASPEN_REPORT, params={"mountain": "AspenMountain"}, timeout=5)
        response.raise_for_status()
        return parse_aspen(response.json())
    raise ValueError(f"No resort report configured for {place.key}")
