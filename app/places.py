"""The ski areas shown on the site. Edit this list to add or remove places.

Coordinates and elevation point at mid-mountain, so forecasts describe the
slopes rather than the town at the bottom.
"""
from dataclasses import dataclass
from zoneinfo import ZoneInfo

# Vail's time zone; every date and time on the site is in Mountain Time.
MOUNTAIN = ZoneInfo("America/Denver")


@dataclass(frozen=True)
class Place:
    key: str
    name: str
    lat: float
    lon: float
    elevation_m: int  # mid-mountain height in meters, used by the forecast
    snow_report_url: str  # the resort's own snow report
    cams_url: str  # the resort's own webcam page


PLACES = [
    Place(
        "vail", "Vail", 39.6061, -106.3550, 3050,
        "https://www.vail.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx",
        "https://www.vail.com/the-mountain/mountain-conditions/mountain-cams.aspx",
    ),
    Place(
        "beaver-creek", "Beaver Creek", 39.6042, -106.5165, 3000,
        "https://www.beavercreek.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx",
        "https://www.beavercreek.com/the-mountain/mountain-conditions/mountain-cams.aspx",
    ),
    Place(
        "copper", "Copper Mountain", 39.5022, -106.1511, 3300,
        "https://www.coppercolorado.com/the-mountain/conditions-weather/snow-report/",
        "https://www.coppercolorado.com/the-mountain/webcams/",
    ),
    Place(
        "aspen-mountain", "Aspen Mountain", 39.1680, -106.8240, 2930,
        "https://www.aspensnowmass.com/four-mountains/aspen-mountain/snow-and-grooming-report",
        "https://www.aspensnowmass.com/four-mountains/aspen-mountain/mountain-cams/aspen-mountain-snow-stake",
    ),
]

# Other useful links shown in the "Cameras & links" section.
EXTRA_LINKS = [
    ("I-70 road cameras & map (CDOT COtrip)", "https://www.cotrip.org/"),
    ("EGE arrivals & departures (FlightAware)", "https://www.flightaware.com/live/airport/KEGE"),
    ("National airport status (FAA)", "https://nasstatus.faa.gov/"),
    ("Vail forecast (National Weather Service)",
     "https://forecast.weather.gov/MapClick.php?lat=39.6061&lon=-106.355"),
]
