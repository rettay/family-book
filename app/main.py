import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import HTTPException
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
import app.models  # noqa: F401
from app.routes.health import router as health_router
from app.routes.auth_routes import router as auth_router
from app.routes.persons import router as persons_router
from app.routes.relationships import router as relationships_router
from app.routes.tree import router as tree_router
from app.routes.media import router as media_router

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    data_dir = settings.resolved_data_dir
    os.makedirs(os.path.join(data_dir, "media"), exist_ok=True)
    os.makedirs(os.path.join(data_dir, "backups"), exist_ok=True)

    if settings.sqlite_database_path:
        db_parent = Path(settings.sqlite_database_path).resolve().parent
        data_root = Path(data_dir).resolve()
        if db_parent != data_root:
            logger.warning(
                "SQLite database path %s is outside DATA_DIR %s; verify Railway volume mounts",
                settings.sqlite_database_path,
                data_dir,
            )

    from app.services.bootstrap_service import ensure_bootstrap_admin
    from app.services.protection_service import ensure_sensitive_person_fields_protected
    from app.services.theme_service import sync_runtime_theme
    from app.database import async_session_factory
    await ensure_bootstrap_admin()
    await ensure_sensitive_person_fields_protected()
    async with async_session_factory() as session:
        await sync_runtime_theme(app, session)
        await session.commit()

    # Start Matrix bot if configured
    from app.matrix.startup import start_matrix_bot, stop_matrix_bot
    await start_matrix_bot()

    # Start backup scheduler
    from app.backup.scheduler import start_backup_scheduler, stop_backup_scheduler
    start_backup_scheduler()

    yield

    # Graceful shutdown
    await stop_matrix_bot()
    stop_backup_scheduler()


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="Family Tree",
        description="Private, self-hosted family tree and archive",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.ENABLE_API_DOCS else None,
        redoc_url="/redoc" if settings.ENABLE_API_DOCS else None,
        openapi_url="/openapi.json" if settings.ENABLE_API_DOCS else None,
    )

    # Phase 1 routes
    application.include_router(health_router)
    application.include_router(auth_router)
    application.include_router(persons_router)
    application.include_router(relationships_router)
    application.include_router(tree_router)
    application.include_router(media_router)

    # HTML page routes (HTMX frontend)
    from app.routes.pages import router as pages_router
    application.include_router(pages_router)

    # Calendar routes
    from app.routes.calendar import router as calendar_router
    application.include_router(calendar_router)

    # Timeline routes
    from app.routes.timeline import router as timeline_router
    application.include_router(timeline_router)

    # Wiki routes
    from app.routes.wiki import router as wiki_router
    application.include_router(wiki_router)

    # Occupation routes
    from app.routes.occupations import router as occupations_router
    application.include_router(occupations_router)

    # Research routes
    from app.routes.research import router as research_router
    application.include_router(research_router)

    # Import and external records routes
    from app.routes.imports import router as imports_router
    from app.routes.external_records import router as external_records_router
    from app.routes.exports import router as exports_router
    from app.routes.hosted_platform import router as hosted_platform_router
    from app.routes.onboarding import router as onboarding_router
    from app.routes.prompts import router as prompts_router
    from app.routes.book_export import router as book_export_router
    from app.routes.prints import router as prints_router
    from app.routes.sicily import router as sicily_router
    application.include_router(imports_router)
    application.include_router(external_records_router)
    application.include_router(exports_router)
    application.include_router(hosted_platform_router)
    application.include_router(onboarding_router)
    application.include_router(prompts_router)
    application.include_router(book_export_router)
    application.include_router(prints_router)
    application.include_router(sicily_router)

    # Phase 3 routes (infrastructure)
    from app.backup.routes import router as backup_router
    from app.inbound.routes import router as inbound_router
    from app.pwa.routes import router as pwa_router
    application.include_router(backup_router)
    application.include_router(inbound_router)
    application.include_router(pwa_router)

    # Demo mode — read-only walkthrough, no auth required
    from app.routes.demo import router as demo_router
    application.include_router(demo_router)

    # 401 handler: redirect to /login for page routes, JSON for API routes
    _API_PREFIXES = ("/api/", "/auth/", "/health")

    @application.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException):
        path = request.url.path
        is_api = any(path.startswith(p) for p in _API_PREFIXES)
        if exc.status_code == 401 and not is_api:
            return RedirectResponse(f"/login?return_to={path}", status_code=302)
        from fastapi.responses import JSONResponse
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
        )

    # Security middleware
    from app.middleware.security import add_security_middleware
    add_security_middleware(application)

    # i18n setup
    from app.i18n import load_translations
    load_translations()

    static_dir = os.path.join(os.path.dirname(__file__), "static")
    if os.path.isdir(static_dir):
        application.mount("/static", StaticFiles(directory=static_dir), name="static")

    return application


app = create_app()
