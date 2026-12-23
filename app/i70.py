"""I-70 alerts between Eagle and Denver, from CDOT's COtrip data feed.

Needs a free key from https://manage-api.cotrip.org, stored on Render as the
COTRIP_API_KEY environment variable (never in the code).

CDOT doesn't publish field-by-field documentation, so this reads the feed
defensively: it looks in several likely places for the road name, mile
markers and description.
"""
import asyncio
import math
import re

import httpx

COTRIP = "https://data.cotrip.org/api/v1/{feed}"

# The stretch we care about: Eagle (exit 147) to the east side of Denver.
WEST_MM, EAST_MM = 145, 285
# Same stretch as a map box, used when an item has no mile markers.
LON_W, LON_E, LAT_S, LAT_N = -106.85, -104.85, 39.40, 39.90

ROUTE_KEYS = ("routeName", "route", "roadName", "road", "primaryRoute")
MARKER_KEYS = ("startMarker", "endMarker", "primaryMP", "secondaryMP", "startMileMarker",
               "endMileMarker", "mileMarker", "milepost", "startMile", "endMile")
TEXT_KEYS = ("travelerInformationMessage", "description", "headline", "message",
             "comment", "summary", "name")


def features(data) -> list[dict]:
    if isinstance(data, dict):
        if isinstance(data.get("features"), list):
            data = data["features"]
        else:
            data = next((values for values in data.values()
                         if isinstance(values, list) and values and isinstance(values[0], dict)), [])
    return [item for item in data if isinstance(item, dict)] if isinstance(data, list) else []


def _props(item: dict) -> dict:
    p = item.get("properties")
    return p if isinstance(p, dict) else item


def _strings(obj) -> list[str]:
    if isinstance(obj, str):
        return [obj]
    if isinstance(obj, dict):
        return [s for v in obj.values() for s in _strings(v)]
    if isinstance(obj, list):
        return [s for v in obj for s in _strings(v)]
    return []


def _num(v) -> float | None:
    try:
        number = float(v)
    except (TypeError, ValueError, OverflowError):
        return None
    return number if math.isfinite(number) else None


def _points(geometry) -> list[tuple[float, float]]:
    coords = geometry.get("coordinates") if isinstance(geometry, dict) else None
    out = []

    def walk(c):
        if isinstance(c, list) and len(c) >= 2 and all(isinstance(n, (int, float)) for n in c[:2]):
            out.append((c[0], c[1]))
        elif isinstance(c, list):
            for sub in c:
                walk(sub)
    walk(coords)
    return out


I70 = re.compile(r"\bI[-\s]?70\b(?![-\s]?(B|Bus|Business|Spur)\b)", re.I)


def is_i70(props: dict) -> bool:
    for key in ROUTE_KEYS:
        if isinstance(props.get(key), str) and props[key].strip():
            return bool(I70.search(props[key]))
    return any(I70.search(s) for s in _strings(props))


def markers(props: dict) -> list[float]:
    return [m for m in (_num(props.get(k)) for k in MARKER_KEYS) if m is not None]


def in_corridor(item: dict) -> bool:
    mm = markers(_props(item))
    if mm:
        return max(mm) >= WEST_MM and min(mm) <= EAST_MM
    pts = _points(item.get("geometry"))
    return any(LON_W <= lon <= LON_E and LAT_S <= lat <= LAT_N for lon, lat in pts)


CHAIN = re.compile(r"\b(chain law|traction law|passenger vehicle chain|code 1[56])\b", re.I)
CLOSED = re.compile(r"\b(closed|closure|closures)\b", re.I)
# "Exit 190" is usually just where a closure is, so a bare "exit" doesn't make it partial;
# an exit ramp closing does ("ramp", "on-ramp", "off-ramp").
PARTIAL = re.compile(r"\b(lane|lanes|shoulder|ramp|on-ramp|off-ramp|rest area)\b", re.I)
# Wording that always means the whole road is shut, even if lanes are mentioned too.
FULL = re.compile(r"\b(road closed|the road is closed|full closure|all ((east|west)bound )?lanes (are )?closed|closed in both directions|"
                  r"(east|west)bound (i[-\s]?70 )?(is )?closed|i[-\s]?70 (is )?closed)\b", re.I)
# A closure that's already over: never "CLOSED". ("Expected to reopen" means it still is.)
OVER = re.compile(r"\b((has|have) reopened|reopened (to|following|after)|now open)\b", re.I)
# Closures that might happen, or come and go: a caution unless the wording says the road is shut.
MAYBE = re.compile(r"\b(possible|possibly|intermittent|intermittently|rolling|periodic|earlier|"
                   r"may be closed|expect (intermittent |rolling |periodic )?closures?)\b", re.I)
