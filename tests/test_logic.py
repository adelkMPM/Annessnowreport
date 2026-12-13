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


# ---------- wind ----------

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
    assert (z["level"], z["name"], z["advice"], z["link"]) == (3, "Considerable", "Careful", avalanche.FORECAST_LINK)
    data["features"][1]["properties"]["danger_level"] = -1
    assert avalanche.zone_danger(data, (1, 1))["level"] == 0
    assert avalanche.zone_danger(data, (100, 100)) is None


def test_zone_danger_odd_data_and_unsafe_links():
    data = {"features": [{"geometry": SQUARE, "properties": {
        "danger_level": 2, "travel_advice": 7, "link": "javascript:alert(1)"}}]}
    z = avalanche.zone_danger(data, (1, 1))
    assert (z["advice"], z["link"]) == ("", avalanche.FORECAST_LINK)
    data["features"][0]["properties"]["link"] = "https://avalanche.state.co.us/forecasts"
    assert avalanche.zone_danger(data, (1, 1))["link"] == "https://avalanche.state.co.us/forecasts"
    assert avalanche.zone_danger({"features": [{"geometry": SQUARE, "properties": None}]}, (1, 1)) is None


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
        {"properties": {"name": "Silverthorne to Frisco", "travelTime": 600, "averageTravelTime": 540}},
        {"properties": {"name": "C-470 to Vail (westbound)", "travelTime": 6720, "averageTravelTime": 6000}},
        {"properties": {"name": "Pueblo to Walsenburg", "travelTime": 60}},  # not our corridor
    ]}
    found = drive.routes(data)
    assert len(found) == 2
    h = drive.headline(found)
    assert h["name"] == "Denver → Vail (westbound)"
    assert (h["now"], h["usual"], h["slow"]) == ("1 hr 52 min", "1 hr 40 min", False)  # 12 min late
    found[1]["now"] = 120
    assert drive.headline(found)["slow"] is True


def test_drive_short_stretch_in_seconds_is_not_read_as_hours():
    # A 300-second (5 minute) stretch in a feed that counts seconds.
    data = {"features": [
        {"properties": {"name": "Vail Pass to Vail", "travelTime": 300, "averageTravelTime": 240}},
        {"properties": {"name": "Denver to Vail", "travelTime": 6720}},
    ]}
    short = drive.routes(data)[0]
    assert (short["now"], short["usual"]) == (5, 4)
    # A feed in minutes stays in minutes.
    data = {"features": [{"properties": {"name": "Denver to Vail", "travelTime": 112, "averageTravelTime": 100}}]}
    assert drive.routes(data)[0]["now"] == 112


def test_drive_from_airport():
    vail = {"name": "Denver to Vail", "now": 110, "usual": 100}
    ege = {"name": "Eagle County Regional Airport to Vail", "now": 52, "usual": 36}
    reverse = {"name": "Vail to Eagle County Regional Airport", "now": 33, "usual": 40}
    partial = {"name": "Eagle to Vail", "now": 28, "usual": 30}
    # no live EGE route: the usual time
    fallback = drive.from_airport([vail, reverse, partial])
    assert fallback["now"] == "about 40 min" and fallback["live"] is False
    # live EGE route: 52 now vs 36 usual = 16 min late -> slow
    out = drive.from_airport([vail, reverse, partial, ege])
    assert out["live"] is True
    assert out["now"] == "52 min" and out["usual"] == "36 min" and out["slow"] is True
    # the Denver headline never picks the airport route
    assert drive.headline([vail, ege])["name"] == "Denver → Vail"
    assert drive.headline([ege]) is None


def test_drive_nice_name():
    assert drive.nice_name("070W260 DEN/C-470 (VMS) to Vail") == "Denver → Vail"
    assert drive.nice_name("Eagle to Vail") == "Eagle → Vail"
    assert drive.nice_name("Silverthorne") == "Silverthorne"


def _segment(conditions, name="I-70, between Exit 205: Silverthorne and Exit 228: Georgetown"):
    return {"type": "Feature", "properties": {
        "name": name, "routeName": "I-70", "primaryMP": 212.5, "secondaryMP": 226.9,
        "currentConditions": conditions}}


def test_road_conditions_use_reported_condition_not_forecast():
    forecast = {"conditionId": 47, "conditionDescription": "forecast text included", "sourceType": "NDFD",
                "additionalData": "Patchy Blowing Snow. Wind gusts of up to 40 mph are expected."}
    dry = {"conditionId": 17, "conditionDescription": "3 - dry", "sourceType": "OPERATOR"}
    icy = {"conditionId": 5, "conditionDescription": "icy spots", "sourceType": "OPERATOR"}
    # dry road with a snowy forecast: no alert (this was the false alarm)
    assert i70.to_alert("roadConditions", _segment([forecast, dry])) is None
    a = i70.to_alert("roadConditions", _segment([icy, forecast]))
    assert a["level"] == "caution"
    assert a["text"] == "Icy spots. Forecast: Patchy Blowing Snow. Wind gusts of up to 40 mph are expected."
    assert a["where"] == "Between Exit 205: Silverthorne and Exit 228: Georgetown"
    # west of Eagle (mile 100): ignored
    far = _segment([icy]); far["properties"]["primaryMP"], far["properties"]["secondaryMP"] = 100, 110
    assert i70.to_alert("roadConditions", far) is None


