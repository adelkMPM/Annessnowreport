"""TEMPORARY: shows how CDOT's feeds are laid out so the parsers can be
matched to the real field names. Never shows the API key or request URLs.
Remove once app/i70.py and app/drive.py are updated.
"""
import httpx

from app.i70 import COTRIP, _props, features, in_corridor, is_i70

FEEDS = ("incidents", "roadConditions", "destinations")


def _short(v, depth=0):
    """Trim long strings and big lists so the page stays readable."""
    if isinstance(v, str):
        return v[:200]
    if isinstance(v, dict):
        return {k: _short(x, depth + 1) for k, x in v.items()} if depth < 5 else "{…}"
    if isinstance(v, list):
        if v and all(isinstance(n, (int, float)) for n in v):
            return v[:4]
        return [_short(x, depth + 1) for x in v[:3]] + (["…%d more" % (len(v) - 3)] if len(v) > 3 else [])
    return v


async def shape(client: httpx.AsyncClient, api_key: str) -> dict:
    out = {}
    for feed in FEEDS:
        try:
            r = await client.get(COTRIP.format(feed=feed), params={"apiKey": api_key})
        except httpx.HTTPError as e:
            out[feed] = {"error": type(e).__name__}  # no message: it can contain the URL
            continue
        info = {"status": r.status_code}
        if r.status_code != 200:
            out[feed] = info
            continue
        data = r.json()
        items = features(data)
        info["top_level"] = type(data).__name__ + (f" keys={list(data)[:10]}" if isinstance(data, dict) else "")
        info["count"] = len(items)
        if items:
            info["first_item_keys"] = list(items[0].keys())
            info["first_props_keys"] = list(_props(items[0]).keys())
        if feed == "destinations":
            names = []
            for it in items:
                p = _props(it)
                names.append(next((str(p[k]) for k in ("name", "displayName", "destinationName", "title")
                                   if p.get(k)), "?"))
            info["all_names"] = names[:200]
            info["vail_or_eagle_samples"] = [_short(_props(it)) for it, n in zip(items, names)
                                             if any(w in n.lower() for w in ("vail", "eagle", "gypsum"))][:5]
        else:
            corridor = [it for it in items if is_i70(_props(it)) and in_corridor(it)]
            info["i70_corridor_count"] = len(corridor)
            info["i70_samples"] = [_short(_props(it)) for it in corridor[:3]]
        out[feed] = info
    return out
