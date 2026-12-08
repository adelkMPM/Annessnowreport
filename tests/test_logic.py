"""Small hand-checked examples for every calculation."""
from datetime import date

from app import airport, chart, i70, snow_history as sh, weather


# ---------- snow history ----------

def test_season_day_and_year():
    assert sh.season_day(date(2026, 10, 1)) == 0
    assert sh.season_day(date(2026, 11, 1)) == 31
    assert sh.season_day(date(2027, 1, 1)) == 92
    assert sh.season_day(date(2027, 3, 1)) == 151
    assert sh.season_day(date(2028, 3, 1)) == 151  # leap year lines up too
    assert sh.season_day(date(2028, 2, 29)) is None
    assert sh.season_day(date(2027, 6, 30)) == 272
    assert sh.season_day(date(2027, 7, 1)) is None
    assert sh.season_start_year(date(2027, 2, 1)) == 2026
    assert sh.season_start_year(date(2026, 10, 5)) == 2026
    assert sh.season_label(2026) == "2026–27"


def test_by_season_and_combine():
    values = {
        date(2024, 10, 1): 2.0, date(2024, 10, 2): 4.0,
        date(2025, 10, 1): 6.0, date(2025, 10, 2): None,
    }
    seasons = sh.by_season(values)
    assert seasons[2024][:2] == [2.0, 4.0]
    assert seasons[2025][:2] == [6.0, None]
    avg = sh.combine(seasons, [2024, 2025])
    assert avg[0] == 4.0  # (2 + 6) / 2
    assert avg[1] == 4.0  # only one of two seasons has a value; half is enough
    assert avg[2] is None  # nobody has a value
    med = sh.combine({1: [1.0] + [None] * 272, 2: [2.0] + [None] * 272, 3: [9.0] + [None] * 272},
                     [1, 2, 3], how="median")
    assert med[0] == 2.0


def test_build_graph_percent_of_normal():
    # This season: 5 in on Oct 2. Previous 10 seasons: 10 in on Oct 2 every year.
    hist = {"SNWD": {}, "WTEQ": {}}
    for y in range(2016, 2026):
        hist["SNWD"][date(y, 10, 2)] = 10.0
    hist["SNWD"][date(2026, 10, 2)] = 5.0
    g = sh.build_graph(hist, "depth", date(2026, 10, 3))
    assert g["day_index"] == 1
    assert g["day_label"] == "Oct 2"
    assert g["pct_of_normal"] == 50
    assert g["rows"][0]["value"] == 5.0
    assert g["rows"][2]["value"] == 10.0  # 10-season average
    # compare picks up an old season, but not this/last season
    g = sh.build_graph(hist, "depth", date(2026, 10, 3), compare=2018)
    assert g["lines"][-1]["label"] == "Compare: 2018–19"
    g = sh.build_graph(hist, "depth", date(2026, 10, 3), compare=2025)
    assert len(g["lines"]) == 4


# ---------- weather ----------

def _om(now, hourly_times, hourly_snow):
    return {
        "current": {"time": now, "temperature_2m": 20.4, "weather_code": 73, "wind_speed_10m": 7.6},
        "hourly": {"time": hourly_times, "snowfall": hourly_snow},
        "daily": {
            "time": ["2026-12-07", "2026-12-08", "2026-12-09"],
            "weather_code": [0, 73, 3],
            "temperature_2m_max": [30, 25.6, 28], "temperature_2m_min": [10, 4.4, 8],
            "snowfall_sum": [0, 3.26, None], "precipitation_probability_max": [0, 80, 10],
            "wind_speed_10m_max": [5, 12, 8],
        },
    }


def test_summarize_snow_totals():
    times = ["2026-12-01T12:00",  # 7 days + 0h before now: outside the 7 days (start is exclusive)
             "2026-12-05T12:00",  # within 7 days, not 24h
             "2026-12-07T13:00",  # within 24h
             "2026-12-08T12:00",  # exactly now: counts as past
             "2026-12-08T13:00",  # future
             "2026-12-15T12:00",  # exactly 7 days ahead: counts
             "2026-12-15T13:00"]  # beyond 7 days
    snow = [9, 1, 0.5, 0.25, 2, 3, 100]
    s = weather.summarize(_om("2026-12-08T12:00", times, snow))
    assert s["snow_24h"] == 0.8   # 0.5 + 0.25 = 0.75, rounded
    assert s["snow_7d"] == 1.8    # 1 + 0.5 + 0.25 = 1.75
    assert s["snow_next_7d"] == 5.0  # 2 + 3
    assert s["temp"] == 20 and s["text"] == "Snow"
    assert [d["name"] for d in s["days"]] == ["Today", "Wed"]  # yesterday dropped
    assert s["days"][0]["snow"] == 3.3  # 3.26 rounded
    assert s["days"][1]["snow"] == 0


