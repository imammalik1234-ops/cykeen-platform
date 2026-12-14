"""Application factory; serve frontend and API together on one origin."""

import logging
import threading
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from backend.ai_api import router as ai_router
from backend.ai_provider import OpenAIProvider
from backend.ai_runtime import AIControls
from backend.auth import LoginLimiter
from backend.auth import router as auth_router
from backend.config import Settings
from backend.database import make_engine
from backend.logging_config import configure_logging
from backend.notifications import router as notification_router
from backend.project_api import router as project_router
from backend.request_limits import APIBodyLimit, APIRequestLimiter, security_headers
from backend.tasks import router
from backend.workspace_api import router as workspace_router

FRONTEND = Path(__file__).resolve().parents[1] / "frontend"
logger = logging.getLogger(__name__)


def create_app(settings=None, engine=None):
    configure_logging()
    settings = settings or Settings()
    app = FastAPI(
        title="CYKEEN API",
        description="Task management and collaboration for CYKEEN.",
        version="1.0.0",
    )
    app.state.settings = settings
    app.state.engine = engine if engine is not None else make_engine(settings.database_url)
    app.state.login_limiter = LoginLimiter()
    app.state.api_limiter = APIRequestLimiter(settings)
    app.state.auth_slots = threading.BoundedSemaphore(settings.auth_max_concurrent)
    app.state.ai_controls = AIControls(settings)
    app.state.ai_provider = OpenAIProvider()
    app.add_middleware(
        APIBodyLimit,
        max_bytes=settings.api_body_limit_bytes,
        timeout=settings.api_body_timeout_seconds,
    )
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts.split(","))

    @app.middleware("http")
    async def security_headers_and_origin(request: Request, call_next):
        if request.url.path.startswith("/api/") and request.method not in {
            "GET",
            "HEAD",
            "OPTIONS",
        }:
            if request.headers.get("Origin") != settings.app_origin.rstrip("/"):
                return security_headers(
                    JSONResponse(
                        status_code=403, content={"detail": "Untrusted or missing Origin"}
                    ),
                    request.url.path,
                )
            if request.headers.get("Sec-Fetch-Site") == "cross-site":
                return security_headers(
                    JSONResponse(
                        status_code=403, content={"detail": "Cross-site request rejected"}
                    ),
                    request.url.path,
                )
            if (
                request.method in {"POST", "PUT", "PATCH"}
                and request.url.path != "/api/auth/logout"
            ):
                if request.headers.get("content-type", "").split(";")[0] != "application/json":
                    return security_headers(
                        JSONResponse(status_code=415, content={"detail": "Use application/json"}),
                        request.url.path,
                    )
        response = await call_next(request)
        return security_headers(response, request.url.path)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, error):
        # Pydantic errors otherwise echo rejected input (including passwords).
        errors = [
            {
                "loc": [
                    part if isinstance(part, int) else str(part)[:120] for part in item["loc"][:12]
                ],
                "msg": item["msg"][:300],
                "type": item["type"][:80],
            }
            for item in error.errors()[:20]
        ]
        return JSONResponse(status_code=422, content={"detail": errors})

    @app.exception_handler(IntegrityError)
    async def integrity_error(request: Request, error):
        logger.warning("database_constraint_conflict")
        return JSONResponse(
            status_code=409, content={"detail": "Record conflicts with existing data"}
        )

    @app.exception_handler(SQLAlchemyError)
    async def database_error(request: Request, error):
        logger.error("database_unavailable")
        return JSONResponse(
            status_code=503, content={"detail": "Database unavailable; check server configuration"}
        )

    app.include_router(auth_router)
    app.include_router(ai_router)
    app.include_router(router)
    app.include_router(notification_router)
    app.include_router(workspace_router)
    app.include_router(project_router)
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
    return app


app = create_app()
