"""Drive times on I-70 toward Vail, from CDOT's COtrip "destinations" feed.

Uses the same COTRIP_API_KEY as the I-70 alerts. CDOT doesn't document the
fields, so like app/i70.py this reads the feed defensively; check it against a
real response once the key is in place.
"""
import logging
import re

import httpx

from app.i70 import features, _num, _props

FEED = "https://data.cotrip.org/api/v1/destinations"
log = logging.getLogger("snow")

NAME_KEYS = ("name", "displayName", "destinationName", "description", "title")
NOW_KEYS = ("travelTime", "currentTravelTime", "estimatedTravelTime", "travelTimeMinutes", "currentTime")
USUAL_KEYS = ("typicalTravelTime", "averageTravelTime", "normalTravelTime", "historicalTravelTime",
              "freeFlowTravelTime", "averageTime")

# Eagle County Airport (EGE, in Gypsum) to West Vail: about 35 miles on I-70.
# Shown when CDOT has no live time for that stretch (or no key is set).
EGE_TYPICAL_MINUTES = 40
AIRPORT_AREA = re.compile(r"\b(eagle|gypsum|airport|ege)\b", re.I)
AIRPORT_NAME = re.compile(r"\b(airport|ege)\b", re.I)

CORRIDOR = re.compile(r"\b(vail|denver|golden|c-?470|idaho springs|georgetown|silverthorne|frisco|"
                      r"copper|eisenhower|dillon|eagle|avon)\b", re.I)


def _minutes(v, seconds: bool | None = None) -> float | None:
    """A travel time in minutes. `seconds` says which unit the feed uses; when
    unknown, numbers over 400 are taken as seconds, smaller ones as minutes."""
    n = _num(v)
    if n is None or n <= 0:
        return None
    if seconds is None:
        seconds = n > 400
    return n / 60 if seconds else n


def feed_uses_seconds(props: list[dict]) -> bool:
    """CDOT uses one unit for the whole feed. No I-70 drive near Vail takes
    400 minutes, so any time that large means the feed counts seconds, and
    then a short stretch's 300 is 5 minutes, not 5 hours."""
    for p in props:
        for k in NOW_KEYS + USUAL_KEYS:
            n = _num(p.get(k))
            if n is not None and n > 400:
                return True
    return False


def fmt(minutes: float | None) -> str:
    if minutes is None:
        return ""
    m = int(round(minutes))
    if m < 60:
        return f"{m} min"
    return f"{m // 60} hr {m % 60:02d} min" if m % 60 else f"{m // 60} hr"


# CDOT gives only the current time. For "usually", assume ~60 mph through the
# mountains over the route's mile markers.
USUAL_MPH = 60


def usual_from_miles(p: dict) -> float | None:
    miles = 0.0
    for part in p.get("segmentParts") or []:
        if not isinstance(part, dict):
            return None
        start, end = _num(part.get("startMarker")), _num(part.get("endMarker"))
        if start is None or end is None:
            return None
        miles += abs(end - start)
    return miles / USUAL_MPH * 60 if miles else None


def routes(data) -> list[dict]:
    out = []
    all_props = [_props(item) for item in features(data)]
    seconds = feed_uses_seconds(all_props)
    for p in all_props:
        name = next((p[k] for k in NAME_KEYS if isinstance(p.get(k), str) and p[k].strip()), "")
        if not name or not CORRIDOR.search(name):
            continue
        now = next((m for m in (_minutes(p.get(k), seconds) for k in NOW_KEYS) if m is not None), None)
        usual = next((m for m in (_minutes(p.get(k), seconds) for k in USUAL_KEYS) if m is not None), None)
        if now is None:
            continue
        if usual is None:
            usual = usual_from_miles(p)
        out.append({"name": name.strip(), "now": now, "usual": usual})
    return out


def _is_airport_route(r) -> bool:
    n = r["name"]
    return "vail" in n.lower() and bool(AIRPORT_AREA.search(n))


SHORT_NAMES = {"den": "Denver", "c-470": "C-470"}


def nice_name(name: str) -> str:
    """CDOT labels look like "070W260 DEN/C-470 (VMS) to Vail": drop the sign
    code and the "(VMS)", and turn Denver/C-470 starts into plain "Denver"."""
    n = re.sub(r"^\s*\d{3}[NSEW]\d+\s+", "", name)
    n = re.sub(r"\s*\((VMS|DMS|[A-Z]{2,4})\)", "", n).strip()
    parts = re.split(r"\s+to\s+", n, maxsplit=1, flags=re.I)
    if len(parts) == 2:
        start, end = parts
        if re.search(r"\b(den|denver|c-?470|golden)\b", start, re.I):
            start = "Denver"
        n = f"{start.strip()} → {end.strip()}"
    return n


def _show(r) -> dict:
    delay = r["now"] - r["usual"] if r["usual"] else None
    rounded_delta = round(r["now"]) - round(r["usual"]) if delay is not None else None
    return {
        "name": nice_name(r["name"]),
        "now": fmt(r["now"]),
        "minutes": round(r["now"]),
        "delta_label": (f"{rounded_delta:+d}m" if rounded_delta else "0m") if rounded_delta is not None else "",
        "usual": fmt(r["usual"]) if r["usual"] else "",
        "slow": delay is not None and delay >= 15,
    }


def from_airport(found: list[dict]) -> dict:
    """Use a live time only if CDOT provides the airport-to-Vail trip."""
    live = []
    for route in found:
        endpoints = re.split(r"\s+to\s+", route["name"], maxsplit=1, flags=re.I)
        if len(endpoints) == 2 and AIRPORT_NAME.search(endpoints[0]) and re.match(r"(?:west\s+)?vail\b", endpoints[1], re.I):
            live.append(route)
    if live:
        return {**_show(min(live, key=lambda r: r["now"])), "live": True}
    return {
        "name": "EGE to West Vail",
        "live": False,
        "now": "about " + fmt(EGE_TYPICAL_MINUTES),
        "minutes": EGE_TYPICAL_MINUTES,
        "usual": "",
        "slow": False,
    }


def headline(found: list[dict]) -> dict | None:
    """The one route to show: Denver-area to Vail if CDOT has it, else the
    longest matching I-70 route heading west."""
    found = [r for r in found if not _is_airport_route(r)]
    if not found:
        return None

    def score(r):
        # "<start> to <end>": we want routes that END at Vail and START near Denver
        start, _, end = r["name"].lower().partition(" to ")
        return (("vail" in end) * 4 + any(w in start for w in ("den/", "c-470")) * 3 + any(w in start for w in ("golden", "kipling")) * 2
                + ("070w" in start), r["now"])

    return _show(max(found, key=score))


async def fetch_drive(client: httpx.AsyncClient, api_key: str) -> dict:
    r = await client.get(FEED, params={"apiKey": api_key})
    r.raise_for_status()
    found = routes(r.json())
    if not found:
        log.warning("drive times: no I-70 routes recognized in CDOT's destinations feed")
    return {"denver": headline(found), "ege": from_airport(found)}
