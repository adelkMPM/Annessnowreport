"""Anne's Snow Report: one page, built on the server from free public data."""
import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from markupsafe import Markup

from app import airport, avalanche, chalet, chart, drive, events, i70, mountain, resort_reports, snow_history, weather
from app.cache import Cached
from app.places import EXTRA_LINKS, PLACES

logging.basicConfig(level=logging.INFO)
# COtrip authenticates in the request query, which httpx would log at INFO.
logging.getLogger("httpx").setLevel(logging.WARNING)
HERE = Path(__file__).parent
templates = Jinja2Templates(directory=HERE / "templates")

COTRIP_API_KEY = os.environ.get("COTRIP_API_KEY", "").strip()
VAIL_CLOSING_DATE = os.environ.get("VAIL_CLOSING_DATE", "").strip()
APP_VERSION = os.environ.get("RENDER_GIT_COMMIT", "").strip()

client: httpx.AsyncClient | None = None
caches: dict[str, Cached] = {}
mountain_report = mountain.MountainReport()


def _setup_caches():
    caches["vail:conditions"] = Cached("Vail Mountain conditions", 20 * 60, lambda: resort_reports.fetch_vail(client))
    for p in PLACES:
        if p.key != "vail" and p.key in resort_reports.REPORT_SOURCES:
            caches[f"report:{p.key}"] = Cached(f"the {p.name} snow report", 30 * 60,
                                               lambda p=p: resort_reports.fetch_report(client, p))
    caches["forecasts"] = Cached("the weather forecast", 20 * 60, lambda: weather.fetch_forecasts(client, PLACES))
    caches["history"] = Cached("the Vail Mountain snow station", 6 * 60 * 60,
                               lambda: snow_history.fetch_history(client, events.vail_today(), caches["history"].value),
                               max_age=7 * 24 * 60 * 60)
    caches["airport"] = Cached("the FAA", 5 * 60, lambda: airport.fetch_airport(client))
    caches["models"] = Cached("the forecast models", 60 * 60, lambda: weather.fetch_models(client, PLACES[0]))
    caches["avalanche"] = Cached("the avalanche forecast", 30 * 60, lambda: avalanche.fetch_avalanche(client))
    caches["vail_events"] = Cached("Discover Vail", 30 * 60, lambda: events.fetch_discover(client))
    caches["library_events"] = Cached("Vail Public Library", 30 * 60, lambda: events.fetch_library(client))
    if COTRIP_API_KEY:
        caches["i70"] = Cached("CDOT", 5 * 60, lambda: i70.fetch_i70(client, COTRIP_API_KEY))
        caches["drive"] = Cached("CDOT travel times", 5 * 60, lambda: drive.fetch_drive(client, COTRIP_API_KEY))


@asynccontextmanager
async def lifespan(app: FastAPI):
    global client
    client = httpx.AsyncClient(timeout=20, headers={"User-Agent": "annes-snow-report (snow conditions website)"})
    _setup_caches()
    warm = asyncio.ensure_future(asyncio.gather(*(c.get() for c in caches.values())))  # load data at startup
    tasks = [warm, *mountain_report.start(client)]
    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await client.aclose()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


class CachedStatic(StaticFiles):
    """Files requested with this release's version never change; browsers recheck the rest hourly."""
    def file_response(self, full_path, stat_result, scope, status_code=200):
        response = super().file_response(full_path, stat_result, scope, status_code)
        if APP_VERSION and scope.get("query_string", b"") == f"v={APP_VERSION}".encode():
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "public, max-age=3600" if APP_VERSION else "no-cache"
        return response


app.mount("/static", CachedStatic(directory=HERE / "static"), name="static")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Content-Security-Policy"] = "frame-ancestors 'self'; base-uri 'self'; object-src 'none'"
    return response


