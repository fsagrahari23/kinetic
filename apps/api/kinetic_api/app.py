"""
Application factory.

Request flow:  middleware → guard → DTO validation (pipes) → router → service
               → repositories (Unit of Work) → database
"""
import asyncio
import contextlib

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api.error_handlers import register_error_handlers
from .api.routers import admin, agent, auth, credits, downloads, health, install, provider, sessions, usage
from .core import config
from .core.logging import configure_logging, get_logger
from .maintenance import bootstrap, run_scheduler_once, scheduler_policy  # noqa: F401  (re-exported)
from .middleware.request_context import RequestContextMiddleware
from .middleware.security_headers import SecurityHeadersMiddleware

log = get_logger("app")


async def _scheduler_loop(interval: int) -> None:
    while True:
        await asyncio.sleep(interval)
        try:
            await asyncio.to_thread(run_scheduler_once)
        except Exception:
            log.exception("Scheduler pass failed")


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    if config.RUN_MIGRATIONS_ON_STARTUP:
        await asyncio.to_thread(bootstrap)
    task = None
    if config.RUN_SCHEDULER_IN_API and config.SCHEDULER_INTERVAL_SECONDS > 0:
        task = asyncio.create_task(_scheduler_loop(config.SCHEDULER_INTERVAL_SECONDS))
    try:
        yield
    finally:
        if task:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task


def create_app() -> FastAPI:
    configure_logging()
    app = FastAPI(title="Kinetic GPU Cluster API", version="0.2.0", lifespan=lifespan)

    register_error_handlers(app)

    # Starlette runs the last-added middleware first. CORS is outermost so even
    # error responses carry CORS headers.
    app.add_middleware(SecurityHeadersMiddleware, hsts=config.IS_PRODUCTION)
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.CORS_ORIGINS,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
        allow_credentials=False,
    )

    for module in (health, auth, sessions, usage, credits, provider, agent, admin, install, downloads):
        app.include_router(module.router)
    return app


app = create_app()
