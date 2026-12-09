"""Pull 24-hour measurements from the resorts' public reports."""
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
REPORT_SOURCES = (*EPIC_IDS, "copper", "ski-cooper")

COPPER_DATE = re.compile(r"^Published Date:\s*(\d{4}-\d{2}-\d{2})\b", re.M)
COPPER_SNOW = re.compile(r"^24 Hour Total:[ \t]*(\d+(?:\.\d+)?)[ \t]+inch(?:es)?[ \t]*\r?$", re.M)
COOPER_IMAGE = re.compile(
    r"""\bsrc=["'](https://www\.skicooper\.com/wp-content/uploads/\d{4}/\d{2}/"""
    r"""SNOW_CONDITIONS_(\d{4}-\d{2}-\d{2})(?:-\d+)?\.jpg)["']""",
    re.I,
)


@dataclass(frozen=True)
class ResortReport:
    reported_on: date
    inches: str | None = None
    image_url: str | None = None

    @property
    def date_label(self) -> str:
        return f"{self.reported_on:%b} {self.reported_on.day}"

    def is_recent(self, today: date) -> bool:
        return today - timedelta(days=1) <= self.reported_on <= today


def parse_epic(data: dict) -> ResortReport:
    report = data["snowReport"]
    reading = report["newSnowReadings"]["twentyFourHours"]["snowReading"]
    amount = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*in\s*", reading, re.I)
    if amount is None:
        raise ValueError("Epic report has no numeric 24-hour snowfall")
    timestamp = datetime.fromisoformat(report["reportDateTimeAsDate"])
    if timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=MOUNTAIN)
    return ResortReport(timestamp.astimezone(MOUNTAIN).date(), inches=amount[1])


def parse_copper(text: str) -> ResortReport:
    published, amount = COPPER_DATE.search(text), COPPER_SNOW.search(text)
    if published is None or amount is None:
        raise ValueError("Copper report has no dated 24-hour snowfall")
    return ResortReport(date.fromisoformat(published[1]), inches=amount[1])


def parse_cooper(html: str) -> ResortReport:
    images = COOPER_IMAGE.findall(html)
    if not images:
        raise ValueError("Ski Cooper report has no dated snow report image")
    image_url, date_text = max(images, key=lambda image: image[1])
    return ResortReport(date.fromisoformat(date_text), image_url=image_url)


async def fetch_report(client: httpx.AsyncClient, place: Place) -> ResortReport:
    if place.key in EPIC_IDS:
        response = await client.get(EPIC_WEATHER.format(EPIC_IDS[place.key]), timeout=5)
        response.raise_for_status()
        return parse_epic(response.json())
    if place.key == "copper":
        response = await client.get(COPPER_REPORT, timeout=5)
        response.raise_for_status()
        return parse_copper(response.text)
    if place.key == "ski-cooper":
        response = await client.get(place.snow_report_url, timeout=5, follow_redirects=True)
        response.raise_for_status()
        return parse_cooper(response.text)
    raise ValueError(f"No resort report configured for {place.key}")
