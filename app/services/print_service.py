"""Turn a family in the app into print files.

`build_print_data` decides what may be printed and `render_print` runs the separate print engine on it.
Anything private is dropped here, so the engine never receives it.
"""

from __future__ import annotations

import asyncio
import json
import math
import os
import pwd
import re
import shutil
import signal
import tempfile
from dataclasses import dataclass, field
from datetime import date
from html.parser import HTMLParser
from pathlib import Path

from PIL import Image, ImageOps
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.access_control import can_view_media, get_accessible_person_ids
from app.config import get_settings
from app.models.media import Media
from app.models.person import NameDisplayOrder, Person, PersonLifecycleState
from app.models.relationships import ParentChild
from app.models.saved_record import SavedRecord
from app.models.story import Story
from app.services.media_service import get_media_file_path

ENGINE_DIR = Path(__file__).resolve().parents[2] / "docs/design/print-styles/engine"
STYLES = {
    "quarters": {"label": "Quarters", "about": "A fan of colour, one for each grandparent",
                 "colours": ["bold", "coast", "garden"]},
    "orchard": {"label": "Orchard", "about": "A drawn fruit tree",
                "colours": ["lemon", "orange", "apple", "pear", "cherry", "olive", "plum", "acorn"]},
    "night": {"label": "Night sky", "about": "Ancestors as constellations",
              "colours": ["midnight", "dusk", "aurora"]},
    "crossings": {"label": "Crossings", "about": "A map of the family's journeys, with a timeline",
                  "colours": ["ocean", "chart", "ember"]},
}
LANGUAGES = {"en": "English", "es": "Español", "it": "Italiano", "ru": "Русский", "zh": "中文"}
MAX_GENERATIONS = 24
LIVING_YEARS = 110  # the engine uses the same limit
RENDER_SECONDS = 120
OUT_OF_MEMORY = 3  # exit code from render.mjs
# "about", "before" and "after" for dates the family is unsure of.
UNSURE = {
    "en": ("about {}", "before {}", "after {}"),
    "es": ("hacia {}", "antes de {}", "después de {}"),
    "it": ("circa {}", "prima del {}", "dopo il {}"),
    "ru": ("около {}", "до {}", "после {}"),
    "zh": ("约{}年", "{}年以前", "{}年以后"),
}


class PrintError(Exception):
    """Something the person making the print can read and act on."""


@dataclass(frozen=True)
class PrintOptions:
    subject_id: str
    style: str = "quarters"
    colour: str = ""
    lang: str = "en"
    title: str = ""
    subtitle: str = ""
    follow: str = "birth"
    living_names: bool = True
    birth_surnames: bool = True
    story_id: str = ""
    photo_id: str = ""


@dataclass
class PrintData:
    family: dict
    names: dict[str, str]
    notes: list[str] = field(default_factory=list)
    photo_path: str | None = None


@dataclass
class PrintResult:
    pdfs: dict[str, bytes]
    previews: dict[str, list[bytes]]
    faults: list[str]
    notes: list[str]


# ─── What may be printed ───────────────────────────────────────────


def _year(value: str | None) -> int | None:
    match = re.search(r"(?<!\d)\d{4}(?!\d)", value or "")
    return int(match.group()) if match else None


def _is_living(person: Person, today: date) -> bool:
    if not person.is_living or person.death_date or person.death_date_raw:
        return False
    # People start out marked living, so nobody may have corrected someone born long ago.
    born = _year(person.birth_date) or _year(person.birth_date_raw)
    return born is None or today.year - born < LIVING_YEARS


def _printed_date(raw: str | None, iso: str | None, precision: str | None, lang: str) -> str:
    raw = (raw or "").strip()
    year = _year(iso) or _year(raw)
    if year is None:
        return raw[:24]
    about, before, after = UNSURE[lang]
    if re.match(r"(bef|before)\b", raw, re.I):
        return before.format(year)
    if re.match(r"(aft|after)\b", raw, re.I):
        return after.format(year)
    if precision in {"approximate", "decade"}:
        return about.format(year)
    return str(year)


def _name(person: Person, *, birth_surname: bool) -> dict:
    if person.is_root:
        return {"given": person.display_name, "family": ""}
    family = (person.birth_last_name if birth_surname else None) or person.last_name
    order = person.name_display_order
    if order == NameDisplayOrder.patronymic.value and person.patronymic:
        return {"given": f"{person.first_name} {person.patronymic}", "family": family, "familyFirst": True}
    return {"given": person.first_name, "family": family,
            "familyFirst": order == NameDisplayOrder.eastern.value}


