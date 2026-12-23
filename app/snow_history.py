"""Snow history from the USDA's Vail Mountain snow station (SNOTEL #842).

Two measurements:
- depth: inches of snow on the ground (recorded since 2006)
- swe:   "snow water equivalent", the inches of water you'd get by melting the
         snowpack (recorded since 1978; this is what official "% of normal" uses)

A "season" runs Oct 1 to Jun 30 and is named by its starting year
(2026 = the 2026-27 season).
"""
import math
import statistics
from datetime import date, timedelta

import httpx

AWDB = "https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data"
STATION = "842:CO:SNTL"
STATION_NAME = "Vail Mountain (10,290 ft)"
SEASON_DAYS = 273  # Oct 1 .. Jun 30, ignoring Feb 29
MAX_SNOW_INCHES = 1000  # More than 83 feet, beyond any plausible reading at this station.

MEASURES = {
    "depth": {"element": "SNWD", "title": "Snow depth", "short": "Snow depth", "unit": "in",
              "explain": "Inches of snow on the ground at the station."},
    "swe": {"element": "WTEQ", "title": "Snowpack (water content)", "short": "Snowpack", "unit": "in of water",
            "explain": "Inches of water in the snowpack if it all melted. "
                       "This is how official “% of normal” is measured."},
}


def season_start_year(d: date) -> int:
    return d.year if d.month >= 10 else d.year - 1


def season_label(start_year: int) -> str:
    return f"{start_year}–{str(start_year + 1)[-2:]}"


def season_day(d: date) -> int | None:
    """Day number within the season: Oct 1 = 0 ... Jun 30 = 272.
    None for summer months and Feb 29 (so every season lines up)."""
    if d.month in (7, 8, 9) or (d.month == 2 and d.day == 29):
        return None
    ref = date(2001 if d.month >= 10 else 2002, d.month, d.day)
    return (ref - date(2001, 10, 1)).days


def by_season(values: dict[date, float]) -> dict[int, list]:
    """{season start year: [value for each season day, None if missing]}"""
    out: dict[int, list] = {}
    for d, v in values.items():
        i = season_day(d)
        if i is None or v is None:
            continue
        out.setdefault(season_start_year(d), [None] * SEASON_DAYS)[i] = v
    return out