def test_drive_real_cdot_shape():
    data = {"type": "FeatureCollection", "features": [
        {"properties": {"name": "070E177 Vail (VMS) to DEN/C-470", "travelTime": 4680,
                        "segmentParts": [{"route": "I-70E", "startMarker": 177.0, "endMarker": 259.8}]}},
        {"properties": {"name": "070W260 DEN/C-470 (VMS) to Vail", "travelTime": 4980,
                        "segmentParts": [{"route": "I-70W", "startMarker": 260.0, "endMarker": 177.0}]}},
        {"properties": {"name": "070W266 Kipling to Vail", "travelTime": 5340,
                        "segmentParts": [{"route": "I-70W", "startMarker": 266.0, "endMarker": 177.0}]}},
    ]}
    h = drive.headline(drive.routes(data))
    # westbound wins; 4980 s = 83 min; usual = 83 miles at 60 mph = 83 min
    assert h["name"] == "Denver → Vail"
    assert h["now"] == "1 hr 23 min" and h["usual"] == "1 hr 23 min" and h["slow"] is False


# ---------- sunrise, next 48 hours ----------

def test_sun_times():
    from datetime import date
    daily = {"time": ["2026-12-07", "2026-12-08"], "sunrise": ["2026-12-07T07:12", "2026-12-08T07:13"],
             "sunset": ["2026-12-07T16:41", "2026-12-08T16:41"]}
    # 7:13 AM to 4:41 PM = 9 h 28 m
    assert weather.sun_times(daily, date(2026, 12, 8)) == {"rise": "7:13 AM", "set": "4:41 PM", "daylight": "9 h 28 m"}
    assert weather.sun_times({}, date(2026, 12, 8)) is None


def test_next_hours_starts_at_current_hour():
    from datetime import datetime
    hourly = {"time": ["2026-12-08T16:00", "2026-12-08T17:00", "2026-12-08T18:00", "2026-12-08T19:00"],
              "snowfall": [9, 0.25, None, 0.5], "temperature_2m": [20, 19.6, 18, 17], "wind_gusts_10m": [5, 6, 7, 8]}
    hours = weather.next_hours(hourly, datetime(2026, 12, 8, 17, 30), count=2)
    assert [h["time"].hour for h in hours] == [17, 18]       # 4 pm is past; stops after 2
    assert [h["snow"] for h in hours] == [0.25, 0]            # missing snow counts as 0
    assert hours[0]["temp"] == 20 and hours[0]["gust"] == 6


# ---------- forecast confidence ----------

def test_agreement_levels():
    assert weather.agreement([0.2, 0.5, 0.0])[0] == "none"       # nobody has 1"
    assert weather.agreement([4, 5, 6])[0] == "agree"            # spread 2 <= 45% of 5 = 2.25
    assert weather.agreement([0.5, 1, 1.5])[0] == "agree"        # spread 1 <= the 1" minimum
    assert weather.agreement([3, 5, 7])[0] == "mostly"           # spread 4 <= 80% of 5 = 4
    assert weather.agreement([1, 5, 9])[0] == "disagree"         # spread 8 > 4


def test_models_summary():
    data = {"daily": {
        "time": ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"],
        "snowfall_sum_gfs_seamless": [5, 1, 2, 3, 4],
        "snowfall_sum_ecmwf_ifs025": [5, 2, 2, 2, 0],
        "snowfall_sum_gem_seamless": [5, None, 2, 2, 2],   # missing a day: left out
    }}
    out = weather.models_summary(data)
    three = out["windows"][0]
    # today (index 0) is skipped: GFS 1+2+3 = 6, ECMWF 2+2+2 = 6
    assert three["label"] == "Next 3 days" and three["span"] == "Wed–Fri"
    assert [(m["short"], m["total"]) for m in three["models"]] == [("GFS", 6), ("ECMWF", 6)]
    assert three["range"] == "6" and three["level"] == "agree"
    seven = out["windows"][1]           # only 4 days left in the data: Wed-Sat
    assert seven["span"] == "Wed–Sat"
    assert [m["total"] for m in seven["models"]] == [10, 6]
    assert seven["range"] == "6–10" and [m["bar"] for m in seven["models"]] == [100, 60]


# ---------- season so far ----------

def test_season_date_round_trip():
    from datetime import date
    for d in (date(2026, 10, 1), date(2026, 12, 8), date(2028, 2, 28), date(2028, 3, 1), date(2027, 6, 30)):
        assert sh.season_date(sh.season_start_year(d), sh.season_day(d)) == d


