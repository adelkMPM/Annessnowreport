"""The scene's pictures are named in scripts and templates, so check that each one exists."""
import re
from pathlib import Path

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