def combine(seasons: dict[int, list], years, how: str = "mean") -> list:
    """Average (or median) of several seasons, day by day. A day is left blank
    unless at least half of the seasons have a reading for it."""
    years = [y for y in years if y in seasons]
    if not years:
        return [None] * SEASON_DAYS
    need = max(1, len(years) // 2)
    pick = statistics.mean if how == "mean" else statistics.median
    out = []
    for i in range(SEASON_DAYS):
        vals = [seasons[y][i] for y in years if seasons[y][i] is not None]
        out.append(round(pick(vals), 1) if len(vals) >= need else None)
    return out


def last_index(values: list) -> int | None:
    for i in range(len(values) - 1, -1, -1):
        if values[i] is not None:
            return i
    return None


RECENT_DAYS = 60


async def fetch_history(client: httpx.AsyncClient, today: date,
                        previous: dict[str, dict[date, float]] | None = None) -> dict[str, dict[date, float]]:
    """All readings since 1978 the first time; after that only the last
    RECENT_DAYS, merged into what we already have (past seasons don't change)."""
    have_all = bool(previous and previous.get("WTEQ") and previous.get("SNWD"))
    begin = today - timedelta(days=RECENT_DAYS) if have_all else date(1978, 10, 1)
    params = {
        "stationTriplets": STATION,
        "elements": "WTEQ,SNWD",
        "duration": "DAILY",
        "beginDate": begin.isoformat(),
        "endDate": today.isoformat(),
    }
    r = await client.get(AWDB, params=params, timeout=30 if have_all else 90)
    r.raise_for_status()
    out: dict[str, dict[date, float]] = {"WTEQ": {}, "SNWD": {}}
    for block in r.json()[0]["data"]:
        code = block["stationElement"]["elementCode"]
        if code in out:
            for v in block.get("values", []):
                try:
                    day = date.fromisoformat(v["date"][:10])
                    reading = float(v["value"])
                except (KeyError, TypeError, ValueError, OverflowError):
                    continue
                if math.isfinite(reading) and 0 <= reading <= MAX_SNOW_INCHES:
                    out[code][day] = reading
    if not any(out.values()):
        raise ValueError("SNOTEL returned no valid snow readings")
    if have_all:
        merged = {code: dict(previous[code]) for code in out}
        for code, readings in out.items():
            if readings:  # forget recent days the station has since withdrawn
                merged[code] = {day: value for day, value in merged[code].items() if day < begin}
            merged[code].update(readings)
        out = merged
    return out


# Line styles for the graph
THIS = {"color": "#2563eb", "width": 3.5, "fill": True}
LAST = {"color": "#f59e0b", "width": 2}
AVG10 = {"color": "#6b7280", "width": 2, "dash": "6 4"}
NORMAL = {"color": "#059669", "width": 2, "dash": "2 3"}
COMPARE = {"color": "#9333ea", "width": 2}


def build_graph(history: dict, measure: str, today: date, compare: int | None = None) -> dict:
    """Everything the graph section needs: lines, comparison table, season list."""
    m = MEASURES[measure]
    seasons = by_season(history[m["element"]])
    current = season_start_year(today)
    past = sorted(y for y in seasons if y < current)

    lines = [
        {"label": f"This season ({season_label(current)})",
         "values": seasons.get(current, [None] * SEASON_DAYS), **THIS},
        {"label": f"Last season ({season_label(current - 1)})",
         "values": seasons.get(current - 1, [None] * SEASON_DAYS), **LAST},
        {"label": f"Average of last 10 seasons ({season_label(current - 10)} to {season_label(current - 1)})",
         "values": combine(seasons, range(current - 10, current)), **AVG10},
    ]
    if measure == "swe":
        normal = {"label": "Normal (official 1991–2020 median)",
                  "values": combine(seasons, range(1990, 2020), how="median"), **NORMAL}
    else:
        first = past[0] if past else current
        normal = {"label": f"Average of all seasons since {season_label(first)}",
                  "values": combine(seasons, past), **NORMAL}
    lines.append(normal)
    if compare is not None and compare in seasons and compare not in (current, current - 1):
        lines.append({"label": f"Compare: {season_label(compare)}",
                      "values": seasons[compare], **COMPARE})

    # Table: every line's value on the latest day we have for this season
    idx = last_index(lines[0]["values"])
    rows = []
    if idx is not None:
        ref = normal["values"][idx]
        for line in lines:
            v = line["values"][idx]
            rows.append({"label": line["label"], "value": v, "color": line["color"]})
        now_val = lines[0]["values"][idx]
        pct = round(100 * now_val / ref) if ref else None
    else:
        pct = None

    return {
        "measure": measure,
        "title": m["title"],
        "unit": m["unit"],
        "explain": m["explain"],
        "lines": lines,
        "rows": rows,
        "day_index": idx,
        "day_label": _day_label(idx),
        "pct_of_normal": pct,
        "normal_label": normal["label"],
        "compare": compare,
        "choices": [(y, season_label(y)) for y in reversed(past) if y != current - 1],
    }


def _day_label(idx: int | None) -> str | None:
    if idx is None:
        return None
    d = date(2001, 10, 1).toordinal() + idx
    d = date.fromordinal(d)
    return f"{d:%b} {d.day}"


# ---------- season so far ----------

def season_date(start_year: int, idx: int) -> date:
    """The calendar date for a season day number (the reverse of season_day)."""
    d = date(start_year, 10, 1) + timedelta(days=idx)
    feb_end = date(start_year + 1, 3, 1) - timedelta(days=1)
    if feb_end.day == 29 and d >= feb_end:
        d += timedelta(days=1)
    return d


def daily_gains(values: list, upto: int, min_gain: float = 1.0) -> list[tuple[int, float]]:
    """Days the snow depth went up by at least min_gain inches: [(day, inches)].
    The station's depth wobbles by a fraction of an inch, so smaller rises are
    ignored. A reading is compared with the previous one up to 3 days back."""
    out, prev_i, prev = [], None, None
    for i in range(min(upto, len(values) - 1) + 1):
        v = values[i]
        if v is None:
            continue
        if prev is not None and i - prev_i <= 3 and v - prev >= min_gain:
            out.append((i, round(v - prev, 1)))
        prev_i, prev = i, v
    return out


def season_stats(history: dict, today: date) -> dict | None:
    """New snow so far this season (from depth gains at the station), compared
    with the same date in the last 10 seasons; biggest storm; last powder day."""
    seasons = by_season(history.get("SNWD", {}))
    year = season_start_year(today)
    current = seasons.get(year)
    if not current:
        return None
    idx = last_index(current)
    if idx is None:
        return None
    gains = daily_gains(current, idx)
    total = round(sum(g for _, g in gains))

    past = [round(sum(g for _, g in daily_gains(seasons[y], idx)))
            for y in range(year - 10, year) if y in seasons and (last_index(seasons[y]) or 0) >= idx]
    normal = round(sum(past) / len(past)) if past else None
    pct = round(100 * total / normal) if normal and normal >= 3 else None

    # a storm is a run of back-to-back days with gains
    storm, run, last_i = None, 0.0, None
    for i, g in gains:
        run = run + g if last_i is not None and i - last_i == 1 else g
        last_i = i
        if storm is None or run > storm["amount"]:
            storm = {"amount": round(run), "ending": season_date(year, i)}

    powder = None
    for i, g in reversed(gains):
        if g >= 4:
            d = season_date(year, i)
            powder = {"date": d, "amount": round(g), "days_ago": (today - d).days}
            break

    return {"new_snow": total, "normal": normal, "pct": pct, "storm": storm, "powder": powder,
            "as_of": season_date(year, idx)}