MANIFEST = {
    "name": "The Anne Report",
    "short_name": "The Anne Report",
    "description": "Snow, forecasts, I-70 and airport status for Vail, Colorado",
    "start_url": "/",
    "scope": "/",
    "display": "standalone",
    "background_color": "#dbe6f1",
    "theme_color": "#214a6b",
    "icons": [
        {"src": "/static/icons/anne-192.png", "sizes": "192x192", "type": "image/png"},
        {"src": "/static/icons/anne-512.png", "sizes": "512x512", "type": "image/png"},
        {"src": "/static/icons/anne-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
    ],
}


@app.get("/manifest.webmanifest")
async def manifest():
    """Lets phones 'Add to Home Screen' as an app with its own icon."""
    return JSONResponse(MANIFEST, media_type="application/manifest+json")


@app.get("/app-version", include_in_schema=False)
async def app_version():
    return JSONResponse({"version": APP_VERSION}, headers={"Cache-Control": "no-store"})


@app.get("/health", response_class=PlainTextResponse)
async def health():
    return "ok"


@app.get("/events")
async def vail_events():
    return RedirectResponse("/#vail-events")


@app.get("/mountain-status", response_class=HTMLResponse, include_in_schema=False)
async def mountain_status(request: Request):
    report = mountain_report.view(datetime.now(resort_reports.MOUNTAIN))
    response = templates.TemplateResponse(request, "mountain_status.html", {
        "mountain": report, "places": PLACES, "links": EXTRA_LINKS,
    })
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/mountain-camera/{key}/{version}.jpg", include_in_schema=False)
async def mountain_camera(key: str, version: int):
    frame = next((frame for frame in mountain_report.frames.get(key, ()) if frame.version == version), None)
    if frame is None:
        raise HTTPException(status_code=404)
    return Response(frame.image, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400, immutable"})


_history_work: dict = {}


def once_per_history(history, key, work):
    """The station updates every few hours, so work out each graph once per update.
    Results are shared between visitors: don't change them."""
    if _history_work.get("source") is not history or len(_history_work) > 20:
        _history_work.clear()
        _history_work["source"] = history
    if key not in _history_work:
        _history_work[key] = work()
    return _history_work[key]


def history_graph(history, measure: str, compare_year: int | None):
    return once_per_history(history, (events.vail_today(), measure, compare_year),
                            lambda: draw_history_graph(history, measure, compare_year))


def draw_history_graph(history, measure: str, compare_year: int | None):
    graph = None
    if history:
        graph = snow_history.build_graph(history, measure, events.vail_today(), compare_year)
        graph["svg"] = Markup(chart.line_chart(graph["lines"], graph["unit"], graph["day_index"]))
        graph["svg_small"] = Markup(chart.line_chart(graph["lines"], graph["unit"], graph["day_index"], compact=True))
        graph["json"] = Markup(json.dumps({
            "unit": graph["unit"],
            "lines": [{"label": l["label"], "color": l["color"], "values": l["values"]} for l in graph["lines"]],
        }).replace("</", "<\\/"))
    return graph


def comparison_year(value: str) -> int | None:
    return int(value) if len(value) == 4 and value.isascii() and value.isdecimal() else None


@app.get("/history-chart", response_class=HTMLResponse, include_in_schema=False)
async def history_chart(request: Request, measure: str = "depth", compare: str = ""):
    if measure not in snow_history.MEASURES:
        measure = "depth"
    compare_year = comparison_year(compare)
    history, _ = await caches["history"].get()
    graph = history_graph(history, measure, compare_year)
    return templates.TemplateResponse(request, "history_chart.html", {
        "graph": graph,
        "measures": snow_history.MEASURES,
    }, status_code=200 if graph else 503)


@app.get("/", response_class=HTMLResponse)
async def home(request: Request, measure: str = "depth", compare: str = "", sky: str = ""):
    """`sky` lets you preview a background, e.g. /?sky=snow or /?sky=clear-night"""
    return await render_report(request, measure, compare, sky, {})


@app.post("/resort-refresh", include_in_schema=False)
async def resort_refresh(request: Request, measure: str = "depth", compare: str = "", sky: str = ""):
    """Render only for this browser when the server could not reach Epic.
    Browser observations never enter the shared caches.
    """
    if request.headers.get("content-type") != "application/json":
        raise HTTPException(415)
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > 160_000:
            raise HTTPException(413)
        raw.extend(chunk)
    try:
        observations = json.loads(raw)
    except (ValueError, RecursionError):
        raise HTTPException(400)
    if not isinstance(observations, dict):
        raise HTTPException(400)
    try:
        response = await render_report(request, measure, compare, sky, observations)
    except UnicodeEncodeError:  # text that can't be written on a page
        raise HTTPException(400)
    return JSONResponse({"html": response.body.decode()}, headers={"Cache-Control": "private, no-store"})


async def render_report(request: Request, measure: str, compare: str, sky: str, observations: dict):
    if measure not in snow_history.MEASURES:
        measure = "depth"
    compare_year = comparison_year(compare)

    keys = list(caches)
    results = dict(zip(keys, await asyncio.gather(*(caches[k].get() for k in keys))))
    errors = [err for key, (_, err) in results.items()
              if err and key not in events.SOURCES and not key.startswith("report:") and key != "vail:conditions"]
    now = datetime.now(resort_reports.MOUNTAIN)
    report_date = now.date()
    vail_feed, _ = results.get("vail:conditions", (None, None))
    # Prefer fresh server observations. Merge missing fields independently.
    if isinstance(observations.get("vail"), dict):
        try:
            incoming = resort_reports.parse_vail_feed(observations["vail"])
        except (ValueError, OverflowError, AttributeError, TypeError):
            incoming = None
        if incoming:
            cached = vail_feed or resort_reports.VailFeed(None, None)
            vail_feed = resort_reports.VailFeed(
                cached.snow if cached.snow and cached.snow.is_recent(report_date) else incoming.snow,
                cached.current if cached.current and cached.current.is_recent(now) else incoming.current,
                cached.forecast or incoming.forecast,
            )
    official_reports = {}
    for p in PLACES:
        if p.key == "vail" and vail_feed:
            report = vail_feed.snow
        else:
            report, _ = results.get(f"report:{p.key}", (None, None))
        if p.key == "beaver-creek" and isinstance(observations.get(p.key), dict) and not (
            report and report.is_recent(report_date)
        ):
            try:
                report = resort_reports.parse_epic(observations[p.key])
            except (ValueError, KeyError, AttributeError, TypeError, OverflowError):
                report = None
        if report and report.is_recent(report_date):
            official_reports[p.key] = report
    event_feeds = {key: results.get(key, (None, None))[0] for key in events.SOURCES}
    event_days = events.calendar(events.vail_today(), event_feeds["vail_events"] or [], event_feeds["library_events"] or [])
    event_notes = [caches[key].error for key in events.SOURCES if key in caches and caches[key].error]

    forecasts = results["forecasts"][0] or {}
    places = []
    for p in PLACES:
        data = forecasts.get(p.key)
        summary = None
        if data:
            try:
                summary = weather.summarize(data)
            except (LookupError, ValueError, TypeError, AttributeError):
                logging.exception("could not read forecast for %s", p.name)
        places.append({"place": p, "w": summary})

    history, _ = results["history"]
    graph = history_graph(history, measure, compare_year)

    hourly = None
    main_w = places[0]["w"]
    if main_w and main_w["hours"]:
        hours = main_w["hours"]
        hourly = {
            "svg": Markup(chart.hourly_chart(hours)),
            "svg_small": Markup(chart.hourly_chart(hours, compact=True)),
            "total": round(sum(h["snow"] for h in hours), 1),
            "window": weather.snow_window(hours),
        }

    models = None
    if results["models"][0]:
        try:
            models = weather.models_summary(results["models"][0])
        except (LookupError, ValueError, TypeError, AttributeError):
            logging.exception("could not read the forecast models")

    season = None
    if history:
        try:
            today = events.vail_today()
            season = once_per_history(history, (today, "season"), lambda: snow_history.season_stats(history, today))
        except (LookupError, ValueError, TypeError, AttributeError):
            logging.exception("could not work out season stats")

    i70_data = results["i70"][0] if "i70" in results else None
    drive_info = (results["drive"][0] if "drive" in results else None) or {"denver": None, "ege": drive.from_airport([])}

    current = weather.vail_header(main_w, vail_feed.current if vail_feed else None, now)
    scene = current["scene"] if current else {"name": "cloudy", "night": False}
    sky_preview = False
    if sky:  # preview override
        name, _, when = sky.partition("-")
        if name == "heavy":
            name, _, when = "heavy-snow", "", when.replace("snow", "").strip("-")
        if name in set(weather.SCENES.values()):
            scene = {"name": name, "night": when == "night"}
            sky_preview = True

    vail_report = official_reports.get("vail")
    if vail_report:
        snowpack = (vail_report.base_inches, vail_report.inches, vail_report.seven_day_inches)
    else:
        snowpack = (main_w["base_depth"], main_w["snow_24h"], None) if main_w else (None, None, None)
    # Like ?sky=, /?snow=0 to /?snow=7 previews a depth.
    preview = request.query_params.get("snow", "")
    chalet_snow = int(preview) if preview in list("01234567") else chalet.snow_level(*snowpack)

    return templates.TemplateResponse(request, "index.html", {
        "chalet_snow": chalet_snow,
        "app_version": APP_VERSION,
        "missing_resorts": {
            key: resort_reports.EPIC_WEATHER.format(identifier)
            for key, identifier in resort_reports.EPIC_IDS.items()
            if key not in official_reports or (
                key == "vail" and (not current or current["source"] != "Vail Mountain" or not vail_feed.forecast)
            )
        },
        "main": places[0],
        "current": current,
        "vail_days": weather.vail_days(
            vail_feed.forecast if vail_feed else (), report_date, main_w["days"] if main_w else [],
        ),
        "comparison_periods": weather.comparison_periods(places),
        "official_reports": official_reports,
        "graph": graph,
        "hourly": hourly,
        "models": models,
        "season": season,
        "station": snow_history.STATION_NAME,
        "measures": snow_history.MEASURES,
        "airport": results["airport"][0],
        "i70": i70_data,
        "drive": drive_info["denver"],
        "ege_drive": drive_info["ege"],
        "avy": results["avalanche"][0],
        "i70_configured": bool(COTRIP_API_KEY),
        "errors": errors,
        "links": EXTRA_LINKS,
        "places": PLACES,
        "scene": scene,
        "sky_preview": sky_preview,
        "vail_closing_date": VAIL_CLOSING_DATE,
        "event_days": event_days,
        "event_notes": event_notes,
        "event_sources": events.SOURCES.values(),
        "event_feeds_available": any(feed is not None for feed in event_feeds.values()),
        "mountain": mountain_report.view(datetime.now(resort_reports.MOUNTAIN)),
    }, headers={"Cache-Control": "no-cache"})
