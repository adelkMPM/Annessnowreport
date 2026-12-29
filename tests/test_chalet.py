from pathlib import Path

from app import chalet

ART = Path(chalet.__file__).parent / "static" / "alpine" / "snow"


def test_roof_snow_by_hand():
    # 29" base, none today, 12" this week: 13.05 + 0 + 6 = 19.05
    assert round(chalet.roof_inches(29, 0, 12), 2) == 19.05
    # the same week after a 10" storm: 13.05 + 13 + 6 = 32.05
    assert round(chalet.roof_inches(29, 10, 22), 2) == 32.05


def test_storms_and_a_growing_base_both_add_snow():
    assert chalet.snow_level(29, 0, 12) == 1     # 8 extra inches: nearest coat is 6
    assert chalet.snow_level(29, 10, 22) == 3    # 21 extra: nearest is 19
    assert chalet.snow_level(29, 0, 22) == 2     # the day after, settling: 13 extra
    season = [chalet.snow_level(base, 0, 8) for base in (10, 30, 50, 70, 90, 110)]
    assert season == sorted(season) and season[0] == 0 and season[-1] >= 5
    assert chalet.snow_level(90, 24, 40) == 7


def test_missing_or_odd_reports_leave_the_painting_alone():
    assert chalet.snow_level(None, None, None) == 0
    assert chalet.snow_level(-5, "0", None) == 0


def test_every_coat_is_painted_for_every_sky():
    for sky in ("day", "dusk", "cloud", "night"):
        for level in range(1, len(chalet.COATS) + 1):
            assert (ART / f"{sky}-{level}.webp").is_file()
