"""Vail's twice-hourly camera stills and reported lift and terrain changes."""
import asyncio
import json
import logging
import re
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, time, timedelta
from html import unescape

import httpx

from app.resort_reports import MOUNTAIN

log = logging.getLogger("snow")
CAMERAS_URL = "https://www.vail.com/the-mountain/mountain-conditions/mountain-cams.aspx"
CAMERA_PLAYER = "https://player.brownrice.com"
TERRAIN_URL = "https://www.vail.com/the-mountain/mountain-conditions/terrain-and-lift-status"
STATUS_URL = "https://status.live/ski/vail"
# The service behind Vail's own mobile app. Not documented by Vail, so it may change;
# the website and status.live are tried if it fails.
APP_URL = "https://digital-gw.azmtn.com/uiservice/api/v1/resorts/15/maps"
SOURCE_NAMES = {APP_URL: "Vail’s mobile app data", TERRAIN_URL: "Vail’s website", STATUS_URL: "Status.live"}
TERRAIN_REFRESH_SECONDS = 10 * 60
# Overnight nothing changes, so check half as often. Must stay under
# MAX_TERRAIN_GAP (with room for a failed try) or "opened today" switches off.
TERRAIN_NIGHT_REFRESH_SECONDS = 20 * 60
TERRAIN_DAY_HOURS = (6, 17)  # 6 AM to 5 PM Mountain Time: checked every 10 minutes


def terrain_refresh_seconds(now: datetime | None = None) -> int:
    hour = (now or datetime.now(MOUNTAIN)).hour
    start, end = TERRAIN_DAY_HOURS
    return TERRAIN_REFRESH_SECONDS if start <= hour < end else TERRAIN_NIGHT_REFRESH_SECONDS
ACREAGE_URL = "https://www.onthesnow.com/colorado/vail/skireport"
TOTAL_ACRES = 5317  # Vail Mountain Information, skiable terrain
CAMERAS = {
    "snow-stake": ("Snow Stake Summit", "vailsnowsummit"),
    "gore-range": ("Gore Range", "vailch2"),
    "back-bowls": ("The Back Bowls", "vailch21"),
}
MAX_FRAME_BYTES = 2 * 1024 * 1024
CAMERA_REFRESH_SECONDS = 30 * 60
CAMERA_STALE_AFTER = timedelta(seconds=CAMERA_REFRESH_SECONDS, minutes=15)
RECENT_OPENING = timedelta(hours=4)
TERRAIN_TOO_OLD = timedelta(hours=3)
MAX_TERRAIN_GAP = 25 * 60  # Allow a missed check or two in the ten-minute status checks.
OPENING_LABELS = {"lifts": "Lift", "runs": "Run", "areas": "First run open"}


def time_label(stamp, now):
    clock = stamp.strftime("%I:%M %p").lstrip("0") + " MT"
    return clock if stamp.date() == now.date() else f"{stamp:%b} {stamp.day} · {clock}"


@dataclass(frozen=True)
class Snapshot:
    image: bytes
    timestamp: datetime

    @property
    def version(self):
        return int(self.timestamp.timestamp())


@dataclass(frozen=True)
class Terrain:
    lifts: dict[str, bool]
    runs: dict[str, bool]
    source: str
    areas: dict[str, bool] = field(default_factory=dict)


@dataclass
class TerrainDay:
    first_check: float
    last_check: float
    closed_all_day: dict[str, set[str]]
    has_gap: bool = False
    opened: dict[tuple[str, str], datetime] = field(default_factory=dict)

    def covers(self, midnight):
        start = (midnight - timedelta(days=1)).timestamp()
        end = midnight.timestamp()
        return (not self.has_gap and self.first_check - start <= MAX_TERRAIN_GAP
                and end - self.last_check <= MAX_TERRAIN_GAP)


def is_open(value):
    """Vail's own feed uses numbers (1 = open, 0 = closed); status.live uses words."""
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value == 1
    if isinstance(value, str):
        return value.strip().lower() in ("open", "1")
    return None


def reported_lifts(items):
    out = {}
    for name, value in items:
        status = is_open(value)
        if isinstance(name, str) and name.strip() and status is not None:
            out[name.strip()] = status
    return out


def parse_official(html):
    match = re.search(r"\bFR\.TerrainStatusFeed\s*=\s*", html)
    if not match:
        raise ValueError("No Vail terrain feed")
    data, _ = json.JSONDecoder().raw_decode(html[match.end():])
    lifts = reported_lifts((row["Name"], row["Status"]) for row in data["Lifts"])
    runs, areas = {}, {}
    for area in data["GroomingAreas"]:
        group = {trail["Name"].strip(): trail["IsOpen"] for trail in area.get("Trails", [])
                 if trail["Name"].strip() and isinstance(trail.get("IsOpen"), bool)}
        runs.update(group)
        if group and area.get("Name") and not area["Name"].lower().startswith("all "):
            areas[area["Name"]] = any(group.values())
    return validated_terrain(lifts, runs, TERRAIN_URL, areas)


