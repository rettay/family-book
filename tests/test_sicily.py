"""Records in Sicily: town history, where to look, the search log and the parent check."""

import json
from datetime import date
from pathlib import Path

import pytest
from sqlalchemy import select

from app.models.audit import AuditLog
from app.models.person import Person
from app.models.relationships import ParentChild
from app.models.research_log import ResearchLogEntry
from app.services import sicily
from app.services.sicily import check_parents, compare_name, find_towns, history, where_to_look

ROOT = "root-0000-0000-0000-000000000001"
TYLER = "tyler-000-0000-0000-000000000002"  # living
ROBERT = "grndpa-00-0000-0000-000000000004"
PANEL, LOG = "/partials/sicily", "/partials/sicily/log"


def keepers(town: str, year: int) -> set[tuple[str, str]]:
    [place] = find_towns(town)
    return {(t["town"], t["province"]) for r in history(place, year) if r["now"] for t in r["towns"]}


def steps(town: str, year: int, event: str = "birth", **options) -> list[str]:
    [place] = find_towns(town)
    return [s["key"] for s in where_to_look(place, year, event, today=date(2026, 12, 28), **options)]


# ─── Towns ─────────────────────────────────────────────────────────


def test_town_history_follows_splits_renames_and_new_provinces():
    assert keepers("Malfa", 1850) == {("Lipari", "Messina")}
    assert keepers("Malfa", 1885) == {("Salina", "Messina")}
    assert keepers("Malfa", 1909) == {("Salina", "Messina")}
    assert keepers("Malfa", 1910) == {("Salina", "Messina"), ("Malfa", "Messina")}
    assert keepers("Malfa", 1913) == {("Malfa", "Messina")}
    assert keepers("Enna", 1890) == {("Castrogiovanni", "Caltanissetta")}
    assert keepers("Castrogiovanni", 1950) == {("Enna", "Enna")}
    assert keepers("Ragusa", 1900) == {("Ragusa", "Siracusa")}
    # A town that no longer exists leads forward to the ones that replaced it.
    assert {t for t, _ in keepers("Salina", 1950)} == {"Leni", "Malfa", "Santa Marina Salina"}


def test_town_data_is_complete():
    places = json.loads(sicily.DATA.read_text(encoding="utf-8"))["places"]
    assert sum(p["exists"] for p in places) == 391
    for place in places:
        starts = [p["from"] for p in place["periods"]]
        assert starts == sorted(set(starts)) and starts[0] == "1861-03-17"
        assert all(p["towns"] for p in place["periods"])


@pytest.mark.parametrize(
    ("text", "names"),
    [
        ("Malfa, Messina, Sicily", ["Malfa"]),
        ("  malfa , ITALIA", ["Malfa"]),
        ("Malfa, Province of Messina, Italy", ["Malfa"]),
        ("Girgenti", ["Agrigento"]),
        ("Syracuse, Sicily", ["Siracusa"]),
        ("Militello", ["Militello Rosmarino", "Militello in Val di Catania"]),
        ("Syracuse, New York", []),
        ("Palermo, Buenos Aires", []),
        ("Boston", []),
        ("", []),
        (None, []),
    ],
)
def test_find_towns(text, names):
    assert [p["name"] for p in find_towns(text)] == names


# ─── Where to look ─────────────────────────────────────────────────


def test_where_to_look_changes_with_the_year():
    assert steps("Malfa", 1819)[:2] == ["parish", "riveli"]
    assert "riveli" not in steps("Messina", 1800)  # the city was exempt
    assert steps("Malfa", 1820)[0] == steps("Malfa", 1865)[0] == "restoration"
    assert steps("Malfa", 1866)[0] == "italian"
    assert "too_recent" not in steps("Malfa", 1926)
    assert "too_recent" in steps("Malfa", 1927)
    assert "too_recent" not in steps("Malfa", 1950, "death")
    assert "too_recent" in steps("Malfa", 1960, "death")


def test_where_to_look_for_messina_and_soldiers():
    assert {"messina_both", "messina_earthquake"} <= set(steps("Messina", 1890))
    assert "messina_court" in steps("Messina", 1913)
    assert "messina_earthquake" not in steps("Messina", 1913)
    assert not [s for s in steps("Malfa", 1890) if s.startswith("messina")]
    assert "military" in steps("Malfa", 1880)
    assert "military" not in steps("Malfa", 1880, male=False)
    assert "military" not in steps("Malfa", 1880, "marriage")
    assert "military" not in steps("Malfa", 1839)


def test_links_use_the_town_of_that_year():
    [place] = find_towns("Malfa")
    links = where_to_look(place, 1885, "birth")[0]["links"]
    assert [x["url"] for x in links] == [
        "https://antenati.cultura.gov.it/search-registry/?lang=en&localita=Salina"
    ]


