"""Research page — top-level entry point for genealogy record search."""

from __future__ import annotations

import logging
import os

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.access_control import can_manage_person, get_person_access
from app.roles import is_admin_actor
from app.auth import require_auth
from app.database import get_db
from app.i18n import translate
from app.models.person import Person
from app.models.saved_record import SavedRecord
from app.models.base import generate_uuid
from app.services.external_records import SearchParams, search_all_sources, source_results_to_dict
from app.services.research_service import get_available_sources
from app.services.theme_service import get_runtime_theme_from_app

router = APIRouter(tags=["research"])
logger = logging.getLogger(__name__)

_template_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "templates")
templates = Jinja2Templates(directory=_template_dir)


def _ctx(request: Request, current_user: Person | None = None, **kwargs):
    locale = request.cookies.get("locale", "en")
    app_theme = get_runtime_theme_from_app(request.app)
    return {
        "request": request,
        "current_user": current_user,
        "locale": locale,
        "t": lambda key: translate(key, locale),
        "app_theme": app_theme,
        "brand_display_name": app_theme["brand_display_name"],
        "brand_tagline": app_theme["brand_tagline"],
        **kwargs,
    }


# ── HTML Page ─────────────────────────────────────────────────────────


@router.get("/research", response_class=HTMLResponse)
async def research_index(
    request: Request,
    person_id: str | None = Query(None),
    current_user: Person = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Research index page showing available sources and search entry point."""
    sources = get_available_sources()
    person_context = None
    prefill_query = ""

    if person_id:
        result = await db.execute(
            select(Person).where(Person.id == person_id, Person.lifecycle_state == "active")
        )
        person = result.scalar_one_or_none()
        if person and (
            person.is_root
            or not (await get_person_access(db, current_user, person)).can_view_profile
        ):
            person = None  # Root person redaction — never expose name
        person_context = person
        if person_context:
            parts = []
            if person_context.first_name:
                parts.append(person_context.first_name)
            if person_context.last_name:
                parts.append(person_context.last_name)
            prefill_query = " ".join(parts)

    return templates.TemplateResponse(
        "research.html",
        _ctx(
            request,
            current_user,
            sources=sources,
            genealogy_admin=is_admin_actor(current_user),
            person_context=person_context,
            prefill_query=prefill_query,
            active_page="research",
        ),
    )


# ── HTMX Search Results Partial ──────────────────────────────────────


@router.get("/partials/research-results", response_class=HTMLResponse)
async def research_results_partial(
    request: Request,
    q: str = Query("", description="Search query"),
    person_id: str | None = Query(None),
    current_user: Person = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """HTMX endpoint: search external records and return HTML partial."""
    error = None
    results = []

    if not q.strip() and not person_id:
        return templates.TemplateResponse(
            "partials/research_results.html",
            _ctx(request, current_user, results=[], error=None),
        )

    params = SearchParams(query=q.strip())

    if person_id:
        result = await db.execute(
            select(Person).where(Person.id == person_id, Person.lifecycle_state == "active")
        )
        person = result.scalar_one_or_none()
        if (
            person
            and not person.is_root
            and (await get_person_access(db, current_user, person)).can_view_profile
        ):
            params.first_name = person.first_name or ""
            params.last_name = person.last_name or ""
            params.birth_date = person.birth_date or ""
            params.birth_place = person.birth_place or ""

    if not params.query and not params.first_name and not params.last_name:
        return templates.TemplateResponse(
            "partials/research_results.html",
            _ctx(request, current_user, results=[], error=None),
        )

    try:
        raw_results = await search_all_sources(params)
        results = [source_results_to_dict(r) for r in raw_results]
    except Exception as exc:
        logger.exception("Research search failed for q=%r", q)
        error = str(exc)

    return templates.TemplateResponse(
        "partials/research_results.html",
        _ctx(request, current_user, results=results, error=error),
    )


# ── Saved Records API ────────────────────────────────────────────────


class SaveRecordRequest(BaseModel):
    person_id: str
    title: str = Field(max_length=500)
    url: str | None = Field(None, max_length=2000)
    source: str = Field(max_length=100)
    snippet: str | None = None


@router.post("/api/research/saved-records")
async def save_record(
    body: SaveRecordRequest,
    current_user: Person = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Save an external record to a person."""
    result = await db.execute(
        select(Person).where(Person.id == body.person_id, Person.lifecycle_state == "active")
    )
    person = result.scalar_one_or_none()
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")
    if not can_manage_person(current_user, person):
        raise HTTPException(status_code=403, detail="Access denied")

    record = SavedRecord(
        id=generate_uuid(),
        person_id=body.person_id,
        title=body.title,
        url=body.url,
        source=body.source,
        snippet=body.snippet,
        saved_by=current_user.id,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    return {
        "id": record.id,
        "person_id": record.person_id,
        "title": record.title,
        "url": record.url,
        "source": record.source,
        "snippet": record.snippet,
        "saved_by": record.saved_by,
        "created_at": str(record.created_at),
    }


@router.get("/api/research/saved-records/{person_id}")
async def list_saved_records(
    person_id: str,
    current_user: Person = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """List saved records for a person."""
    result = await db.execute(
        select(Person).where(Person.id == person_id, Person.lifecycle_state == "active")
    )
    person = result.scalar_one_or_none()
    if not person or not (await get_person_access(db, current_user, person)).can_view_profile:
        raise HTTPException(status_code=404, detail="Person not found")

    records_result = await db.execute(
        select(SavedRecord)
        .where(SavedRecord.person_id == person_id)
        .order_by(SavedRecord.created_at.desc())
    )
    records = records_result.scalars().all()

    return {
        "records": [
            {
                "id": r.id,
                "person_id": r.person_id,
                "title": r.title,
                "url": r.url,
                "source": r.source,
                "snippet": r.snippet,
                "saved_by": r.saved_by,
                "created_at": str(r.created_at),
            }
            for r in records
        ]
    }


@router.delete("/api/research/saved-records/{record_id}")
async def delete_saved_record(
    record_id: str,
    current_user: Person = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Delete a saved record."""
    result = await db.execute(select(SavedRecord).where(SavedRecord.id == record_id))
    record = result.scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=404, detail="Saved record not found")

    # Check access to the person this record belongs to
    person_result = await db.execute(select(Person).where(Person.id == record.person_id))
    person = person_result.scalar_one_or_none()
    if person and not can_manage_person(current_user, person):
        raise HTTPException(status_code=403, detail="Access denied")

    await db.delete(record)
    await db.commit()

    return {"deleted": True}