WINTRY = re.compile(r"\b(icy|ice|snow|snowy|slush|slushy|slick|packed)\b", re.I)


def classify(text: str) -> str:
    """'closed' (road closed), 'chain' (chain/traction law), 'caution' (lane
    closures, crashes, slick roads) or 'info'."""
    if not OVER.search(text) and (
            FULL.search(text) or (CLOSED.search(text) and not PARTIAL.search(text) and not MAYBE.search(text))):
        return "closed"
    if CHAIN.search(text):
        return "chain"
    if CLOSED.search(text) or WINTRY.search(text):
        return "caution"
    return "info"


# Road condition codes CDOT uses for the weather forecast note on each stretch
# ("forecast text included"); that's a forecast, not what the road is like now.
FORECAST_CONDITION = 47


def road_condition(props: dict) -> tuple[str, str]:
    """From a roadConditions segment: what operators report the road is like
    now (e.g. "Icy spots, Snow packed"), and the weather forecast note, if any."""
    now, forecast = [], ""
    for c in props.get("currentConditions") or []:
        if not isinstance(c, dict):
            continue
        if c.get("conditionId") == FORECAST_CONDITION or c.get("sourceType") == "NDFD":
            if isinstance(c.get("additionalData"), str):
                forecast = c["additionalData"].strip()
            continue
        desc = c.get("conditionDescription")
        if isinstance(desc, str) and desc.strip():
            desc = re.sub(r"^\s*\d+\s*-\s*", "", desc).strip()  # "3 - dry" -> "dry"
            now.append(desc[:1].upper() + desc[1:])
    return ", ".join(now), forecast


def segment_alert(item: dict) -> dict | None:
    """A roadConditions segment becomes an alert only when the reported road
    condition (not the forecast) is closed, chain/traction law, or wintry."""
    props = _props(item)
    if not is_i70(props) or not in_corridor(item):
        return None
    now, forecast = road_condition(props)
    if not now:
        return None
    level = classify(now)
    if level == "info":
        return None
    where = props.get("name") if isinstance(props.get("name"), str) else ""
    where = re.sub(r"^I-70,\s*", "", where)
    text = now + (f". Forecast: {forecast}" if forecast else "")
    return {"level": level, "text": text, "where": where[:1].upper() + where[1:], "direction": ""}


def to_alert(feed: str, item: dict) -> dict | None:
    if feed == "roadConditions" and "currentConditions" in _props(item):
        return segment_alert(item)
    props = _props(item)
    if not is_i70(props) or not in_corridor(item):
        return None
    text = " ".join(_strings(props))
    description = next((props[k] for k in TEXT_KEYS if isinstance(props.get(k), str) and props[k].strip()), "")
    # Judge by the description when there is one, so a stray "closure" in some
    # other field (e.g. "reopened after an earlier closure") doesn't decide it.
    level = classify(description) if description else "info"
    if level == "info":
        level = classify(text)
    if feed == "roadConditions" and level == "info":
        return None  # plain "dry roads" segments aren't alerts
    if feed == "incidents" and level == "info":
        level = "caution"
    mm = markers(props)
    where = ""
    if mm:
        lo, hi = min(mm), max(mm)
        where = f"Mile {lo:g}" if lo == hi else f"Miles {lo:g}–{hi:g}"
    direction = props.get("direction") if isinstance(props.get("direction"), str) else ""
    return {"level": level, "text": description or text[:300], "where": where, "direction": direction}


LEVEL_ORDER = {"closed": 0, "chain": 1, "caution": 2, "info": 3}


def summarize(alerts: list[dict]) -> dict:
    alerts = sorted(alerts, key=lambda a: LEVEL_ORDER[a["level"]])
    if any(a["level"] == "closed" for a in alerts):
        status = "closed"
    elif alerts:
        status = "warning"
    else:
        status = "clear"
    return {"status": status, "alerts": alerts}


async def fetch_i70(client: httpx.AsyncClient, api_key: str) -> dict:
    feeds = ("incidents", "roadConditions")
    # Ask for both at once; if either fails, both fail, so we never show a
    # half picture as "clear".
    responses = await asyncio.gather(*(client.get(COTRIP.format(feed=feed), params={"apiKey": api_key}, timeout=10)
                                       for feed in feeds))
    alerts = []
    for feed, r in zip(feeds, responses):
        r.raise_for_status()
        items = features(r.json())
        # CDOT always lists road segments, so none means an unreadable answer, not a clear road.
        if feed == "roadConditions" and not items:
            raise ValueError("CDOT returned no road conditions")
        for item in items:
            alert = to_alert(feed, item)
            if alert:
                alerts.append(alert)
    return summarize(alerts)