# ─── Parent check ──────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("read", "given", "surname", "result"),
    [
        ("Giuseppe Rossi", "Giuseppe", "Rossi", "match"),
        ("ROSSI Giuseppe", "Giuseppe", "Rossi", "match"),
        ("fu Giuseppe Rossi", "Giuseppe", "Rossi", "match"),
        ("Niccolò Rossi", "Niccolo", "Rossi", "match"),
        ("Carlo Di Giuseppe", "Carlo", "Di Giuseppe", "match"),
        ("Rosa Locascio", "Rosa", "Lo Cascio", "match"),
        ("Giuseppe Rossi", "Joseph", "Rossi", "possible"),
        ("Giuseppe Rosso", "Giuseppe", "Rossi", "possible"),
        ("Giuseppe", "Giuseppe", "Rossi", "possible"),
        ("Antonio Rossi", "Giuseppe", "Rossi", "conflict"),
        ("Giuseppe Bianchi", "Giuseppe", "Rossi", "conflict"),
        ("di Antonio", "Giuseppe", "Rossi", "conflict"),
        (" ", "Giuseppe", "Rossi", "unread"),
    ],
)
def test_compare_name(read, given, surname, result):
    assert compare_name(read, given, surname) == result


def test_parent_verdicts():
    father = Person(first_name="Giuseppe", last_name="Rossi")
    mother = Person(first_name="Rosa", last_name="Rossi", birth_last_name="Bianchi")
    married = Person(first_name="Rosa", last_name="Rossi")

    def verdict(f, m, seen="original", dad=father, mum=mother):
        return check_parents(f, m, seen, dad, mum)["verdict"]

    assert verdict("Giuseppe Rossi", "Rosa Bianchi") == "agrees"
    assert verdict("Giuseppe Rossi", "Rosa Bianchi", "index") == "check_original"
    assert verdict("Giuseppe Rossi", "Rosa Bianchi", None) == "check_original"
    assert verdict("Giuseppe Rossi", "Maria Bianchi") == "conflict"  # a namesake's son
    assert verdict("Giuseppe Rossi", "") == "unsure"
    assert verdict("Giuseppe Rossi", "Rosa Bianchi", mum=None) == "unsure"
    assert verdict("Giuseppe Rossi", "Rosa Bianchi", dad=None, mum=None) == "lead"
    # Only her married name is in the tree, so a different surname proves nothing.
    assert verdict("Giuseppe Rossi", "Rosa Bianchi", mum=married) == "unsure"
    assert check_parents("", None, "original", father, mother) is None


# ─── Page ──────────────────────────────────────────────────────────


async def ancestor(db, **changes) -> Person:
    person = await db.get(Person, ROBERT)
    values = {"is_living": False, "birth_place": "Malfa, Sicily", "birth_date": "1885-02-03"}
    for name, value in (values | changes).items():
        setattr(person, name, value)
    await db.commit()
    return person


def entry(**changes) -> dict:
    return {
        "person_id": ROBERT,
        "archive": "Antenati",
        "place": "Salina",
        "record_type": "birth",
        "year_from": "1884",
        "year_to": "1886",
        "outcome": "not_found",
    } | changes


async def count(db) -> int:
    db.expire_all()
    return len((await db.execute(select(ResearchLogEntry))).scalars().all())


async def test_page_opens_on_the_ancestors_town(admin_client, seeded_db):
    await ancestor(seeded_db)
    page = await admin_client.get(f"/research?person_id={ROBERT}")
    assert f"{PANEL}?person_id={ROBERT}" in page.text
    panel = (await admin_client.get(f"{PANEL}?person_id={ROBERT}")).text
    assert "localita=Salina" in panel and "localita=Malfa" not in panel
    assert "Where to look for 1885" in panel
    assert "research.sicily" not in panel and "{" not in panel


async def test_lookup_works_without_a_person(member_client):
    panel = (await member_client.get(f"{PANEL}?place=Enna&year=1890&event=marriage")).text
    assert "Castrogiovanni" in panel and LOG not in panel
    assert "No Sicilian town" in (await member_client.get(f"{PANEL}?place=Boston")).text
    assert (await member_client.get(f"{PANEL}?place=Enna&year=abc&event=x")).status_code == 200


@pytest.mark.parametrize("locale", ["en", "es", "it", "ru", "zh"])
async def test_every_language_is_complete(admin_client, seeded_db, locale):
    await ancestor(seeded_db)
    for outcome in ("found", "not_found", "blocked"):
        await admin_client.post(LOG, data=entry(outcome=outcome, father_read="A B", seen_as="index"))
    admin_client.cookies.set("locale", locale)
    for town, year in (("Messina", 1800), ("Messina", 1890), ("Messina", 1930), ("Malfa", 1850)):
        panel = await admin_client.get(f"{PANEL}?person_id={ROBERT}&place={town}&year={year}")
        assert "research.sicily" not in panel.text and "{" not in panel.text
    locales = Path(__file__).parent.parent / "locales"
    words = [
        json.loads((locales / f"{x}.json").read_text(encoding="utf-8"))["research"]["sicily"]
        for x in ("en", locale)
    ]
    assert words[0].keys() == words[1].keys()


