"""Print page: tree posters, covers and story pages in four styles."""

from __future__ import annotations

import base64
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi import APIRouter, Depends, Form, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.access_control import can_view_media, get_accessible_person_ids
from app.auth import require_auth
from app.database import get_db
from app.models.media import Media
from app.models.person import Person
from app.models.story import Story
from app.roles import is_staff_actor
from app.routes.pages import _ctx, _get_locale, templates
from app.services.audit_service import log_audit
from app.services.print_service import (
    LANGUAGES,
    STYLES,
    PrintError,
    PrintOptions,
    build_print_data,
    print_unavailable,
    render_print,
)

router = APIRouter(tags=["prints"])


async def require_staff(current_user: Person = Depends(require_auth)) -> Person:
    if not is_staff_actor(current_user):
        raise HTTPException(status_code=403, detail="Staff access required")
    return current_user


async def _page(request, db, user, options: PrintOptions, *, status_code: int = 200, **extra) -> HTMLResponse:
    allowed = await get_accessible_person_ids(db, user)
    people = (await db.execute(
        select(Person).where(Person.id.in_(allowed)).order_by(Person.last_name, Person.first_name)
    )).scalars().all()
    names = {p.id: p.display_name for p in people}
    stories = (await db.execute(
        select(Story).where(Story.person_id.in_(allowed)).order_by(Story.title)
    )).scalars().all()
    photos = [m for m in (await db.execute(
        select(Media).where(Media.media_type == "image", Media.file_path.is_not(None), Media.visibility != "hidden")
        .order_by(Media.created_at.desc()).limit(200)
    )).scalars() if await can_view_media(db, user, m)]
    return templates.TemplateResponse(
        "prints.html",
        _ctx(request, user, active_page="prints", people=people, names=names, stories=stories, photos=photos,
             styles=STYLES, languages=LANGUAGES, options=options, unavailable=print_unavailable(), **extra),
        status_code=status_code,
    )


@router.get("/prints", response_class=HTMLResponse)
async def prints_page(
    request: Request,
    person_id: str = Query(""),
    current_user: Person = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    locale = _get_locale(request)
    options = PrintOptions(subject_id=person_id, lang=locale if locale in LANGUAGES else "en")
    return await _page(request, db, current_user, options)


@router.post("/prints")
async def make_print(
    request: Request,
    subject_id: str = Form(...),
    style: str = Form("quarters"),
    colour: str = Form(""),
    lang: str = Form("en"),
    title: str = Form("", max_length=120),
    subtitle: str = Form("", max_length=200),
    follow: str = Form("birth"),
    living_names: bool = Form(False),
    birth_surnames: bool = Form(False),
    story_id: str = Form(""),
    photo_id: str = Form(""),
    action: str = Form("preview"),
    current_user: Person = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
):
    options = PrintOptions(
        subject_id=subject_id, style=style, colour=colour, lang=lang, title=title, subtitle=subtitle, follow=follow,
        living_names=living_names, birth_surnames=birth_surnames, story_id=story_id, photo_id=photo_id,
    )
    try:
        data = await build_print_data(db, current_user, options)
        result = await render_print(data, options.style)
    except PrintError as exc:
        return await _page(request, db, current_user, options, status_code=422, error=str(exc))

    if action != "download":
        previews = {kind: [base64.b64encode(p).decode() for p in pages] for kind, pages in result.previews.items()}
        return await _page(request, db, current_user, options, previews=previews,
                           faults=result.faults, notes=result.notes)

    await log_audit(db, current_user.id, "export", "person", subject_id, new_value={
        "format": "print", "style": style, "pages": sorted(result.pdfs),
        "living_names": living_names, "count": len(data.names), "faults": len(result.faults),
    })
    buffer = BytesIO()
    with ZipFile(buffer, "w", ZIP_DEFLATED) as archive:
        for kind, pdf in result.pdfs.items():
            archive.writestr(f"family-print/{style}-{kind}.pdf", pdf)
    name = "family-print-DRAFT.zip" if result.faults else "family-print.zip"
    return Response(buffer.getvalue(), media_type="application/zip", headers={
        "Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "private, no-store",
    })
