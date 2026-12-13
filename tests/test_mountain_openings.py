from datetime import datetime, timedelta, timezone

import pytest

from app.mountain import MOUNTAIN, STATUS_URL, TERRAIN_URL, MountainReport, Terrain


def fill_day(report, start, reading, skip=lambda checked: False):
    end = (start + timedelta(days=1)).timestamp()
    for stamp in range(int(start.timestamp()), int(end), 300):
        checked = datetime.fromtimestamp(stamp, MOUNTAIN)
        if not skip(checked):
            report.record_terrain(reading(checked), checked)


def yesterday_status(checked):
    return Terrain(
        lifts={"Daily lift": checked.hour == 12, "New lift": False},
        runs={"Daily run": checked.hour == 10, "New run": False, "Another new run": False,
              **({"Missing run": False} if checked.hour != 9 else {})},
        source=TERRAIN_URL,
        areas={"Daily bowl": checked.hour == 10, "New bowl": False},
    )


def today_status(source=TERRAIN_URL, active=True):
    return Terrain(
        lifts={"Daily lift": True, "New lift": active},
        runs={"Daily run": True, "New run": active, "Another new run": active, "Missing run": True},
        source=source,
        areas={"Daily bowl": True, "New bowl": active},
    )


def operations(report, now):
    return report.view(now)["operations"]


@pytest.mark.parametrize("date", [(2026, 12, 9), (2027, 3, 14), (2027, 11, 7)])
def test_new_openings_require_a_full_vail_day_of_closed_reports(date):
    report = MountainReport()
    yesterday = datetime(*date, tzinfo=MOUNTAIN)
    fill_day(report, yesterday, yesterday_status)
    morning = yesterday + timedelta(days=1, hours=9)
    report.record_terrain(today_status(), morning.astimezone(timezone.utc))

    view = operations(report, morning)
    assert view["previous_day_verified"]
    assert {item["name"] for item in view["openings"] if item["kind"] == "Lift"} == {"New lift"}
    assert {item["name"] for item in view["openings"] if item["kind"] == "Run"} == {"New run", "Another new run"}
    assert {item["name"] for item in view["openings"] if item["kind"] == "First run open"} == {"New bowl"}
    assert "Daily lift" in view["lifts"]
    assert {"Daily run", "Missing run"}.issubset(view["runs"])
    assert all(item["time"] == morning.isoformat() for item in view["openings"])


@pytest.mark.parametrize("skip", [
    lambda checked: checked.hour < 7,
    lambda checked: checked.hour == 23,
    lambda checked: checked.hour == 11,
])
def test_incomplete_history_does_not_mark_unverified_openings(skip):
    report = MountainReport()
    yesterday = datetime(2026, 12, 9, tzinfo=MOUNTAIN)
    fill_day(report, yesterday, yesterday_status, skip)
    morning = yesterday + timedelta(days=1, hours=9)
    report.record_terrain(today_status(), morning)
    assert not operations(report, morning)["previous_day_verified"]
    assert not operations(report, morning)["openings"]


def test_new_flags_follow_first_opening_and_do_not_survive_a_closure_or_rollover():
    report = MountainReport()
    yesterday = datetime(2026, 12, 9, tzinfo=MOUNTAIN)
    fill_day(report, yesterday, yesterday_status)
    morning = yesterday + timedelta(days=1, hours=9)

    report.record_terrain(today_status(source=STATUS_URL), morning - timedelta(minutes=5))
    assert not operations(report, morning)["openings"]
    report.record_terrain(today_status(), morning)
    assert operations(report, morning)["openings"]
    report.record_terrain(today_status(active=False), morning + timedelta(minutes=10))
    assert not operations(report, morning + timedelta(minutes=10))["openings"]
    report.record_terrain(today_status(), morning + timedelta(hours=1))
    assert all(item["time"] == morning.isoformat() for item in operations(report, morning + timedelta(hours=1))["openings"])
    report.record_terrain(today_status(), morning + timedelta(hours=4))
    assert not operations(report, morning + timedelta(hours=4))["openings"]
    # a reading from yesterday is too old to show at all: the page links to Vail's report instead
    assert operations(report, morning + timedelta(days=1)) is None
    assert operations(report, morning + timedelta(hours=6, minutes=59)) is not None


def test_vail_feed_reads_numeric_lift_status():
    import json
    from app.mountain import parse_official, reported_lifts
    assert reported_lifts([("A", 1), ("B", 0), ("C", "Open"), ("D", "closed"), ("", 1), ("E", None)]) == \
        {"A": True, "B": False, "C": True, "D": False}
    feed = {
        "Lifts": [{"Name": f"Lift {i}", "Status": 1 if i < 12 else 0} for i in range(34)],
        "GroomingAreas": [{"Name": "Lionshead", "Trails": [
            {"Name": f"Run {i}", "IsOpen": i < 74} for i in range(277)]}],
    }
    html = "<script>FR.TerrainStatusFeed = " + json.dumps(feed) + ";</script>"
    terrain = parse_official(html)
    assert sum(terrain.lifts.values()) == 12 and len(terrain.lifts) == 34
    assert sum(terrain.runs.values()) == 74


def test_vail_app_data_merges_maps_and_counts_open_lifts_and_runs():
    from app.mountain import APP_URL, parse_app

    def trail_map(lift_ids):
        return {
            "lifts": [{"data": {"id": i, "name": f"Lift {i}", "openingStatus": "OPEN" if i < 12 else "CLOSED"}}
                      for i in lift_ids],
            "trails": [{"data": {"id": 1000 + i, "name": f"Run {i}", "sector": "Mid-Vail" if i < 200 else "China Bowl",
                                 "openingStatus": "OPEN" if i < 76 else "CLOSED"}} for i in range(277)],
        }
    # the same lifts and runs show up on more than one trail map
    terrain = parse_app([trail_map(range(34)), trail_map(range(20))])
    assert terrain.source == APP_URL
    assert len(terrain.lifts) == 34 and sum(terrain.lifts.values()) == 12
    assert len(terrain.runs) == 277 and sum(terrain.runs.values()) == 76
    assert terrain.areas == {"Mid-Vail": True, "China Bowl": False}


def test_lifts_are_checked_less_often_overnight_but_within_the_gap_limit():
    from datetime import datetime
    from app import mountain
    day = mountain.terrain_refresh_seconds(datetime(2026, 12, 13, 9, 0, tzinfo=mountain.MOUNTAIN))
    night = mountain.terrain_refresh_seconds(datetime(2026, 12, 13, 23, 0, tzinfo=mountain.MOUNTAIN))
    assert (day, night) == (600, 1200)
    # a check, then one failed try (2-minute retry) must still fit in the gap limit
    assert night + 120 + 60 < mountain.MAX_TERRAIN_GAP