async def _ancestors(db: AsyncSession, subject: Person, allowed: set[str]):
    """The subject's ancestors, the links between them, and whose parents are hidden."""
    people, links, hidden = {subject.id: subject}, [], {}
    wave = [subject.id]
    for _ in range(MAX_GENERATIONS):
        if not wave:
            break
        rows = (await db.execute(
            select(ParentChild, Person)
            .join(Person, ParentChild.parent_id == Person.id)
            .where(ParentChild.child_id.in_(wave),
                   Person.lifecycle_state == PersonLifecycleState.active.value)
            .order_by(ParentChild.created_at, ParentChild.id)
        )).all()
        wave = []
        for link, parent in rows:
            if parent.id not in allowed:
                hidden.setdefault(link.child_id, set()).add(parent.id)
                continue
            links.append(link)
            if parent.id not in people:
                people[parent.id] = parent
                wave.append(parent.id)
    return people, links, hidden


def _coordinates(lat, lon) -> tuple[float, float] | None:
    try:
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError):
        return None
    return (lat, lon) if abs(lat) <= 90 and abs(lon) <= 180 else None


def _kilometres(a: tuple[float, float], b: tuple[float, float]) -> float:
    la, lb = math.radians(a[0]), math.radians(b[0])
    h = (math.sin((lb - la) / 2) ** 2
         + math.cos(la) * math.cos(lb) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2)
    return 12742 * math.asin(min(1, math.sqrt(h)))


def _key(place: str) -> str:
    return re.sub(r"\s+", " ", place).strip().casefold()


class _Places:
    """Coordinates the family already entered, found by place name. Never guesses."""

    def __init__(self, people: list[Person]):
        self.known: dict[str, tuple[float, float]] = {}
        self.unclear: set[str] = set()
        self.labels: dict[str, str] = {}
        for p in people:
            for name, lat, lon in (
                (p.birth_place, p.birth_place_latitude, p.birth_place_longitude),
                (p.residence_place, p.residence_place_latitude, p.residence_place_longitude),
                (p.burial_place, p.burial_place_latitude, p.burial_place_longitude),
                *((e.get("place"), e.get("place_latitude"), e.get("place_longitude"))
                  for e in p.place_history if isinstance(e, dict)),
            ):
                spot = _coordinates(lat, lon)
                if not name or spot is None:
                    continue
                first = self.known.setdefault(_key(name), spot)
                if _kilometres(first, spot) > 50:
                    self.unclear.add(_key(name))

    def label(self, name: str) -> str:
        """The town alone, unless another place in this print shares that name."""
        key, full = _key(name), name.strip()
        for label, used in self.labels.items():
            if used == key:
                return label
        short = full.split(",")[0].strip()
        label = short if short and short not in self.labels else full
        self.labels[label] = key
        return label

    def spots(self) -> dict:
        return {label: {"lat": self.known[key][0], "lon": self.known[key][1]}
                for label, key in self.labels.items() if key in self.known and key not in self.unclear}


def _moves(person: Person, places: _Places) -> tuple[list[dict], bool]:
    """Journeys from the birthplace through the dated places lived."""
    dated, undated = [], False
    for entry in person.place_history:
        if not isinstance(entry, dict) or not (entry.get("place") or "").strip():
            continue
        year = _year(str(entry.get("from_year") or ""))
        if year is None:
            undated = True
        else:
            dated.append((year, entry["place"]))
    dated.sort(key=lambda item: item[0])
    stops = ([(None, person.birth_place)] if (person.birth_place or "").strip() else []) + dated
    moves = []
    for (_, start), (year, end) in zip(stops, stops[1:], strict=False):
        if _key(start) != _key(end):
            moves.append({"from": places.label(start), "to": places.label(end), "year": str(year)})
    return moves, undated


