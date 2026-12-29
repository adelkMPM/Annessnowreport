"""The scene's pictures are named in scripts and templates, so check that each one exists."""
import re
from datetime import datetime
from pathlib import Path

from jinja2 import Environment, FileSystemLoader

APP = Path(__file__).resolve().parents[1] / "app"
ART = APP / "static" / "alpine"


def test_every_animal_has_its_picture():
    rigs = re.search(r"const rigs = \{(.*?)\n  \};", (APP / "static/wildlife.js").read_text(encoding="utf-8"), re.S)[1]
    painted = re.findall(r'^    "([a-z-]+)": \{', rigs, re.M)
    rendered = re.findall(r"^      (\w+): \{ w:", (APP / "static/roam.js").read_text(encoding="utf-8"), re.M)
    assert len(painted) == 9 and rendered == ["porcupine", "ferret"]
    for name in painted + rendered + [f"{kind}-face" for kind in rendered]:
        assert (ART / "wild" / f"{name}.webp").is_file(), name


def test_every_landscape_has_a_matching_sky():
    zenith = re.search(r"set zenith = (\{.*?\})", (APP / "templates/ridge.html").read_text(encoding="utf-8"))[1]
    names = re.findall(r"'(\w+)': '#", zenith)
    assert sorted(names) == ["cloud", "day", "dusk", "night"]
    for name in names:
        assert (ART / f"{name}.webp").is_file() and (ART / f"{name}-sky.webp").is_file(), name
    assert (ART / "moon.webp").is_file()


def test_sunrise_and_sunset_mark_the_painting_that_hides_the_sun():
    env = Environment(loader=FileSystemLoader(APP / "templates"))
    env.globals["url_for"] = lambda name, path: "/static/" + path

    def landscape(hour, night=False, scene="clear"):
        html = env.get_template("ridge.html").render(
            scene={"name": scene, "night": night}, current={"as_of": datetime(2026, 12, 28, hour)},
            reported_vail_snow=0)
        return re.search(r'class="upper-sky landscape-(\w+)"', html)[1]
    assert [landscape(hour) for hour in (7, 12, 16)] == ["dusk", "day", "dusk"]
    assert landscape(17, night=True) == "night" and landscape(16, scene="snow") == "cloud"
    assert ".hero:has(.landscape-dusk) .sky .sun { display: none; }" in (APP / "static/style.css").read_text(encoding="utf-8")


def test_animals_wear_no_hats_or_gear():
    pages = [*(APP / "templates").glob("*.html"), APP / "static/style.css"]
    assert not [page.name for page in pages if re.search(r"critter-outfit|winter-cap|wild-gear|holiday_gear", page.read_text(encoding="utf-8"))]
