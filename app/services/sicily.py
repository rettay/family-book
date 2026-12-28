"""Records in Sicily: which town kept them, where to look, and does the act fit the tree.

Nothing here searches a website or changes the tree. Town history comes from Istat
(app/data/sicily_places.json, built by scripts/build_sicily_places.py).
"""

import json
import re
import unicodedata
from datetime import date
from difflib import SequenceMatcher
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlencode

from app.models.person import Person

DATA = Path(__file__).parent.parent / "data" / "sicily_places.json"
CIVIL_START, ITALIAN_START = 1820, 1866  # parish books before, a new series after
CLASSES = (1840, 1923)  # birth years on Sicilian conscription lists we have a source for
EVENTS = ("birth", "marriage", "death")
RECORD_TYPES = (*EVENTS, "baptism", "military", "passenger", "census", "other")
OUTCOMES = ("found", "not_found", "blocked")
SEEN_AS = ("original", "index", "transcript")

_REGION = {"sicily", "sicilia", "italy", "italia", "it", "kingdom of italy", "two sicilies"}
_ENGLISH = {"syracuse": "siracusa"}


def plain(text: str | None) -> str:
    """Lower case, no accents or punctuation, single spaces."""
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    return " ".join(re.findall(r"\w+", text))


# ─── Towns ─────────────────────────────────────────────────────────