def test_snow_bars_and_scene():
    s = weather.summarize(_om("2026-12-08T12:00", ["2026-12-08T12:00"], [0]))
    # days: 3.26" and 0" -> tallest day fills the bar; never scaled below 2"
    assert [d["bar"] for d in s["days"]] == [100, 0]
    data = _om("2026-12-08T12:00", ["2026-12-08T12:00"], [0])
    data["daily"]["snowfall_sum"] = [0, 0.5, 1.0]
    assert [d["bar"] for d in weather.summarize(data)["days"]] == [25, 50]  # 0.5/2, 1/2
    assert s["scene"] == {"name": "snow", "night": False}  # code 73
    assert weather.scene(0, False) == {"name": "clear", "night": True}
    assert weather.scene(86)["name"] == "heavy-snow"
    assert weather.scene(66)["name"] == "rain"  # freezing rain
    assert weather.scene(None)["name"] == "cloudy"
    data["current"]["weather_code"], data["current"]["is_day"] = 0, 0
    assert weather.summarize(data)["icon"] == "clear-night"


def test_describe_unknown_code():
    assert weather.describe(None)[0] == "—"
    assert weather.describe(1234)[0] == "—"


# ---------- I-70 ----------

def _feature(route, text, start=None, end=None, coords=None):
    props = {"routeName": route, "travelerInformationMessage": text, "direction": "Westbound"}
    if start is not None:
        props["startMarker"], props["endMarker"] = start, end
    f = {"type": "Feature", "properties": props}
    if coords:
        f["geometry"] = {"type": "LineString", "coordinates": coords}
    return f


def test_i70_filtering_and_levels():
    items = [
        _feature("I-70", "I-70 closed between Vail and Copper due to safety closure", 176, 195),
        _feature("I-70", "Passenger vehicle traction law in effect", 205, 216),
        _feature("I-70", "Right lane closed due to crash", 250, 250),
        _feature("I-70", "Crash", 100, 101),             # west of Eagle: ignored
        _feature("I-70B", "Road closed", 5, 6),           # business loop: ignored
        _feature("US-6", "Road closed", 180, 181),        # other road: ignored
        _feature("I-70", "Crash near Silverthorne", coords=[[-106.07, 39.63], [-106.06, 39.63]]),
    ]
    alerts = [a for a in (i70.to_alert("incidents", f) for f in items) if a]
    assert [a["level"] for a in alerts] == ["closed", "chain", "caution", "caution"]
    assert alerts[0]["where"] == "Miles 176–195"
    assert alerts[2]["where"] == "Mile 250"
    assert i70.summarize(alerts)["status"] == "closed"
    assert i70.summarize(alerts[1:])["status"] == "warning"
    assert i70.summarize([])["status"] == "clear"


def test_i70_road_conditions_skip_dry():
    dry = _feature("I-70", "Dry", 180, 190)
    icy = _feature("I-70", "Icy spots", 180, 190)
    assert i70.to_alert("roadConditions", dry) is None
    assert i70.to_alert("roadConditions", icy)["level"] == "caution"


def test_features_shapes():
    assert i70.features({"features": [{"a": 1}]}) == [{"a": 1}]
    assert i70.features([{"a": 1}]) == [{"a": 1}]
    assert i70.features({"data": [{"a": 1}]}) == [{"a": 1}]
    assert i70.features({}) == []


# ---------- airport ----------

FAA_XML = """<AIRPORT_STATUS_INFORMATION><Update_Time>Tue Dec 8 22:59:53 2026 GMT</Update_Time>
<Delay_type><Name>Ground Stop Programs</Name><Ground_Stop_List><Program>
<ARPT>EGE</ARPT><Reason>snow/ice</Reason><End_Time>5:30 pm MST</End_Time></Program></Ground_Stop_List></Delay_type>
<Delay_type><Name>General Arrival/Departure Delay Info</Name><Arrival_Departure_Delay_List><Delay>
<ARPT>DEN</ARPT><Reason>wind</Reason><Arrival_Departure Type="Arrival"><Min>16 minutes</Min><Max>30 minutes</Max>
<Trend>Increasing</Trend></Arrival_Departure></Delay></Arrival_Departure_Delay_List></Delay_type>
</AIRPORT_STATUS_INFORMATION>"""


def test_faa_finds_only_ege():
    out = airport.parse_faa(FAA_XML)
    assert out["updated"].startswith("Tue Dec 8")
    assert len(out["events"]) == 1
    e = out["events"][0]
    assert e["kind"] == "Ground Stop Programs"
    assert ("Reason", "snow/ice") in e["details"]
    assert ("Until", "5:30 pm MST") in e["details"]
    assert airport.parse_faa(FAA_XML, "DEN")["events"][0]["details"][1] == ("From", "16 minutes")


# ---------- chart ----------

def test_nice_scale():
    assert chart.nice_scale(0) == (1, 1)
    assert chart.nice_scale(4.4) == (5, 1)
    assert chart.nice_scale(23) == (25, 5)
    assert chart.nice_scale(74) == (80, 20)


def test_chart_breaks_lines_at_gaps():
    values = [1, 2, None, 3] + [None] * (sh.SEASON_DAYS - 4)
    svg = chart.line_chart([{"label": "A & B", "values": values, "color": "#000"}], "in", marker=3)
    assert svg.count("<polyline") == 2
    assert "A &amp; B" in svg


