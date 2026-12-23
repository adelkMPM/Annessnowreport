"""Public Discover Vail and Vail Public Library calendar feeds."""
import asyncio
import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta, timezone
from html import unescape
from html.parser import HTMLParser
from urllib.parse import urlsplit

import httpx

from app.places import MOUNTAIN

VAIL_TIME = MOUNTAIN
DAYS = 14
DISCOVER_PAGE = "https://discovervail.com/events/"
DISCOVER_FEED = "https://discovervail.com/wp-json/nsz-events/"
LIBRARY_PAGE = "https://vaillibrary.libcal.com/calendars"
LIBRARY_FEED = "https://vaillibrary.libcal.com/ical_subscribe.php"
SOURCES = {
    "vail_events": ("Discover Vail", DISCOVER_PAGE),
    "library_events": ("Vail Public Library", LIBRARY_PAGE),
}


@dataclass(frozen=True)
class Event:
    title: str
    url: str
    start: datetime
    end: datetime | None = None
    all_day: bool = False
    location: str = ""
    detail: str = ""


def vail_today() -> date:
    return datetime.now(VAIL_TIME).date()


def _text(value) -> str:
    return " ".join(unescape(value).split()) if isinstance(value, str) else ""


def _link(value, host: str) -> str:
    if isinstance(value, str):
        try:
            url = urlsplit(value)
        except ValueError:
            return ""
        if url.scheme == "https" and url.netloc == host:
            return value
    return ""


def _clean_end(start: datetime, end: datetime | None) -> datetime | None:
    return end if end and end > start else None


def _discover_row(row: dict) -> Event | None:
    if not isinstance(row, dict):
        return None
    title = _text(row.get("title"))
    link = _link(row.get("permalink"), "discovervail.com")
    if not title or not link:
        return None
    try:
        start = datetime.fromisoformat(row["start_time"]).replace(tzinfo=VAIL_TIME)
        end_value = row.get("end_time")
        end = datetime.fromisoformat(end_value).replace(tzinfo=VAIL_TIME) if end_value else None
    except (KeyError, TypeError, ValueError):
        return None
    return Event(title, link, start, _clean_end(start, end), str(row.get("all_day")) == "1",
                 detail=_text(row.get("label")))


class _DiscoverBusyDay(HTMLParser):
    """Read date-filtered public calendar cards on dates that exceed the JSON feed limit."""

    def __init__(self, day: date):
        super().__init__()
        self.day = day
        self.events: list[Event] = []
        self.times: list[str] = []
        self.title: list[str] = []
        self.href = ""
        self.reading_title = False
        self.time_depth = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = (attrs.get("class") or "").split()
        if "event-card" in classes:
            self.times = []
            self.href = ""
        if tag == "div":
            if self.time_depth or "date-range" in classes:
                self.time_depth += 1
        elif tag == "a":
            self.href = attrs.get("href") or ""
        elif tag == "h3":
            self.title = []
            self.reading_title = True

    def handle_data(self, data):
        if self.time_depth:
            self.times.append(data)
        if self.reading_title:
            self.title.append(data)

    def handle_endtag(self, tag):
        if tag == "div" and self.time_depth:
            self.time_depth -= 1
        if tag != "h3" or not self.reading_title:
            return
        self.reading_title = False
        title = _text(" ".join(self.title))
        url = _link(self.href, "discovervail.com")
        if not title or not url:
            return
        display, _, detail = _text(" ".join(self.times)).partition("|")
        times = re.findall(r"\d{1,2}:\d{2}\s*(?:am|pm)", display, re.IGNORECASE)
        try:
            clocks = [datetime.strptime(re.sub(r"\s+", "", value.upper()), "%I:%M%p").time() for value in times[:2]]
        except ValueError:
            return
        start = datetime.combine(self.day, clocks[0] if clocks else time.min, VAIL_TIME)
        end = datetime.combine(self.day, clocks[-1], VAIL_TIME) if len(clocks) == 2 else None
        if end and end < start:
            end += timedelta(days=1)
        self.events.append(Event(title, url, start, _clean_end(start, end), not clocks, detail=_text(detail)))


