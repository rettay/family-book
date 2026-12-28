"""Records in Sicily, on the Research page: town history, where to look, search log, parent check."""

import os
from datetime import date

from fastapi import APIRouter, Depends, Form, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.access_control import can_manage_person, get_person_access
from app.auth import require_auth
from app.database import get_db
from app.i18n import translate
from app.models.person import Person
from app.models.relationships import ParentChild
from app.models.research_log import ResearchLogEntry
from app.services import sicily
from app.services.audit_service import log_audit
from app.services.date_intelligence_service import presumed_living, year_in

router = APIRouter(tags=["research"])
templates = Jinja2Templates(
    directory=os.path.join(os.path.dirname(os.path.dirname(__file__)), "templates")
)
YEARS = (1500, date.today().year)


async def _researchable(db: AsyncSession, user: Person, person_id: str | None) -> Person | None:
    """The person, if this user may see them and they are not living."""
    person = await db.get(Person, person_id) if person_id else None
    if person is None or person.is_root or presumed_living(person):
        return None
    return person if (await get_person_access(db, user, person)).can_view_profile else None


async def _parents(db: AsyncSession, user: Person, person: Person) -> dict[str, Person | None]:
    """The one father and one mother in the tree, when the user may see them."""
    rows = await db.execute(
        select(Person)
        .join(ParentChild, ParentChild.parent_id == Person.id)
        .where(ParentChild.child_id == person.id, ParentChild.kind == "biological")
    )
    found: dict[str, list[Person]] = {"male": [], "female": []}
    for parent in rows.scalars():
        if (
            parent.gender in found
            and not parent.is_root
            and (await get_person_access(db, user, parent)).can_view_profile
        ):
            found[parent.gender].append(parent)
    return {
        key: found[gender][0] if len(found[gender]) == 1 else None
        for key, gender in (("father", "male"), ("mother", "female"))
    }


async def _render(
    request: Request,
    db: AsyncSession,
    user: Person,
    person: Person | None,
    *,
    place: str | None,
    year: int | None,
    event: str,
    message: str | None = None,
    entry: dict | None = None,
) -> HTMLResponse:
    locale = request.cookies.get("locale", "en")

    def t(key: str, **values) -> str:
        text = translate(f"research.sicily.{key}", locale)
        for name, value in values.items():
            text = text.replace("{" + name + "}", str(value))
        return text

    if person and place is None:
        # Fill in from the profile, but only when the birthplace is in Sicily.
        place = person.birth_place if sicily.find_towns(person.birth_place) else ""
        if place:
            year = year_in(person.birth_date) or year_in(person.birth_date_raw)
    place = (place or "").strip()
    towns = [
        {
            "name": town["name"],
            "former": town["former"],
            "history": sicily.history(town, year),
            "also_province": sicily.plain(town["name"]) in sicily.provinces(),
            "steps": sicily.where_to_look(
                town, year, event, male=not person or person.gender != "female"
            )
            if year
            else [],
        }
        for town in sicily.find_towns(place)
    ]

    log = []
    if person:
        parents = await _parents(db, user, person)
        rows = await db.execute(
            select(ResearchLogEntry, Person)
            .outerjoin(Person, Person.id == ResearchLogEntry.searched_by)
            .where(ResearchLogEntry.person_id == person.id)
            .order_by(ResearchLogEntry.created_at.desc())
        )
        for row, by in rows:
            log.append(
                {
                    "entry": row,
                    "by": by.display_name if by else "",
                    "check": sicily.check_parents(
                        row.father_read, row.mother_read, row.seen_as, **parents
                    ),
                }
            )

    return templates.TemplateResponse(
        "partials/sicily.html",
        {
            "request": request,
            "t": t,
            "person": person,
            "can_log": bool(person and can_manage_person(user, person)),
            "place": place,
            "year": year,
            "event": event,
            "towns": towns,
            "names": sicily.town_names(),
            "source": sicily.source(),
            "log": log,
            "message": message,
            "form": entry or {},
            "events": sicily.EVENTS,
            "record_types": sicily.RECORD_TYPES,
            "outcomes": sicily.OUTCOMES,
            "seen_as": sicily.SEEN_AS,
            "years": YEARS,
        },
    )


def _as_year(text: str | None) -> int | None:
    text = (text or "").strip()
    year = int(text) if text.isdecimal() and len(text) == 4 else None
    return year if year and YEARS[0] <= year <= YEARS[1] else None