def test_daily_gains_ignores_wobble_and_long_gaps():
    vals = [0, 2, 2.5, None, 6, 5, 5.8, None, None, None, None, 20]
    # +2 (day 1); +0.5 ignored; 2.5 -> 6 across one gap = +3.5 (day 4); +0.8 ignored;
    # 5.8 -> 20 is 5 days later: too long a gap, ignored
    assert sh.daily_gains(vals, 11) == [(1, 2), (4, 3.5)]
    assert sh.daily_gains(vals, 3) == [(1, 2)]


def test_season_stats():
    from datetime import date, timedelta
    depth = {}
    # this season (2026-27): 0 on Oct 1, storm of 3+5 = 8" ending Oct 3, then +2" on Oct 6
    for d, v in [(1, 0), (2, 3), (3, 8), (4, 8), (5, 7), (6, 9)]:
        depth[date(2026, 10, d)] = v
    # one past season with 4" by the same date (normal = 4)
    for d, v in [(1, 0), (2, 4), (3, 4), (4, 4), (5, 4), (6, 4), (7, 4)]:
        depth[date(2025, 10, d)] = v
    out = sh.season_stats({"SNWD": depth}, date(2026, 10, 6))
    assert out["new_snow"] == 10 and out["normal"] == 4 and out["pct"] == 250
    assert out["storm"] == {"amount": 8, "ending": date(2026, 10, 3)}
    # last 4"+ day: Oct 3 (+5), 3 days ago
    assert out["powder"] == {"date": date(2026, 10, 3), "amount": 5, "days_ago": 3}
    assert out["as_of"] == date(2026, 10, 6)


def test_snow_window():
    from datetime import datetime, timedelta
    start = datetime(2026, 12, 9, 0)
    snow = [0, 0.1, 0.3, 0.4, 0.2, 0, 0, 0, 0, 0]        # 1 am - 5 am is the snowy stretch
    hours = [{"time": start + timedelta(hours=i), "snow": s} for i, s in enumerate(snow)]
    # best 3-hour stretch: 2-4 am = 0.3 + 0.4 + 0.2 = 0.9 (1-3 am is only 0.8)
    assert weather.snow_window(hours, span=3) == "Wed 2 AM–5 AM"
    assert weather.snow_window([{"time": start, "snow": 0.2}], span=3) is None   # under 1/2 inch


def test_i70_closures_that_are_over_or_only_possible_are_not_closed():
    for text in ("I-70 westbound has reopened following an earlier closure",
                 "Intermittent closures possible for avalanche control",
                 "Code 15 passenger vehicle chain law, expect closures",
                 "Rolling closures between Exit 205 and Exit 216"):
        assert i70.classify(text) != "closed", text
    assert i70.classify("Westbound I 70 closed at Exit 180, right lane blocked") == "closed"
    assert i70.classify("Closed between Exit 205 and Exit 216, expected to reopen at 5 PM") == "closed"
    assert i70.is_i70({"routeName": "", "roadName": "I-70"})


def test_i70_full_closures_are_not_mistaken_for_lane_closures():
    from app.i70 import classify
    assert classify("I-70 westbound: road closed between Exit 190 and Exit 180 due to a crash") == "closed"
    assert classify("Closed between Exit 205 and Exit 216") == "closed"
    assert classify("Eastbound I-70 closed at Exit 176 for safety closure") == "closed"
    assert classify("All lanes closed, right lane expected to reopen soon") == "closed"
    assert classify("Right lane closed between Exit 190 and Exit 180") == "caution"
    assert classify("Exit 176 off-ramp closed") == "caution"
    assert classify("Shoulder closure for maintenance") == "caution"
    assert classify("Traction law in effect") == "chain"
    assert classify("Dry roads") == "info"


def test_resort_reports_give_measured_base_depth_and_7_day_snow():
    from app.resort_reports import parse_aspen, parse_copper, parse_epic
    epic = parse_epic({"snowReport": {
        "reportDateTimeAsDate": "2026-12-13T12:36:00+00:00", "snowConditions": "Snow Groomed",
        "newSnowReadings": {"twentyFourHours": {"snowReading": "1in"}, "sevenDays": {"snowReading": "15in"}},
        "baseSnowReadings": {"summit": {"snowReading": "0in"}, "midMountain": {"snowReading": "26in"}},
        "seasonSnowfall": {"snowReading": "61in"}}})
    assert (epic.inches, epic.seven_day_inches, epic.base_inches, epic.season_inches, epic.conditions) == \
        ("1", 15.0, 26.0, 61.0, "Snow Groomed")
    copper = parse_copper("Published Date: 2026-12-13 05:00:00\n24 Hour Total: 1 inch\nBase Depth: 23\n7 Day Total: 8 inches\n")
    assert (copper.base_inches, copper.seven_day_inches) == (23.0, 8.0)
    aspen = parse_aspen({"snow24Hours": {"inches": "1"}, "snowBase": {"inches": "24"}, "snow7Days": {"inches": "7"},
                         "lastUpdated": "01:03 AM Dec 13, 2026"})
    assert (aspen.base_inches, aspen.seven_day_inches) == (24.0, 7.0)
    # a report without these numbers still works; the page falls back to estimates
    assert parse_copper("Published Date: 2026-12-13 05:00:00\n24 Hour Total: 0 inches\n").base_inches is None