def validated_terrain(lifts, runs, source, areas=None):
    # Reject partial pages or unavailable feeds instead of calling the mountain closed.
    if len(lifts) < 20 or len(runs) < 100:
        raise ValueError("Incomplete Vail terrain inventory")
    return Terrain(lifts, runs, source, areas or {})


def parse_app(data):
    """Vail's app answer: one block per trail map, each listing lifts and trails
    (the same lift appears on several maps, so they're merged by id)."""
    lifts, runs, sectors = {}, {}, {}
    for trail_map in data:
        for kind, out in (("lifts", lifts), ("trails", runs)):
            for item in trail_map.get(kind) or []:
                d = item.get("data") or {}
                name, status = d.get("name"), is_open(d.get("openingStatus"))
                if not isinstance(name, str) or not name.strip() or status is None:
                    continue
                out[d.get("id") or name] = (name.strip(), status)
                if kind == "trails" and isinstance(d.get("sector"), str) and d["sector"].strip():
                    sectors.setdefault(d["sector"].strip(), []).append(status)
    areas = {sector: any(states) for sector, states in sectors.items()}
    return validated_terrain(dict(lifts.values()), dict(runs.values()), APP_URL, areas)


def parse_status(html):
    lists = {}
    for field in ("lifts", "runs"):
        match = re.search(rf'\bdata-{field}="([^"]+)"', html)
        if not match:
            raise ValueError(f"No Vail {field} inventory")
        lists[field] = reported_lifts(json.loads(unescape(match[1])).items())
    return validated_terrain(lists["lifts"], lists["runs"], STATUS_URL)


def parse_acreage(html, now):
    report = re.search(r"Snow Report Last Updated:\s*([A-Za-z]{3})\s+(\d{1,2})\b", html)
    acres = re.search(r">Acres Open</div>\s*<div\b[^>]*>\s*<span\b[^>]*>([\d,]+)</span>", html)
    if not report or not acres:
        raise ValueError("No dated open acreage")
    if not any((now - timedelta(days=days)).strftime("%b %d") == f"{report[1]} {int(report[2]):02d}"
               for days in (0, 1)):
        raise ValueError("Open acreage is out of date")
    count = int(acres[1].replace(",", ""))
    if not 0 <= count <= TOTAL_ACRES:
        raise ValueError("Open acreage is out of range")
    return count