@router.get("/partials/sicily", response_class=HTMLResponse)
async def sicily_panel(
    request: Request,
    person_id: str | None = Query(None),
    place: str | None = Query(None, max_length=200),
    year: str | None = Query(None, max_length=10),
    event: str = Query("birth"),
    user: Person = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    return await _render(
        request,
        db,
        user,
        await _researchable(db, user, person_id),
        place=place,
        year=_as_year(year),
        event=event if event in sicily.EVENTS else "birth",
    )


@router.post("/partials/sicily/log", response_class=HTMLResponse)
async def add_search(
    request: Request,
    person_id: str = Form(...),
    archive: str = Form("", max_length=200),
    place: str = Form("", max_length=200),
    record_type: str = Form("other"),
    year_from: str = Form(""),
    year_to: str = Form(""),
    outcome: str = Form(""),
    seen_as: str = Form(""),
    father_read: str = Form("", max_length=200),
    mother_read: str = Form("", max_length=200),
    url: str = Form("", max_length=2000),
    notes: str = Form("", max_length=4000),
    again: bool = Form(False),
    guide_place: str = Form(""),
    guide_year: str = Form(""),
    guide_event: str = Form("birth"),
    user: Person = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    person = await _researchable(db, user, person_id)
    if person is None:
        raise HTTPException(status_code=404, detail="Person not found")
    if not can_manage_person(user, person):
        raise HTTPException(status_code=403, detail="Access denied")

    first, last = _as_year(year_from), _as_year(year_to or year_from)
    fields = {
        "archive": archive.strip(),
        "place": place.strip(),
        "record_type": record_type if record_type in sicily.RECORD_TYPES else "other",
        "year_from": first,
        "year_to": last,
        "outcome": outcome,
        "seen_as": seen_as if outcome == "found" and seen_as in sicily.SEEN_AS else None,
        "father_read": father_read.strip() or None if outcome == "found" else None,
        "mother_read": mother_read.strip() or None if outcome == "found" else None,
        "url": url.strip() or None,
        "notes": notes.strip() or None,
    }
    message = None
    if not (fields["archive"] and fields["place"] and first and last and first <= last):
        message = "need_fields"
    elif outcome not in sicily.OUTCOMES:
        message = "need_fields"
    elif fields["url"] and not fields["url"].lower().startswith(("https://", "http://")):
        message = "bad_link"
    elif not again and await _already_searched(db, person.id, fields):
        message = "already_searched"
    else:
        entry = ResearchLogEntry(person_id=person.id, searched_by=user.id, **fields)
        db.add(entry)
        await db.flush()
        await log_audit(db, user.id, "create", "research_log_entry", entry.id)
        await db.commit()

    typed = {**fields, "father_read": father_read, "mother_read": mother_read, "seen_as": seen_as}
    return await _render(
        request,
        db,
        user,
        person,
        place=guide_place,
        year=_as_year(guide_year),
        event=guide_event if guide_event in sicily.EVENTS else "birth",
        message=message or "saved",
        entry=typed if message else None,
    )


async def _already_searched(db: AsyncSession, person_id: str, new: dict) -> bool:
    """A finished search of the same register that covers all these years. "Blocked" never counts."""
    rows = await db.execute(
        select(ResearchLogEntry).where(
            ResearchLogEntry.person_id == person_id,
            ResearchLogEntry.record_type == new["record_type"],
            ResearchLogEntry.outcome == "not_found",
            ResearchLogEntry.year_from <= new["year_from"],
            ResearchLogEntry.year_to >= new["year_to"],
        )
    )
    same = (sicily.plain(new["archive"]), sicily.plain(new["place"]))
    return any((sicily.plain(r.archive), sicily.plain(r.place)) == same for r in rows.scalars())


@router.delete("/partials/sicily/log/{entry_id}", response_class=HTMLResponse)
async def delete_search(
    entry_id: str,
    request: Request,
    place: str = Query(""),
    year: str = Query(""),
    event: str = Query("birth"),
    user: Person = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    entry = await db.get(ResearchLogEntry, entry_id)
    person = await _researchable(db, user, entry.person_id) if entry else None
    if person is None:
        raise HTTPException(status_code=404, detail="Search not found")
    if not can_manage_person(user, person):
        raise HTTPException(status_code=403, detail="Access denied")
    await db.delete(entry)
    await log_audit(db, user.id, "delete", "research_log_entry", entry_id)
    await db.commit()
    return await _render(
        request, db, user, person, place=place, year=_as_year(year), event=event
    )
