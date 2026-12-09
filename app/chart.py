"""Draws the season graph as an SVG picture on the server (no JavaScript)."""
import math
from html import escape

from app.snow_history import SEASON_DAYS

MONTHS = [(0, "Oct"), (31, "Nov"), (61, "Dec"), (92, "Jan"), (123, "Feb"),
          (151, "Mar"), (182, "Apr"), (212, "May"), (243, "Jun")]


def nice_scale(top: float) -> tuple[float, float]:
    """Round the top of the graph up to a tidy number. Returns (max, step)."""
    top = max(top, 1)
    for step in (1, 2, 5, 10, 20, 25, 50, 100, 200):
        if top / step <= 6:
            return math.ceil(top / step) * step, step
    return math.ceil(top / 500) * 500, 500


def line_chart(lines: list[dict], unit: str, marker: int | None = None, compact: bool = False) -> str:
    """compact=True draws a narrower, taller version with bigger labels for phones."""
    if compact:
        width, height, left, right, top, bottom = 340, 295, 34, 8, 15, 32
    else:
        width, height, left, right, top, bottom = 900, 380, 44, 14, 14, 30
    grad = "fillgrad-c" if compact else "fillgrad"
    w, h = width - left - right, height - top - bottom
    values = [v for line in lines for v in line["values"] if v is not None]
    ymax, step = nice_scale(max(values) if values else 1)

    def x(i):
        return left + i * w / (SEASON_DAYS - 1)

    def y(v):
        return top + (1 - v / ymax) * h

    parts = [f'<svg viewBox="0 0 {width} {height}" class="chart{" compact" if compact else ""}" role="img" '
             f'aria-label="Graph of {escape(unit)} by date through the season" '
             f'data-left="{left}" data-plot-width="{w}" data-width="{width}" data-days="{SEASON_DAYS}">',
             f'<defs><linearGradient id="{grad}" x1="0" y1="0" x2="0" y2="1">'
             '<stop offset="0" class="hc-snow-top" stop-opacity=".46"/>'
             '<stop offset="1" class="hc-snow-base" stop-opacity=".03"/></linearGradient></defs>']
    # horizontal grid and labels
    v = 0
    while v <= ymax + 1e-9:
        yy = y(v)
        parts.append(f'<line x1="{left}" x2="{width - right}" y1="{yy:.1f}" y2="{yy:.1f}" class="grid"/>')
        parts.append(f'<text x="{left - 6}" y="{yy + (5 if compact else 4):.1f}" class="ylab">{v:g}</text>')
        v += step
    # month labels
    for i, name in MONTHS:
        parts.append(f'<line x1="{x(i):.1f}" x2="{x(i):.1f}" y1="{top}" y2="{top + h}" class="grid month"/>')
        parts.append(f'<text x="{x(i) + 3:.1f}" y="{height - (12 if compact else 10)}" class="xlab">{name}</text>')
    # "today" marker
    if marker is not None:
        parts.append(f'<line x1="{x(marker):.1f}" x2="{x(marker):.1f}" y1="{top}" y2="{top + h}" class="today"/>')
    # data lines (thin ones first so "this season" sits on top)
    for line in sorted(lines, key=lambda l: l.get("width", 2)):
        dash = f' stroke-dasharray="{line["dash"]}"' if line.get("dash") else ""
        segment: list[str] = []
        segments = []
        for i, val in enumerate(line["values"]):
            if val is None:
                if segment:
                    segments.append(segment)
                segment = []
            else:
                segment.append(f"{x(i):.1f},{y(val):.1f}")
        if segment:
            segments.append(segment)
        for seg in segments:
            if len(seg) == 1:
                seg = seg * 2
            if line.get("fill"):
                first_x, last_x = seg[0].split(",")[0], seg[-1].split(",")[0]
                base = f"{top + h:.1f}"
                parts.append(f'<polygon points="{first_x},{base} {" ".join(seg)} {last_x},{base}" '
                             f'fill="url(#{grad})" stroke="none"/>')
            parts.append(
                f'<polyline points="{" ".join(seg)}" fill="none" stroke="{line["color"]}" '
                f'stroke-width="{line.get("width", 2)}"{dash} stroke-linejoin="round">'
                f'<title>{escape(line["label"])}</title></polyline>')
    # hover guide line, moved by static/app.js
    parts.append(f'<line class="hover-line" x1="0" x2="0" y1="{top}" y2="{top + h}" visibility="hidden"/>')
    parts.append("</svg>")
    return "".join(parts)


def _hour_label(t) -> str:
    return {0: "mid", 12: "noon"}.get(t.hour) or (f"{t.hour % 12}{'a' if t.hour < 12 else 'p'}")