@lru_cache(maxsize=1)
def _data() -> dict:
    return json.loads(DATA.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _index() -> dict[str, list[dict]]:
    index: dict[str, list[dict]] = {}
    for place in _data()["places"]:
        for name in {plain(n) for n in (place["name"], *place["former"])}:
            index.setdefault(name, []).append(place)
    return index


@lru_cache(maxsize=1)
def provinces() -> set[str]:
    return {
        plain(province)
        for place in _data()["places"]
        for period in place["periods"]
        for _, province in period["towns"]
    }


def source() -> dict:
    return {k: _data()[k] for k in ("source", "source_url", "licence", "as_of")}


def town_names() -> list[str]:
    return sorted({n for p in _data()["places"] for n in (p["name"], *p["former"])})


def find_towns(text: str | None) -> list[dict]:
    """Match "Malfa, Messina, Sicily" by its first part. "Palermo, Buenos Aires" is not Sicily."""
    parts = [plain(p) for p in re.split(r"[,;(]", text or "") if plain(p)]
    if not parts:
        return []
    allowed = _REGION | provinces()
    for part in parts[1:]:
        part = re.sub(r"^(province|provincia) (of|di) ", "", part)
        if part not in allowed and not (set(part.split()) <= allowed):
            return []
    return _index().get(_ENGLISH.get(parts[0], parts[0]), [])


def _towns(period: dict) -> list[dict]:
    return [{"town": t, "province": p, "antenati": antenati_url(t)} for t, p in period["towns"]]


def antenati_url(town: str) -> str:
    query = urlencode({"lang": "en", "localita": town})
    return f"https://antenati.cultura.gov.it/search-registry/?{query}"


def history(place: dict, year: int | None = None) -> list[dict]:
    """Who kept this place's records, by period. `now` marks the periods the year falls in."""
    periods = place["periods"]
    rows = []
    for period, after in zip(periods, [*periods[1:], None]):
        first, last = int(period["from"][:4]), int(after["from"][:4]) if after else None
        # The official list starts in 1861, so the first period also stands for earlier years.
        opening = period is periods[0]
        rows.append(
            {
                "from": None if opening else period["from"],
                "until": after["from"] if after else None,
                "towns": _towns(period),
                "now": year is not None
                and (opening or first <= year)
                and (last is None or year <= last),
            }
        )
    return rows


# ─── Where to look ─────────────────────────────────────────────────


def where_to_look(
    place: dict, year: int, event: str, *, male: bool = True, today: date | None = None
) -> list[dict]:
    """Steps in order. Each is a text key, the values it needs and where to go."""
    today = today or date.today()
    towns = [t for row in history(place, year) if row["now"] for t in row["towns"]]
    names = " / ".join(dict.fromkeys(t["town"] for t in towns))
    provinces = " / ".join(dict.fromkeys(t["province"] for t in towns))
    links = [
        {"label": f"Antenati · {name}", "url": antenati_url(name)}
        for name in dict.fromkeys(t["town"] for t in towns)
    ]
    messina = any(t["town"] == "Messina" for t in towns)
    steps = []

    def step(key: str, record: str | None = None, links: list | None = None, **values) -> None:
        values = {"town": names, "province": provinces, "year": year, **values}
        steps.append({"key": key, "record": record, "values": values, "links": links or []})

    if year < CIVIL_START:
        step("parish", "baptism" if event == "birth" else event)
        if not {t["town"] for t in towns} <= {"Palermo", "Messina", "Catania"}:
            step("riveli", "census", links)
    elif year < ITALIAN_START:
        step("restoration", event, links)
    else:
        step("italian", event, links)
        wait = 100 if event == "birth" else 70
        if year > today.year - wait:
            step("too_recent", None, wait=wait)
    if messina and ITALIAN_START <= year <= 1939:
        # The wiki lists both copies: the town's stops in 1910, the court's in 1939.
        step(
            "messina_both" if year <= 1910 else "messina_court",
            event,
            [
                {
                    "label": "FamilySearch · Messina",
                    "url": "https://www.familysearch.org/en/wiki/Messina,_Sicilia,_Italy_Genealogy",
                }
            ],
        )
    if messina and year <= 1908:
        step("messina_earthquake")
    if event == "birth" and year >= CIVIL_START:
        step("margin", "birth")
    if event == "birth" and male and CLASSES[0] <= year <= CLASSES[1]:
        step("military", "military", call_up=year + 20)
    step("dates")
    return steps


# ─── Does the act fit the tree ─────────────────────────────────────

# Names that emigrants commonly swapped. They make a match possible, never certain.
_SAME_NAME = [
    {"antonio", "antonino", "anthony", "tony", "nino"},
    {"antonia", "antonina", "antoinette", "nina"},
    {"caterina", "catherine", "katherine", "catarina"},
    {"carmela", "carmella", "millie", "carmelina"},
    {"concetta", "constance", "concettina"},
    {"domenico", "dominic", "dominick"},
    {"filippo", "philip", "phillip"},
    {"francesca", "frances", "francis", "ciccina"},
    {"francesco", "frank", "francis", "ciccio"},
    {"gaetano", "thomas", "tom", "guy", "tano"},
    {"giacomo", "james", "jack"},
    {"giovanna", "jennie", "joanna", "jane", "joan"},
    {"giovanni", "john", "jack"},
    {"giuseppa", "giuseppina", "josephine", "josie", "peppina"},
    {"giuseppe", "joseph", "joe", "peppe", "peppino"},
    {"luigi", "louis", "lewis"},
    {"maddalena", "madeline", "madeleine", "magdalena"},
    {"maria", "mary", "marie"},
    {"michele", "michael", "mike"},
    {"nicola", "nicolo", "nicholas", "nick"},
    {"pietro", "peter"},
    {"rosa", "rose", "rosina", "rosaria"},
    {"salvatore", "samuel", "sam", "salvador", "turiddu"},
    {"vincenza", "vincenzina", "virginia"},
    {"vincenzo", "vincent", "james", "jimmy"},
]
# "fu Giuseppe" is "son of the late Giuseppe", "di Giuseppe" that he was alive.
_LEAD = re.compile(r"^(?:(?:del|della|dei)\s+)?(?:fu|furono|quondam|qm|di|don|donna|signora?)\s+")


def _surname_fit(surname: str, words: list[str]) -> tuple[float, list[str]]:
    """How well any run of words matches the surname, and the words left over."""
    target = surname.replace(" ", "")
    best, rest = 0.0, words
    for size in range(1, len(surname.split()) + 2):
        for i in range(len(words) - size + 1):
            score = SequenceMatcher(None, target, "".join(words[i : i + size])).ratio()
            if score > best:
                best, rest = score, words[:i] + words[i + size :]
    return best, rest


def compare_name(read: str | None, given: str | None, surname: str | None) -> str:
    """Compare a name on an act with a person in the tree: match, possible, conflict or unread."""
    text = plain(read)
    given_words, surname = set(plain(given).split()), plain(surname)
    if not text:
        return "unread"
    words = text.split()
    score, rest = _surname_fit(surname, words) if surname else (0.0, words)
    # "di Giuseppe" can also be the surname Di Giuseppe, so only drop it if the surname lacks it.
    stripped = _LEAD.sub("", text)
    if score < 1 and stripped != text:
        words = stripped.split()
        score, rest = _surname_fit(surname, words) if surname else (0.0, words)
    if len(words) == 1 and score < 0.8:  # only a first name was read
        rest, score = words, None
    rest = [w for w in rest if w not in {"fu", "di", "don", "donna"}]

    if score is not None and surname and score < 0.8:
        return "conflict"
    if not rest or not given_words:
        first = "missing"
    elif given_words & set(rest):
        first = "same"
    elif any(group & given_words and group & set(rest) for group in _SAME_NAME):
        first = "variant"
    elif max(SequenceMatcher(None, a, b).ratio() for a in given_words for b in rest) >= 0.8:
        first = "variant"
    else:
        return "conflict"
    return "match" if first == "same" and score == 1 else "possible"


def check_parents(
    father_read: str | None,
    mother_read: str | None,
    seen_as: str | None,
    father: Person | None,
    mother: Person | None,
) -> dict | None:
    """Judge an act against the parents in the tree. A person always makes the decision."""
    if not plain(father_read) and not plain(mother_read):
        return None

    def one(read: str | None, parent: Person | None, maiden: bool) -> str:
        if parent is None:
            return "not_in_tree" if plain(read) else "unread"
        surname = parent.birth_last_name or parent.last_name
        result = compare_name(read, parent.first_name, surname)
        if maiden and not parent.birth_last_name and result in {"match", "conflict"}:
            # The act gives her maiden name and the tree may only have her married one.
            first = compare_name(plain(read).split()[0], parent.first_name, None)
            return "possible" if first != "conflict" else "conflict"
        return result

    results = {"father": one(father_read, father, False), "mother": one(mother_read, mother, True)}
    values = set(results.values())
    if "conflict" in values:
        verdict = "conflict"
    elif values == {"match"}:
        verdict = "agrees" if seen_as == "original" else "check_original"
    elif values <= {"not_in_tree", "unread"}:
        verdict = "lead"
    else:
        verdict = "unsure"
    return {**results, "verdict": verdict}
