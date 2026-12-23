from datetime import datetime

import pytest

from app.mountain import MOUNTAIN, parse_acreage

NOW = datetime(2026, 12, 22, 9, tzinfo=MOUNTAIN)


def page(day="Dec 22", acres="1,405 acres open"):
    # Trimmed from OnTheSnow's page, December 2026. The total comes before the open acres.
    return (f"<span>Snow Report Last Updated: {day}.</span>"
            '<div class="text-2xl">5,317<span class="ml-1">acres</span></div>'
            f'<div class="mt-1.5">{acres}</div>')


def test_reads_open_acres_not_the_total():
    assert parse_acreage(page(), NOW) == 1405
    assert parse_acreage(page(acres="1,405<!-- --> acres open"), NOW) == 1405


def test_yesterdays_report_still_counts():
    assert parse_acreage(page(day="Dec 21"), NOW) == 1405


@pytest.mark.parametrize("html", [page(day="Dec 20"), page(acres=""), page(acres="9,999 acres open")])
def test_rejects_old_missing_or_impossible_acreage(html):
    with pytest.raises(ValueError):
        parse_acreage(html, NOW)
