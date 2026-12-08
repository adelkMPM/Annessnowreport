"""Eagle County Regional Airport (EGE) status from the FAA (free, no key).

The FAA only lists airport-wide problems: ground stops, delay programs,
general delays and closures. Most days EGE isn't listed, meaning no delays.
"""
import xml.etree.ElementTree as ET

import httpx

FAA = "https://nasstatus.faa.gov/api/airport-status-information"
AIRPORT = "EGE"

LABELS = {
    "Reason": "Reason", "Avg": "Average delay", "Max": "Up to", "Min": "From",
    "Trend": "Trend", "Type": "Type", "Start": "Started", "Reopen": "Reopens",
    "End_Time": "Until", "Arrival_Departure": "Direction",
}


def parse_faa(xml_text: str, code: str = AIRPORT) -> dict:
    root = ET.fromstring(xml_text)
    events = []
    for delay_type in root.iter("Delay_type"):
        kind = (delay_type.findtext("Name") or "Airport notice").strip()
        for el in delay_type.iter():
            arpt = (el.findtext("ARPT") or "").strip().upper()
            if arpt not in (code, "K" + code):
                continue
            details = []
            for child in el:
                if child.tag == "ARPT":
                    continue
                if len(child):  # nested, e.g. <Arrival_Departure><Type>..</Type><Min>..</Min>
                    for g in child:
                        if (g.text or "").strip():
                            details.append((LABELS.get(g.tag, g.tag.replace("_", " ")), g.text.strip()))
                elif (child.text or "").strip():
                    details.append((LABELS.get(child.tag, child.tag.replace("_", " ")), child.text.strip()))
            events.append({"kind": kind, "details": details})
    return {"updated": (root.findtext("Update_Time") or "").strip(), "events": events}


async def fetch_airport(client: httpx.AsyncClient) -> dict:
    r = await client.get(FAA)
    r.raise_for_status()
    return parse_faa(r.text)