class _Paragraphs(HTMLParser):
    """Stories are saved as HTML by the editor; print needs plain paragraphs."""

    BREAKS = {"br", "div", "p", "li", "ul", "ol", "blockquote", "h1", "h2", "h3", "pre", "figure"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.skip = [""], 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "figcaption"}:
            self.skip += 1
        elif tag in self.BREAKS:
            self.parts.append("")

    def handle_endtag(self, tag):
        if tag in {"script", "style", "figcaption"}:
            self.skip = max(0, self.skip - 1)
        elif tag in self.BREAKS:
            self.parts.append("")

    def handle_data(self, data):
        if not self.skip:
            lines = data.split("\n")
            self.parts[-1] += lines[0]
            self.parts.extend(lines[1:])


def story_paragraphs(body: str) -> list[str]:
    parser = _Paragraphs()
    parser.feed(body or "")
    parser.close()
    return [text for part in parser.parts if (text := re.sub(r"\s+", " ", part).strip())]


def _count(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


async def build_print_data(db: AsyncSession, actor: Person, options: PrintOptions) -> PrintData:
    style = STYLES.get(options.style)
    if style is None or options.lang not in LANGUAGES or options.follow not in {"birth", "raised"}:
        raise PrintError("Choose a style, language and family line from the lists.")
    colour = options.colour or style["colours"][0]
    if colour not in style["colours"]:
        raise PrintError("Choose a colour that belongs to this style.")

    allowed = await get_accessible_person_ids(db, actor)
    subject = await db.get(Person, options.subject_id) if options.subject_id in allowed else None
    if subject is None:
        raise PrintError("Choose who the print is for.")
    people, links, hidden = await _ancestors(db, subject, allowed)
    if not links:
        raise PrintError("Add at least one parent for this person first. A tree needs somewhere to grow.")

    today, keys = date.today(), {pid: f"fb-{i}-id" for i, pid in enumerate(people)}
    sourced = set((await db.execute(
        select(SavedRecord.person_id).where(SavedRecord.person_id.in_(people)))).scalars())
    visible = (await db.execute(select(Person).where(Person.id.in_(allowed)))).scalars().all()
    places = _Places([*people.values(), *(p for p in visible if p.id not in people)])

    printed, moves, no_source, old, undated, dateless = {}, [], 0, 0, 0, 0
    for pid, person in people.items():
        living = _is_living(person, today)
        # Every link and person starts out unproven: "record" needs a source someone entered and stands behind.
        record = person.confidence == "confirmed" and bool(person.source_detail or pid in sourced)
        no_source += not record and pid != subject.id
        old += person.is_living and not living
        dateless += living and pid != subject.id and not (person.birth_date or person.birth_date_raw)
        entry = {
            **_name(person, birth_surname=options.birth_surnames and pid != subject.id),
            "gender": {"male": "m", "female": "f"}.get(person.gender or ""),
            "living": living,
            "evidence": "record" if record or pid == subject.id else "memory",
        }
        # The engine would draw a hidden parent as "Not yet found", which is untrue.
        if pid in hidden:
            entry["closedParents"] = True
        if not living:
            entry["born"] = _printed_date(person.birth_date_raw, person.birth_date,
                                          person.birth_date_precision, options.lang)
            entry["died"] = _printed_date(person.death_date_raw, person.death_date,
                                          person.death_date_precision, options.lang)
            if (person.birth_place or "").strip():
                entry["place"] = places.label(person.birth_place)
            if not person.is_root:
                found, missing = _moves(person, places)
                undated += missing
                moves += [{"person": keys[pid], "evidence": entry["evidence"], **m} for m in found]
        printed[keys[pid]] = entry

    family = {
        "root": keys[subject.id], "lang": options.lang, "follow": options.follow,
        "livingNames": options.living_names, "palette": colour, "people": printed,
        "parents": [{"child": keys[link.child_id], "parent": keys[link.parent_id], "kind": link.kind,
                     "evidence": "record" if link.confidence == "confirmed" else "memory"}
                    for link in links],
        "places": places.spots(), "moves": moves,
    }
    if options.style == "orchard":
        family["fruit"] = colour
    title = options.title.strip() or (subject.display_name if subject.is_root else "")
    if title:
        family["title"] = title
    if options.subtitle.strip():
        family["subtitle"] = options.subtitle.strip()

    notes = []
    if no_source:
        notes.append(f"{_count(no_source, 'person is', 'people are')} drawn as family memory. To show “Record found”, "
                     "mark the person Confirmed and give a source on their profile.")
    if hidden:
        total = len(set().union(*hidden.values()))
        notes.append(f"{_count(total, 'hidden person was', 'hidden people were')} left off, with everyone reached only "
                     "through them. Their place is blank.")
    if old:
        notes.append(f"{_count(old, 'person', 'people')} marked living but born {LIVING_YEARS} or more years ago "
                     f"{'is' if old == 1 else 'are'} treated as having died, so dates are printed.")
    if dateless:
        notes.append(f"{_count(dateless, 'ancestor is', 'ancestors are')} marked living, with no birth date. "
                     "If any have died, untick Living on their profile so their dates and places can be printed.")
    if options.style == "crossings" and undated:
        notes.append(f"{_count(undated, 'person has', 'people have')} places lived without a start year, "
                     "so those journeys are not drawn.")
    if options.style == "crossings" and places.unclear & set(places.labels.values()):
        names = sorted(label for label, key in places.labels.items() if key in places.unclear)
        notes.append(f"Saved at two different locations, so not on the map: {', '.join(names)}.")
    data = PrintData(family, {keys[pid]: p.display_name for pid, p in people.items()}, notes)
    if options.story_id:
        await _add_story(db, actor, options, data, people, keys)
    elif options.photo_id:
        raise PrintError("Choose a story to go with the photo.")
    return data


async def _add_story(db, actor, options, data, people, keys) -> None:
    story = await db.get(Story, options.story_id)
    if story is None or story.person_id not in people:
        raise PrintError("Choose a story about someone on this tree.")
    entry = data.family["people"][keys[story.person_id]]
    if entry["living"] and not options.living_names:
        raise PrintError("That story is about someone living, and living names are turned off.")
    body = story_paragraphs(story.body)
    if not body:
        raise PrintError("That story has no text yet.")
    dates = "–".join(d for d in (entry.get("born"), entry.get("died")) if d) if (
        entry.get("born") and entry.get("died")) else ""
    data.family["story"] = {
        "person": keys[story.person_id], "title": story.title.strip(), "body": body,
        "life": " · ".join(x for x in (dates, entry.get("place")) if x),
    }
    if not options.photo_id:
        return
    media = await db.get(Media, options.photo_id)
    path = None
    if (media is not None and media.media_type == "image" and media.file_path
            and media.visibility != "hidden" and await can_view_media(db, actor, media)):
        path = get_media_file_path(media.file_path)
    if not path or not os.path.isfile(path):
        raise PrintError("That photo could not be opened. Choose another.")
    data.photo_path = path
    data.family["story"]["photo"] = {"src": "photo.jpg", "caption": media.caption or media.title or ""}


# ─── Running the print engine ──────────────────────────────────────

_one_at_a_time = asyncio.Lock()


def _browser() -> str | None:
    configured = get_settings().PRINT_CHROME.strip()
    if configured:
        return configured if os.path.isfile(configured) else None
    found = sorted(Path.home().glob(
        "Library/Caches/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell"))
    return str(found[-1]) if found else None


def print_unavailable() -> str | None:
    """Why this server cannot make print files, or None if it can."""
    missing = []
    if not (ENGINE_DIR / "render.mjs").is_file():
        missing.append("the print engine")
    if not shutil.which(get_settings().PRINT_NODE):
        missing.append("Node 22 or later")
    if not _browser():
        missing.append("Chromium (PRINT_CHROME)")
    if not all(map(shutil.which, ("pdftoppm", "pdffonts", "pdfimages"))):
        missing.append("Poppler")
    return ", ".join(missing) or None


def _save_photo(source: str, target: Path) -> None:
    # Saved afresh, so location and camera details in the original never reach the print file.
    try:
        with Image.open(source) as image:
            photo = ImageOps.exif_transpose(image).convert("RGB")
            photo.thumbnail((4500, 4500), Image.Resampling.LANCZOS)
            Image.frombytes("RGB", photo.size, photo.tobytes()).save(target, "JPEG", quality=95, subsampling=0)
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise PrintError("That photo could not be opened. Choose another.") from exc


REPORT = {
    "conflicts": "Two parents are equally likely, so neither is shown:",
    "confirm": "Please check:",
    "leftOut": "Not drawn:",
    "broken": "Broken link:",
    "loops": "Loop in the family links:",
}


def _named(text: str, names: dict[str, str]) -> str:
    return re.sub(r"fb-\d+-id", lambda m: names.get(m.group(), "someone"), text)


async def render_print(data: PrintData, style: str) -> PrintResult:
    if missing := print_unavailable():
        raise PrintError(f"Printing is not set up on this server. Missing: {missing}.")
    if _one_at_a_time.locked():
        raise PrintError("Another print is being made. Try again in a minute.")
    async with _one_at_a_time:
        with tempfile.TemporaryDirectory(prefix="family-print-") as folder:
            work, out = Path(folder), Path(folder) / "out"
            if data.photo_path:
                await asyncio.to_thread(_save_photo, data.photo_path, work / "photo.jpg")
            (work / "family.json").write_text(json.dumps(data.family, ensure_ascii=False), "utf-8")
            await _run_engine(style, work, out)
            try:
                report = json.loads((out / "report.json").read_text("utf-8"))
            except (OSError, ValueError) as exc:
                raise PrintError("The print files could not be made. Try again.") from exc
            return _collect(data, style, out, report)


def _separate_account(work: Path) -> list[str]:
    """In a container the app runs as root. The browser must not: give it an account that cannot read the data."""
    if os.geteuid() != 0:
        return []
    name = get_settings().PRINT_USER.strip()
    try:
        account = pwd.getpwnam(name)
    except KeyError as exc:
        raise PrintError("Printing is not set up on this server. PRINT_USER must name an account.") from exc
    if account.pw_uid == 0:
        raise PrintError("Printing is not set up on this server. PRINT_USER must not be root.")
    for path in (work, *work.iterdir()):
        os.chown(path, account.pw_uid, account.pw_gid)
    # setpriv, because the server's event loop (uvloop) cannot start a program as someone else.
    return ["setpriv", f"--reuid={account.pw_uid}", f"--regid={account.pw_gid}", "--clear-groups", "--no-new-privs",
            # If memory runs out, the system stops the browser and never the app.
            "choom", "-n", "1000", "--"]


async def _run_engine(style: str, work: Path, out: Path) -> None:
    # Only what the engine needs: the app's own secrets stay out of the browser's environment.
    account = _separate_account(work)
    env = {"PATH": os.environ.get("PATH", ""), "HOME": str(work) if account else os.environ.get("HOME", str(work)),
           "TMPDIR": str(work), "CHROME": _browser() or "", "OUT": str(out),
           "WORKERS": "1",  # one page at a time, to keep memory down
           "CHROME_FLAGS": get_settings().PRINT_CHROME_FLAGS}
    process = await asyncio.create_subprocess_exec(
        *account, get_settings().PRINT_NODE, str(ENGINE_DIR / "render.mjs"), style, str(work / "family.json"),
        env=env, cwd=work, start_new_session=True,
        stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
    try:
        if await asyncio.wait_for(process.wait(), RENDER_SECONDS) in {OUT_OF_MEMORY, -signal.SIGKILL}:
            raise PrintError("The server ran out of memory while drawing this. Try another style, or give it more memory.")
    except TimeoutError as exc:
        raise PrintError("Making the print took too long. Check the internet connection and try again.") from exc
    finally:
        # The browser is a child of the engine, so end the whole group, whatever happened.
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
        await process.wait()


def _collect(data: PrintData, style: str, out: Path, report: dict) -> PrintResult:
    result = PrintResult({}, {}, [], list(data.notes))
    for kind in ("poster", "cover", "story"):
        name = f"family-{style}-{kind}"
        page = report.get(name)
        if page is None:
            continue
        label = kind.capitalize()
        result.faults += [f"{label}: {_named(f, data.names)}" for f in dict.fromkeys(page.get("faults") or [])]
        result.notes += [f"{label}: {_named(w, data.names)}" for w in dict.fromkeys(page.get("warnings") or [])]
        result.notes += [f"{label}, name shortened: {_named(s, data.names)}"
                         for s in dict.fromkeys(page.get("shortened") or [])]
        if kind == "poster":
            for key, intro in REPORT.items():
                result.notes += [f"{intro} {_named(x, data.names)}" for x in (page.get("report") or {}).get(key, [])]
        pdf = out / f"{name}.pdf"
        if pdf.is_file():
            result.pdfs[kind] = pdf.read_bytes()
            result.previews[kind] = [p.read_bytes() for p in sorted(out.glob(f"{name}-*.png"))]
    if not result.pdfs:
        raise PrintError("The print files could not be made. " + " ".join(result.faults[:1]))
    result.notes = list(dict.fromkeys(result.notes))
    return result
