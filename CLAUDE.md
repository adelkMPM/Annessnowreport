# CLAUDE.md: Anne's Snow Report

Read README.md first. It says what the site does.

## Who you're working with
- Addison is the owner and is **not a professional programmer**. Explain in plain English and define jargon once.
- Before any change touching more than ~3 files, show a short plan and wait for approval.
- Windows + PowerShell. Give Windows commands.

## Rules
1. Never read, print, log or commit secrets. `COTRIP_API_KEY` lives only in Render's Environment tab (or a PowerShell `$env:` variable for local testing).
2. Keep it to one page. Ask before adding sections or sources.
3. Don't copy or embed resort webcam images. Vail Resorts' images are theirs, so link to the resorts' cam pages instead. Only embed a camera if its owner offers an official embed.
4. Every calculation in `app/` has a small hand-checked test in `tests/test_logic.py`. Run `pytest` before every commit.
5. Ask before adding a dependency. Small commits. Push only when Addison says so.

## Notes
- `app/i70.py` reads CDOT's feed defensively because CDOT doesn't document its fields. Once a real key is in place, check a real response and tighten the parsing.
- Data sources: Open-Meteo (forecast), USDA AWDB (SNOTEL 842), FAA NAS status, CDOT COtrip (incidents, road conditions, drive times), avalanche.org map layer (CAIC zones).
- Render: Starter plan, in the same Render account as the Woodland remodel tracker.
