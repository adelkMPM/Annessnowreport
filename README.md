# Anne's Snow Report

One public page for Vail, Colorado and nearby ski areas (Beaver Creek, Copper Mountain, Aspen Mountain):

- Resort-reported 24-hour snow alongside modeled 7-day snowfall, base depth and forecasts (Open-Meteo)
- This season vs. past seasons graph from the USDA Vail Mountain snow station (SNOTEL #842)
- I-70 closures and chain laws from Denver to Eagle (CDOT COtrip, needs a free key)
- Eagle County Airport (EGE) FAA delay status
- Denver to Vail drive time vs. usual (CDOT COtrip, same key)
- Wind gusts and a lift-hold warning
- Next 48 hours hour by hour, forecast confidence across four weather models, sunrise and sunset
- Season so far: new snow vs. the 10-season average, biggest storm, days since the last 4″+ day
- Drive time from EGE to West Vail on the airport button
- Backcountry avalanche danger for the Vail & Summit County zone (CAIC, via avalanche.org)
- Rolling two-week Vail events calendar from Discover Vail and Vail Public Library
- Add to Home Screen on phones
- Links to each resort's cams, CDOT road cameras and the EGE flight board

There's no database and no login. The server collects data from free public sources and caches it for a few minutes.

## Run it on your computer (PowerShell)

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest
uvicorn app.main:app --port 8800 --reload    # http://127.0.0.1:8800
```

To test I-70 alerts locally, set the key in that PowerShell window first. Never put it in a file you commit:

```powershell
$env:COTRIP_API_KEY = "your-key"
```

## Put it online (Render)

1. Push this folder to a GitHub repository named `annes-snow-report`.
2. In Render: **New → Blueprint**, then pick the repository. Render reads `render.yaml`, which sets up a Starter web service.
3. When Render asks for `COTRIP_API_KEY`, paste the CDOT key. Leave it blank until you have the key: the page still works and says road alerts aren't switched on yet.

## Get the CDOT key (free)

Sign up at https://manage-api.cotrip.org. Once approved, the key is on your account page. Add it in Render under the service's **Environment** tab as `COTRIP_API_KEY`.

## Closing-day pond skim

Set `VAIL_CLOSING_DATE` to Vail Mountain’s confirmed closing day in `YYYY-MM-DD` format in Render’s environment settings. The pond-skim animation runs on that date in Mountain Time. Leave it unset until the resort confirms the date.

## Change the ski areas

Edit `app/places.py`.
