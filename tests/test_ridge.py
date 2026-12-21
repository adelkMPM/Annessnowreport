from pathlib import Path

from jinja2 import Environment, FileSystemLoader


def test_chairlift_renders_both_cable_routes():
    templates = Path(__file__).resolve().parents[1] / "app" / "templates"
    env = Environment(loader=FileSystemLoader(templates), autoescape=True)
    html = env.get_template("ridge.html").render(
        scene={"name": "cloudy", "night": False},
        url_for=lambda endpoint, path: path,
        reported_vail_snow=0,
    )
    for route in ("lift-up", "lift-down"):
        assert f'id="{route}"' in html
        assert f'<mpath href="#{route}"' in html
