"""Rebuild app/data/sicily_places.json from Istat's SITUAS service.

Run: python scripts/build_sicily_places.py [folder of saved r<report>.json files]

For every Sicilian comune since 1861 it works out which comune kept the records at each
date. It stops if the 1861 list plus the recorded changes does not give today's list.
Source: Istat, SITUAS, CC BY 4.0. Changes: Sicily only, events joined into timelines.
"""

import json
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

OUT = Path(__file__).parent.parent / "app" / "data" / "sicily_places.json"
SERVICE = "https://situas-servizi.istat.it/publish/reportspooljson"
START, TODAY = "1861-03-17", "2026-05-31"
SPAN = "pdatada=17/03/1861&pdataa=31/05/2026"
REPORTS = {
    51: "pdata=17/03/1861",  # comuni in 1861
    61: "pdata=31/05/2026",  # comuni now
    98: SPAN,  # suppressed
    100: SPAN,  # founded
    104: SPAN,  # renamed
    105: SPAN,  # new code, which includes a change of province
}
PROVINCES = {  # code -> (from date, name)
    "081": [(START, "Trapani")],
    "082": [(START, "Palermo")],
    "083": [(START, "Messina")],
    "084": [(START, "Girgenti"), ("1927-07-27", "Agrigento")],
    "085": [(START, "Caltanissetta")],
    "086": [("1927-01-12", "Castrogiovanni"), ("1927-12-01", "Enna")],
    "087": [(START, "Catania")],
    "088": [("1927-01-12", "Ragusa")],
    "089": [(START, "Noto"), ("1865-07-01", "Siracusa")],
}


def report(number: int) -> list[dict]:
    if len(sys.argv) > 1:
        text = (Path(sys.argv[1]) / f"r{number}.json").read_text(encoding="utf-8")
    else:
        url = f"{SERVICE}?pfun={number}&{REPORTS[number]}"
        with urllib.request.urlopen(url, timeout=60) as response:
            text = response.read().decode("utf-8")
    return [r for r in json.loads(text)["resultset"] if r["PRO_COM_T"][:3] in PROVINCES]


def at(changes: list[tuple], day: str):
    """The value in force on a day, from (date, value) pairs."""
    return [value for start, value in sorted(changes) if start <= day][-1]


def build() -> dict:
    old, now, ended, founded, renamed, recoded = (report(n) for n in REPORTS)
    day = lambda row: row["DATA_INIZIO_AMMINISTRATIVA"][:10]  # noqa: E731

    # One unit per comune, even when its code changed.
    newer = {r["PRO_COM_T"]: r["PRO_COM_T_REL"] for r in recoded}

    def unit(code: str) -> str:
        while code in newer:
            code = newer[code]
        return code

    areas, names = defaultdict(set), defaultdict(set)  # province codes, and names, by date
    opens, closes = defaultdict(set), defaultdict(set)
    parents, heirs = defaultdict(set), defaultdict(set)
    for r in old:
        u = unit(r["PRO_COM_T"])
        opens[u].add(START)
        areas[u].add((START, r["COD_PROV"]))
        names[u].add((START, r["COMUNE"]))
    for r in founded:
        u = unit(r["PRO_COM_T"])
        opens[u].add(day(r))
        areas[u].add((day(r), r["PRO_COM_T"][:3]))
        names[u].add((day(r), r["COMUNE"]))
        parents[u, day(r)].add(unit(r["PRO_COM_T_REL"]))
    for r in ended:
        u = unit(r["PRO_COM_T"])
        closes[u].add(day(r))
        heirs[u, day(r)].add(unit(r["PRO_COM_T_REL"]))
    for r in recoded:
        areas[unit(r["PRO_COM_T"])].add((day(r), r["PRO_COM_T_REL"][:3]))
    for r in renamed:
        names[unit(r["PRO_COM_T"])].add((day(r), r["COMUNE_REL"]))

    def keepers(u: str, on: str, seen=frozenset()) -> set[str]:
        """The comuni that kept this place's records on a day."""
        if u in seen:
            return set()
        past = [(d, 1) for d in opens[u] if d <= on] + [(d, 0) for d in closes[u] if d <= on]
        if past and max(past)[1]:
            return {u}
        if past:
            others = heirs[u, max(closes[u] & {d for d, _ in past})]
        else:
            others = parents[u, min(opens[u])]
        return {k for o in others for k in keepers(o, on, seen | {u})}

    places = []
    for u in opens:
        days = {START}
        # Any change to this unit or to one it ever depended on can start a new period.
        reach, todo = set(), [u]
        while todo:
            x = todo.pop()
            if x in reach:
                continue
            reach.add(x)
            days |= opens[x] | closes[x] | {d for d, _ in areas[x] | names[x]}
            days |= {d for _, a in areas[x] for d, _ in PROVINCES[a]}
            for (owner, _), others in [*parents.items(), *heirs.items()]:
                if owner == x:
                    todo += others
        periods = []
        for start in sorted(d for d in days if d >= START):
            towns = sorted(
                {
                    (at(names[k], start), at(PROVINCES[at(areas[k], start)], start))
                    for k in keepers(u, start)
                }
            )
            if not towns:
                raise SystemExit(f"No record keeper for {u} on {start}")
            if not periods or periods[-1]["towns"] != towns:
                periods.append({"from": start, "towns": towns})
        spoken = [n for _, n in sorted(names[u])]
        places.append(
            {
                "name": spoken[-1],
                "former": sorted(set(spoken) - {spoken[-1]}),
                "exists": keepers(u, TODAY) == {u},
                "periods": periods,
            }
        )

    mine = sorted(p["name"] for p in places if p["exists"])
    official = sorted(r["COMUNE_IT"] for r in now)
    if mine != official:
        raise SystemExit(f"Does not match today's list: {set(mine) ^ set(official)}")
    return {
        "source": "Istat, SITUAS",
        "source_url": "https://situas.istat.it/web",
        "licence": "CC BY 4.0",
        "as_of": TODAY,
        "places": sorted(places, key=lambda p: p["name"]),
    }


if __name__ == "__main__":
    data = build()
    OUT.parent.mkdir(exist_ok=True)
    rows = ",\n".join(json.dumps(p, ensure_ascii=False) for p in data.pop("places"))
    head = json.dumps(data, ensure_ascii=False)[:-1]
    OUT.write_text(f'{head}, "places": [\n{rows}\n]}}\n', encoding="utf-8")
    print(f"{OUT}: {rows.count(chr(10)) + 1} places")
