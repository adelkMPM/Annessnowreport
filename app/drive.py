"""Drive times on I-70 toward Vail, from CDOT's COtrip "destinations" feed.

Uses the same COTRIP_API_KEY as the I-70 alerts. CDOT doesn't document the
fields, so like app/i70.py this reads the feed defensively; check it against a
real response once the key is in place.
"""
import logging
import re

import httpx

from app.i70 import features, _props

FEED = "https://data.cotrip.org/api/v1/destinations"
log = logging.getLogger("snow")

NAME_KEYS = ("name", "displayName", "destinationName", "description", "title")
NOW_KEYS = ("travelTime", "currentTravelTime", "estimatedTravelTime", "travelTimeMinutes", "currentTime")
USUAL_KEYS = ("typicalTravelTime", "averageTravelTime", "normalTravelTime", "historicalTravelTime",
              "freeFlowTravelTime", "averageTime")

CORRIDOR = re.compile(r"\b(vail|denver|golden|c-?470|idaho springs|georgetown|silverthorne|frisco|"
                      r"copper|eisenhower|dillon|eagle|avon)\b", re.I)


def _minutes(v) -> float | None:
    """Numbers over 400 are taken as seconds, smaller ones as minutes."""
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    if n <= 0:
        return None
    return n / 60 if n > 400 else n


def fmt(minutes: float | None) -> str:
    if minutes is None:
        return ""
    m = int(round(minutes))
    if m < 60:
        return f"{m} min"
    return f"{m // 60} hr {m % 60:02d} min" if m % 60 else f"{m // 60} hr"


def routes(data) -> list[dict]:
    out = []
    for item in features(data):
        p = _props(item)
        name = next((p[k] for k in NAME_KEYS if isinstance(p.get(k), str) and p[k].strip()), "")
        if not name or not CORRIDOR.search(name):
            continue
        now = next((m for m in (_minutes(p.get(k)) for k in NOW_KEYS) if m is not None), None)
        usual = next((m for m in (_minutes(p.get(k)) for k in USUAL_KEYS) if m is not None), None)
        if now is None:
            continue
        out.append({"name": name.strip(), "now": now, "usual": usual})
    return out


def headline(found: list[dict]) -> dict | None:
    """The one route to show: Denver-area to Vail if CDOT has it, else the
    longest matching I-70 route heading west."""
    if not found:
        return None

    def score(r):
        n = r["name"].lower()
        return (("vail" in n) * 4 + any(w in n for w in ("denver", "golden", "470")) * 2
                + ("west" in n or "wb" in n), r["now"])

    best = max(found, key=score)
    delay = best["now"] - best["usual"] if best["usual"] else None
    return {
        "name": best["name"],
        "now": fmt(best["now"]),
        "usual": fmt(best["usual"]) if best["usual"] else "",
        "slow": delay is not None and delay >= 15,
    }


async def fetch_drive(client: httpx.AsyncClient, api_key: str) -> dict | None:
    r = await client.get(FEED, params={"apiKey": api_key})
    r.raise_for_status()
    found = routes(r.json())
    if not found:
        log.warning("drive times: no I-70 routes recognized in CDOT's destinations feed")
    return headline(found)
