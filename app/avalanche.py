"""Backcountry avalanche danger for the Vail & Summit County zone.

Ratings come from the Colorado Avalanche Information Center (CAIC), published
through avalanche.org's public map feed (free, no key). The feed doesn't name
its zones, so we find the zone whose outline contains Vail Mountain.
"""
from datetime import datetime, timedelta, timezone

import httpx

FEED = "https://api.avalanche.org/v2/public/products/map-layer/CAIC"
FORECAST_LINK = "https://avalanche.state.co.us/"
POINT = (-106.355, 39.606)  # Vail Mountain (longitude, latitude)

# North American danger scale
LEVELS = {
    1: ("Low", "#50b848"),
    2: ("Moderate", "#fff200"),
    3: ("Considerable", "#f7941e"),
    4: ("High", "#ed1c24"),
    5: ("Extreme", "#231f20"),
}


def _inside(pt, ring) -> bool:
    """Is the point inside this outline? (ray-casting test)"""
    x, y = pt
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def _polygons(geometry: dict) -> list:
    if not geometry:
        return []
    if geometry.get("type") == "Polygon":
        return [geometry["coordinates"]]
    if geometry.get("type") == "MultiPolygon":
        return geometry["coordinates"]
    return []


def contains(geometry: dict, pt) -> bool:
    for poly in _polygons(geometry):
        outer, holes = poly[0], poly[1:]
        if _inside(pt, outer) and not any(_inside(pt, h) for h in holes):
            return True
    return False


EXPIRY_GRACE = timedelta(hours=2)  # time for the next forecast to be published


def expired(end_date, now: datetime | None = None) -> bool:
    """The feed's dates have no time zone; they're UTC (23:30 is late afternoon in Colorado)."""
    try:
        ends = datetime.fromisoformat(end_date)
    except (TypeError, ValueError):
        return False
    if ends.tzinfo is None:
        ends = ends.replace(tzinfo=timezone.utc)
    return ends + EXPIRY_GRACE < (now or datetime.now(timezone.utc))


def zone_danger(data: dict, pt=POINT, now: datetime | None = None) -> dict | None:
    for feature in data.get("features", []):
        if contains(feature.get("geometry"), pt):
            p = feature.get("properties") or {}
            link = _safe_link(p.get("link"))
            if p.get("off_season"):
                return {"level": 0, "name": "No rating (off season)", "color": "#94a3b8",
                        "advice": "", "link": link}
            try:
                level = int(p.get("danger_level"))
            except (TypeError, ValueError):
                return None
            if level not in LEVELS or expired(p.get("end_date"), now):  # e.g. -1 = no rating issued
                return {"level": 0, "name": "No rating today", "color": "#94a3b8",
                        "advice": "", "link": link}
            name, color = LEVELS[level]
            return {"level": level, "name": name, "color": color,
                    "advice": advice.strip() if isinstance(advice := p.get("travel_advice"), str) else "",
                    "link": link}
    return None


def _safe_link(value) -> str:
    """Only plain https links from the feed go on the page."""
    if isinstance(value, str) and value.lower().startswith("https://") and " " not in value:
        return value
    return FORECAST_LINK


async def fetch_avalanche(client: httpx.AsyncClient) -> dict | None:
    r = await client.get(FEED)
    r.raise_for_status()
    return zone_danger(r.json())