async def fetch_discover(client: httpx.AsyncClient) -> list[Event]:
    """The JSON feed returns at most ten entries. Split busy ranges into smaller requests."""
    today = vail_today()
    slots = asyncio.Semaphore(4)

    async def request(kind: str, start: date, end: date):
        async with slots:
            response = await client.get(DISCOVER_FEED + kind + "/",
                                        params={"start_date": start.isoformat(), "end_date": end.isoformat()},
                                        timeout=3.5)
            response.raise_for_status()
            return response.json()

    async def fetch(start: date, end: date) -> list[Event]:
        rows = await request("json", start, end)
        if not isinstance(rows, list):
            raise ValueError("Discover Vail returned an unexpected calendar response")
        if len(rows) >= 10:
            if (end - start).days > 1:
                half = start + (end - start) // 2
                async with asyncio.TaskGroup() as group:
                    left = group.create_task(fetch(start, half))
                    right = group.create_task(fetch(half, end))
                return left.result() + right.result()
            markup = await request("calendar", start, end)
            if not isinstance(markup, str):
                raise ValueError("Discover Vail returned invalid calendar markup")
            parser = _DiscoverBusyDay(start)
            parser.feed(markup)
            if len(parser.events) >= len(rows):
                return parser.events
        return [event for row in rows if (event := _discover_row(row)) is not None]

    async with asyncio.timeout(5):
        # Include tomorrow's last visible day so a cached feed still covers a midnight rollover.
        # Busy weeks always overflow one request, so start with four short ranges.
        cuts = [today + timedelta(days=(DAYS + 1) * part // 4) for part in range(5)]
        async with asyncio.TaskGroup() as group:
            parts = [group.create_task(fetch(start, end)) for start, end in zip(cuts, cuts[1:])]
        return [event for part in parts for event in part.result()]


def _ical_text(value: str) -> str:
    return _text(re.sub(r"\\([\\,;nN])", lambda match: " " if match[1].lower() == "n" else match[1], value))


def _ical_date(value: str) -> datetime:
    if len(value) == 8:
        return datetime.strptime(value, "%Y%m%d").replace(tzinfo=VAIL_TIME)
    if value.endswith("Z"):
        return datetime.strptime(value, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc).astimezone(VAIL_TIME)
    return datetime.strptime(value, "%Y%m%dT%H%M%S").replace(tzinfo=VAIL_TIME)


def library_calendar(text: str) -> list[Event]:
    if not text.lstrip().startswith("BEGIN:VCALENDAR"):
        raise ValueError("Vail Public Library returned invalid calendar data")
    lines = re.sub(r"\r?\n[ \t]", "", text).splitlines()
    rows = []
    current: dict[str, str] | None = None
    for line in lines:
        if line == "BEGIN:VEVENT":
            current = {}
        elif line == "END:VEVENT" and current is not None:
            rows.append(current)
            current = None
        elif current is not None:
            prop, sep, value = line.partition(":")
            name = prop.split(";", 1)[0]
            if sep and name in {"SUMMARY", "LOCATION", "URL", "DTSTART", "DTEND", "STATUS", "CATEGORIES"}:
                current[name] = value

    result = []
    for row in rows:
        title = _ical_text(row.get("SUMMARY", ""))
        location = _ical_text(row.get("LOCATION", ""))
        categories = _ical_text(row.get("CATEGORIES", "")).casefold()
        url = _link(row.get("URL"), "vaillibrary.libcal.com")
        if (not title or not url or not row.get("DTSTART") or row.get("STATUS") == "CANCELLED"
                or (not location and ("virtual" in categories or title.casefold().startswith("virtual ")))):
            continue
        try:
            start = _ical_date(row["DTSTART"])
            end = _ical_date(row["DTEND"]) if row.get("DTEND") else None
        except ValueError:
            continue
        venue = "Vail Public Library"
        if location and location.casefold() != venue.casefold():
            venue += " · " + location
        result.append(Event(title, url, start, _clean_end(start, end), len(row["DTSTART"]) == 8, venue))
    return result


async def fetch_library(client: httpx.AsyncClient) -> list[Event]:
    response = await client.get(LIBRARY_FEED, params={"src": "p", "cid": 22777}, timeout=3.5)
    response.raise_for_status()
    return library_calendar(response.text)


def _dedup_title(title: str) -> str:
    words = re.findall(r"[a-z0-9]+", unicodedata.normalize("NFKD", title.casefold()).encode("ascii", "ignore").decode())
    return " ".join(sorted(word[:-1] if word.endswith("s") and len(word) > 4 else word for word in words))


def _clock(value: datetime) -> str:
    return value.strftime("%I:%M %p").lstrip("0")


def _event_time(event: Event, day: date) -> str:
    if event.all_day:
        return "All day"
    if event.start.date() < day:
        return "Continues" + (f" until {_clock(event.end)}" if event.end and event.end.date() == day else "")
    return _clock(event.start) + (f"–{_clock(event.end)}" if event.end and event.end.date() == day else "")


def calendar(today: date, discover: list[Event], library: list[Event]) -> list[dict]:
    days = [today + timedelta(days=offset) for offset in range(DAYS)]
    agenda = defaultdict(dict)
    # Prefer the town listing for overlapping events; keep a library venue if supplied.
    for event in (*discover, *library):
        last_day = event.start.date()
        if event.end:
            last_day = (event.end - timedelta(microseconds=1)).date()
        for day in days:
            if not event.start.date() <= day <= last_day:
                continue
            key = (_dedup_title(event.title), event.start.time(), event.all_day)
            previous = agenda[day].get(key)
            if previous is None:
                agenda[day][key] = event
            elif not previous.location and event.location:
                agenda[day][key] = replace(previous, location=event.location)

    result = []
    for day in days:
        entries = sorted(agenda[day].values(), key=lambda event: (
            not event.all_day, event.start.time(), event.title.casefold()
        ))
        result.append({
            "id": day.isoformat(),
            "date": day,
            "weekday": day.strftime("%a"),
            "label": f"{day:%a, %b} {day.day}",
            "today": day == today,
            "entries": [{"event": event, "time": _event_time(event, day)} for event in entries],
        })
    return result