async def test_log_a_search_once(admin_client, seeded_db):
    await ancestor(seeded_db)
    assert "Search saved" in (await admin_client.post(LOG, data=entry())).text
    same = entry(archive=" antenati ", place="SALINA", year_from="1885", year_to="1885")
    assert "already searched" in (await admin_client.post(LOG, data=same)).text
    assert await count(seeded_db) == 1
    # A wider search, or someone insisting, is new work.
    assert "Search saved" in (await admin_client.post(LOG, data=entry(year_to="1890"))).text
    assert "Search saved" in (await admin_client.post(LOG, data=same | {"again": "true"})).text
    assert await count(seeded_db) == 3
    audit = (await seeded_db.execute(select(AuditLog))).scalars().all()
    assert [a.action for a in audit if a.entity_type == "research_log_entry"] == ["create"] * 3


async def test_a_blocked_search_does_not_count_as_done(admin_client, seeded_db):
    await ancestor(seeded_db)
    await admin_client.post(LOG, data=entry(outcome="blocked"))
    assert "Search saved" in (await admin_client.post(LOG, data=entry())).text


@pytest.mark.parametrize(
    "bad",
    [
        {"archive": " "},
        {"year_from": ""},
        {"year_from": "1890"},
        {"outcome": "maybe"},
        {"url": "javascript:alert(1)"},
    ],
)
async def test_bad_entries_are_refused_and_kept_in_the_form(admin_client, seeded_db, bad):
    await ancestor(seeded_db)
    page = await admin_client.post(LOG, data=entry(notes="my long note") | bad)
    assert page.status_code == 200 and "my long note" in page.text
    assert await count(seeded_db) == 0


async def test_parent_check_on_the_page_changes_nothing_in_the_tree(admin_client, seeded_db):
    person = await ancestor(seeded_db)
    father = Person(first_name="Giuseppe", last_name=person.last_name, gender="male", is_living=False)
    mother = Person(
        first_name="Rosa", last_name="X", birth_last_name="Bianchi", gender="female", is_living=False
    )
    seeded_db.add_all([father, mother])
    await seeded_db.flush()
    seeded_db.add_all([ParentChild(parent_id=p.id, child_id=ROBERT) for p in (father, mother)])
    await seeded_db.commit()
    links = len((await seeded_db.execute(select(ParentChild))).scalars().all())
    good = entry(
        outcome="found",
        seen_as="original",
        father_read=f"fu Giuseppe {person.last_name}",
        mother_read="Rosa Bianchi",
    )
    assert "Both parents agree" in (await admin_client.post(LOG, data=good)).text
    wrong = await admin_client.post(LOG, data=good | {"mother_read": "Maria Bianchi<script>"})
    assert "may be a namesake" in wrong.text and "<script>" not in wrong.text
    assert len((await seeded_db.execute(select(ParentChild))).scalars().all()) == links


async def test_living_people_and_the_root_are_never_researched(admin_client, seeded_db):
    for person_id in (TYLER, ROOT):
        assert LOG not in (await admin_client.get(f"{PANEL}?person_id={person_id}")).text
        assert (await admin_client.post(LOG, data=entry(person_id=person_id))).status_code == 404
    await ancestor(seeded_db, is_living=True, birth_date="1950-01-01")
    assert (await admin_client.post(LOG, data=entry())).status_code == 404


async def test_members_can_read_but_not_write(member_client, seeded_db):
    await ancestor(seeded_db)
    seeded_db.add(
        ResearchLogEntry(
            id="log-1",
            person_id=ROBERT,
            archive="Antenati",
            place="Salina",
            record_type="birth",
            year_from=1885,
            year_to=1885,
            outcome="not_found",
        )
    )
    await seeded_db.commit()
    panel = (await member_client.get(f"{PANEL}?person_id={ROBERT}")).text
    assert "Not found" in panel and "hx-post" not in panel and "hx-delete" not in panel
    assert (await member_client.post(LOG, data=entry())).status_code == 403
    assert (await member_client.delete(f"{LOG}/log-1")).status_code == 403
    await ancestor(seeded_db, visibility="hidden")
    assert "Not found" not in (await member_client.get(f"{PANEL}?person_id={ROBERT}")).text


async def test_sign_in_is_required(client):
    assert (await client.get(PANEL)).status_code in {302, 303, 307, 401}
    assert (await client.post(LOG, data=entry())).status_code in {302, 303, 307, 401}


async def test_delete_a_search(admin_client, seeded_db):
    await ancestor(seeded_db)
    await admin_client.post(LOG, data=entry())
    [row] = (await seeded_db.execute(select(ResearchLogEntry))).scalars().all()
    page = await admin_client.delete(f"{LOG}/{row.id}?place=Malfa&year=1885&event=birth")
    assert "No searches logged yet" in page.text
    assert await count(seeded_db) == 0
