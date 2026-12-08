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
        width, height, left, right, top, bottom = 420, 340, 36, 8, 12, 32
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
             '<stop offset="0" stop-color="#2563eb" stop-opacity=".28"/>'
             '<stop offset="1" stop-color="#2563eb" stop-opacity="0"/></linearGradient></defs>']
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