def hourly_chart(hours: list[dict], compact: bool = False) -> str:
    """Next 48 hours: blue bars for snow per hour, an orange temperature line,
    night hours shaded. Each hour has a hover/tap label."""
    if not hours:
        return ""
    if compact:
        width, height, left, right, top, bottom = 340, 235, 34, 10, 30, 42
    else:
        width, height, left, right, top, bottom = 900, 230, 44, 12, 30, 40
    w, h = width - left - right, height - top - bottom
    n = len(hours)
    slot = w / n
    snow = [hr["snow"] for hr in hours]
    smax = max(0.5, math.ceil(max(snow) / 0.25) * 0.25)
    temps = [hr["temp"] for hr in hours if hr["temp"] is not None]
    tlo, thi = (min(temps), max(temps)) if temps else (0, 1)
    tlo, thi = tlo - 4, thi + 4

    def x(i):
        return left + i * slot

    def ysnow(v):
        return top + (1 - v / smax) * h

    def ytemp(v):
        return top + 6 + (1 - (v - tlo) / (thi - tlo)) * (h * .55)

    bar_gradient = "hourly-snow-compact" if compact else "hourly-snow"
    parts = [f'<svg viewBox="0 0 {width} {height}" class="hourly{" compact" if compact else ""}" role="img" '
             f'aria-label="Snow and temperature for the next 48 hours">',
             f'<defs><linearGradient id="{bar_gradient}" x2="0" y2="1">'
             '<stop class="hc-snow-top"/><stop offset="1" class="hc-snow-base"/>'
             '</linearGradient></defs>']
    # night shading (5 pm to 7 am)
    i = 0
    while i < n:
        if hours[i]["time"].hour >= 17 or hours[i]["time"].hour < 7:
            j = i
            while j < n and (hours[j]["time"].hour >= 17 or hours[j]["time"].hour < 7):
                j += 1
            parts.append(f'<rect class="hc-night" x="{x(i):.1f}" y="{top}" width="{(j - i) * slot:.1f}" height="{h}"/>')
            i = j
        else:
            i += 1
    # snow scale
    for v in (0, smax / 2, smax):
        yy = ysnow(v)
        parts.append(f'<line class="hc-grid" x1="{left}" x2="{width - right}" y1="{yy:.1f}" y2="{yy:.1f}"/>')
        label = "0" if v == 0 else f'{v:g}″'
        parts.append(f'<text class="hc-axis" x="{left - 6}" y="{yy + 4:.1f}" text-anchor="end">{label}</text>')
    parts.append(f'<text class="hc-axis" x="2" y="{top - 12}">snow per hour</text>')
    # snow bars
    for i, hr in enumerate(hours):
        if hr["snow"] > 0:
            yy = ysnow(hr["snow"])
            parts.append(f'<rect class="hc-bar" fill="url(#{bar_gradient})" x="{x(i) + slot * .15:.1f}" y="{yy:.1f}" '
                         f'width="{slot * .7:.1f}" height="{top + h - yy:.1f}" rx="1.5"/>')
    # temperature line, labelled every 6 hours
    pts = [(x(i) + slot / 2, ytemp(hr["temp"])) for i, hr in enumerate(hours) if hr["temp"] is not None]
    if pts:
        parts.append('<polyline class="hc-temp" points="' + " ".join(f"{a:.1f},{b:.1f}" for a, b in pts) + '"/>')
    for i, hr in enumerate(hours):
        if hr["temp"] is not None and hr["time"].hour % 6 == 0:
            cx, cy = x(i) + slot / 2, ytemp(hr["temp"])
            parts.append(f'<circle class="hc-dot" cx="{cx:.1f}" cy="{cy:.1f}" r="3"/>')
            parts.append(f'<text class="hc-tlabel" x="{cx:.1f}" y="{cy - 8:.1f}" text-anchor="middle">{hr["temp"]}°</text>')
    # time labels: every 6 hours, day names at midnight
    every = 12 if compact else 6
    for i, hr in enumerate(hours):
        t = hr["time"]
        if t.hour % every == 0:
            parts.append(f'<line class="hc-tick" x1="{x(i):.1f}" x2="{x(i):.1f}" y1="{top + h}" y2="{top + h + 5}"/>')
            parts.append(f'<text class="hc-axis" x="{x(i):.1f}" y="{top + h + 17}" text-anchor="middle">{_hour_label(t)}</text>')
        if t.hour == 0 or i == 0:
            parts.append(f'<text class="hc-day" x="{x(i) + 2:.1f}" y="{top + h + 34}">{"Now" if i == 0 else f"{t:%a}"}</text>')
    # hover/tap labels for each hour
    for i, hr in enumerate(hours):
        t = hr["time"]
        bits = [f'{t:%a} {t.hour % 12 or 12} {"AM" if t.hour < 12 else "PM"}', f'{hr["snow"]:g}″ snow']
        if hr["temp"] is not None:
            bits.append(f'{hr["temp"]}°')
        if hr["gust"] is not None:
            bits.append(f'gusts {hr["gust"]} mph')
        parts.append(f'<rect class="hc-hit" x="{x(i):.1f}" y="{top}" width="{slot:.1f}" height="{h}">'
                     f'<title>{escape(", ".join(bits))}</title></rect>')
    parts.append("</svg>")
    return "".join(parts)