# ---------- best day & wind ----------

def _day(d, overnight, gust=10, high=25, icon="snow", text="Snow"):
    return {"date": d, "overnight": overnight, "gust": gust, "high": high, "icon": icon, "text": text}


def test_best_day_powder():
    from datetime import date, datetime
    days = [_day(date(2026, 12, 8), 0), _day(date(2026, 12, 9), 2.0, gust=50),
            _day(date(2026, 12, 10), 1.5, gust=10)]
    # Wed: 2.0*10 - (50-25)*0.4 = 10;  Thu: 1.5*10 - 0 = 15 -> Thu wins
    best = weather.best_day(days, datetime(2026, 12, 8, 7))
    assert best["name"] == "Thursday" and best["kind"] == "powder"
    assert best["reason"] == "1.5″ overnight, light wind"


def test_best_day_no_powder_picks_calm_sunny_day():
    from datetime import date, datetime
    days = [_day(date(2026, 12, 8), 0, gust=30, icon="clear", text="Clear"),
            _day(date(2026, 12, 9), 0.5, gust=5, icon="cloudy", text="Cloudy"),
            _day(date(2026, 12, 10), 0, gust=12, icon="partly", text="Partly cloudy")]
    best = weather.best_day(days, datetime(2026, 12, 8, 7))
    assert best["name"] == "Thursday" and best["kind"] == "calm"
    assert best["reason"] == "partly cloudy, light wind"
    # after noon, today no longer counts
    days[2]["gust"] = 45
    assert weather.best_day(days[:1], datetime(2026, 12, 8, 13)) is None


def test_wind_warning_levels():
    assert weather.wind_warning(None) is None
    assert weather.wind_warning(39) is None
    assert "holds possible" in weather.wind_warning(40)
    assert "closures likely" in weather.wind_warning(65)
    assert weather.wind_note(24) == "light wind"
    assert weather.wind_note(30) == "breezy, gusts 30 mph"


def test_overnight_snow_window():
    # 4 pm the day before through 9 am: 3 pm doesn't count, 9 am does, 10 am doesn't
    times = ["2026-12-08T15:00", "2026-12-08T17:00", "2026-12-09T03:00", "2026-12-09T09:00", "2026-12-09T10:00"]
    data = _om("2026-12-08T12:00", times, [5, 1, 2, 0.5, 7])
    wed = weather.summarize(data)["days"][1]
    assert wed["overnight"] == 3.5


# ---------- avalanche ----------

from app import avalanche, drive  # noqa: E402

SQUARE = {"type": "Polygon", "coordinates": [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
                                             [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]]}  # with a hole


def test_point_in_zone():
    assert avalanche.contains(SQUARE, (1, 1))
    assert not avalanche.contains(SQUARE, (5, 5))  # in the hole
    assert not avalanche.contains(SQUARE, (11, 1))
    multi = {"type": "MultiPolygon", "coordinates": [[[[20, 20], [30, 20], [30, 30], [20, 20]]], SQUARE["coordinates"]]}
    assert avalanche.contains(multi, (2, 8))


def test_zone_danger():
    data = {"features": [
        {"geometry": {"type": "Polygon", "coordinates": [[[50, 50], [60, 50], [60, 60], [50, 50]]]},
         "properties": {"danger_level": 4}},
        {"geometry": SQUARE, "properties": {"danger_level": 3, "travel_advice": "Careful ", "link": "x"}},
    ]}
    z = avalanche.zone_danger(data, (1, 1))
    assert (z["level"], z["name"], z["advice"], z["link"]) == (3, "Considerable", "Careful", "x")
    data["features"][1]["properties"]["danger_level"] = -1
    assert avalanche.zone_danger(data, (1, 1))["level"] == 0
    assert avalanche.zone_danger(data, (100, 100)) is None


# ---------- drive time ----------

def test_drive_minutes_and_format():
    assert drive._minutes(95) == 95          # minutes
    assert drive._minutes(5700) == 95        # seconds
    assert drive._minutes("x") is None and drive._minutes(0) is None
    assert drive.fmt(45) == "45 min"
    assert drive.fmt(112) == "1 hr 52 min"
    assert drive.fmt(120) == "2 hr"


def test_drive_headline_prefers_denver_to_vail():
    data = {"features": [
        {"properties": {"name": "Silverthorne to Frisco", "travelTime": 10, "averageTravelTime": 9}},
        {"properties": {"name": "C-470 to Vail (westbound)", "travelTime": 6720, "averageTravelTime": 6000}},
        {"properties": {"name": "Pueblo to Walsenburg", "travelTime": 60}},  # not our corridor
    ]}
    found = drive.routes(data)
    assert len(found) == 2
    h = drive.headline(found)
    assert h["name"] == "C-470 to Vail (westbound)"
    assert (h["now"], h["usual"], h["slow"]) == ("1 hr 52 min", "1 hr 40 min", False)  # 12 min late
    found[1]["now"] = 120
    assert drive.headline(found)["slow"] is True