class MountainReport:
    def __init__(self):
        self.frames = {key: deque(maxlen=2) for key in CAMERAS}
        self.terrain = None
        self.terrain_checked = None
        self.acres = None
        self.acres_checked = None
        self.terrain_days = {}

    async def fetch_camera(self, client, key):
        stream = CAMERAS[key][1]
        async with client.stream("GET", f"{CAMERA_PLAYER}/snapshot/{stream}", timeout=8) as response:
            response.raise_for_status()
            if not response.headers.get("content-type", "").lower().startswith("image/jpeg"):
                raise ValueError("Camera did not return a JPEG")
            data = bytearray()
            async for chunk in response.aiter_bytes():
                data.extend(chunk)
                if len(data) > MAX_FRAME_BYTES:
                    raise ValueError("Camera snapshot is too large")
        image = bytes(data)
        if not image.startswith(b"\xff\xd8") or not image.endswith(b"\xff\xd9"):
            raise ValueError("Incomplete camera snapshot")
        frames = self.frames[key]
        if not frames or frames[0].image != image:
            frames.appendleft(Snapshot(image, datetime.now(MOUNTAIN)))

    def previous_terrain_day(self, source, today):
        yesterday = today - timedelta(days=1)
        record = self.terrain_days.get((source, yesterday))
        midnight = datetime.combine(today, time.min, MOUNTAIN)
        return record if record and record.covers(midnight) else None

    def record_terrain(self, reading, now):
        now = now.astimezone(MOUNTAIN)
        checked = now.timestamp()
        if self.terrain_checked and checked < self.terrain_checked.timestamp():
            return
        today = now.date()
        yesterday = today - timedelta(days=1)
        self.terrain_days = {key: record for key, record in self.terrain_days.items() if key[1] >= yesterday}
        key = (reading.source, today)
        closed_now = {
            kind: {name for name, status in getattr(reading, kind).items() if status is False}
            for kind in OPENING_LABELS
        }
        record = self.terrain_days.get(key)
        if record is None:
            record = self.terrain_days[key] = TerrainDay(checked, checked, closed_now)
        else:
            record.has_gap |= checked - record.last_check > MAX_TERRAIN_GAP
            record.last_check = checked
            for kind, closed in closed_now.items():
                record.closed_all_day[kind].intersection_update(closed)

        previous = self.previous_terrain_day(reading.source, today)
        if previous:
            for kind, names in previous.closed_all_day.items():
                current = getattr(reading, kind)
                for name in names:
                    if current.get(name) is True:
                        record.opened.setdefault((kind, name), now)

        self.terrain, self.terrain_checked = reading, now

    async def fetch_terrain(self, client):
        sources = ((APP_URL, "application/json", lambda r: parse_app(r.json())),
                   (TERRAIN_URL, "text/html", lambda r: parse_official(r.text)),
                   (STATUS_URL, "text/html", lambda r: parse_status(r.text)))
        for url, accept, parse in sources:
            try:
                response = await client.get(url, headers={"Accept": accept}, timeout=10, follow_redirects=True)
                response.raise_for_status()
                reading = parse(response)
            except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as exc:
                log.warning("Vail terrain source %s failed: %r", url, exc)
            else:
                self.record_terrain(reading, datetime.now(MOUNTAIN))
                return
        raise ValueError("Vail terrain reports are unavailable")

    async def fetch_acres(self, client):
        response = await client.get(ACREAGE_URL, timeout=7, follow_redirects=True)
        response.raise_for_status()
        now = datetime.now(MOUNTAIN)
        self.acres = parse_acreage(response.text, now)
        self.acres_checked = now

    async def poll(self, label, interval, update):
        while True:
            started = asyncio.get_running_loop().time()
            try:
                await update()
            except Exception as exc:
                log.warning("%s refresh failed: %s", label, exc)
                await asyncio.sleep(120)
            else:
                wait = interval() if callable(interval) else interval
                await asyncio.sleep(max(1, wait - (asyncio.get_running_loop().time() - started)))

    def start(self, client):
        jobs = [
            (f"Vail camera {key}", CAMERA_REFRESH_SECONDS, lambda key=key: self.fetch_camera(client, key)) for key in CAMERAS
        ]
        jobs.extend([
            ("Vail lift and run status", terrain_refresh_seconds, lambda: self.fetch_terrain(client)),
            ("Vail open acreage", 900, lambda: self.fetch_acres(client)),
        ])
        return [asyncio.create_task(self.poll(*job)) for job in jobs]

    def view(self, now):
        cameras = []
        for key, (name, stream) in CAMERAS.items():
            frame = next(iter(self.frames[key]), None)
            cameras.append({
                "key": key, "name": name, "version": frame.version if frame else None,
                "live_url": f"{CAMERA_PLAYER}/embed/{stream}",
                "time": frame.timestamp.isoformat() if frame else None,
                "when": time_label(frame.timestamp, now) if frame else None,
                "stale": bool(frame and now - frame.timestamp > CAMERA_STALE_AFTER),
            })
        terrain = self.terrain
        operations = None
        # Older than a few hours is no longer "status": show the link to Vail's report instead.
        if terrain and now - self.terrain_checked <= TERRAIN_TOO_OLD:
            today = now.astimezone(MOUNTAIN).date()
            current_day = self.terrain_days.get((terrain.source, today))
            openings = current_day.opened if current_day else {}
            lift_names = sorted(name for name, status in terrain.lifts.items() if status)
            run_names = sorted(name for name, status in terrain.runs.items() if status)
            acres = self.acres if self.acres_checked and now - self.acres_checked <= timedelta(hours=24) else None
            operations = {
                "lifts": lift_names, "runs": run_names, "total_lifts": len(terrain.lifts), "total_runs": len(terrain.runs),
                "lifts_percent": round(100 * len(lift_names) / len(terrain.lifts)),
                "runs_percent": round(100 * len(run_names) / len(terrain.runs)),
                "acres": f"{acres:,}" if acres is not None else None, "total_acres": f"{TOTAL_ACRES:,}",
                "percent": round(100 * acres / TOTAL_ACRES) if acres is not None else None,
                "checked": time_label(self.terrain_checked, now), "datetime": self.terrain_checked.isoformat(),
                "source": terrain.source, "source_name": SOURCE_NAMES.get(terrain.source, "Vail"),
                "stale": now - self.terrain_checked > timedelta(minutes=25),
                "previous_day_verified": self.previous_terrain_day(terrain.source, today) is not None,
                "openings": [
                    {"name": name, "kind": OPENING_LABELS[kind],
                     "time": since.isoformat(), "when": time_label(since, now)}
                    for (kind, name), since in sorted(openings.items(), key=lambda event: event[1], reverse=True)
                    if getattr(terrain, kind).get(name) is True
                    and now.timestamp() - since.timestamp() < RECENT_OPENING.total_seconds()
                ],
            }
        return {"cameras": cameras, "operations": operations, "cameras_url": CAMERAS_URL,
                "terrain_url": TERRAIN_URL, "acreage_url": ACREAGE_URL}
