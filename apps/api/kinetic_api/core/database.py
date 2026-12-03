"""
database.py — SQLAlchemy engine, session factory and the request-scoped session dependency.

Kinetic runs on PostgreSQL. `docker compose up` starts one; for running the API by hand,
`docker compose up -d db` and point DATABASE_URL at it (see apps/api/.env.example).
SQLite still works when DATABASE_URL says so explicitly: the test suite uses it, and it
is handy for a quick look, but it is single-process only (no separate worker, no replicas).
"""
import os

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from . import config  # noqa: F401  (loads .env before DATABASE_URL is read)


class DatabaseNotConfiguredError(RuntimeError):
    pass


def normalize_url(url: str) -> str:
    """Accept the usual postgres:// and postgresql:// URLs and use the psycopg 3 driver.

    SQLAlchemy's default driver for postgresql:// differs between versions, so name it.
    URLs that already name a driver (postgresql+psycopg2://...) are left alone.
    """
    url = url.strip()
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, str(default)))
    except ValueError:
        return default


DATABASE_URL = normalize_url(os.getenv("DATABASE_URL") or "")
if not DATABASE_URL:
    raise DatabaseNotConfiguredError(
        "DATABASE_URL is not set. Start PostgreSQL with `docker compose up -d db` and set "
        "DATABASE_URL=postgresql://kinetic:<POSTGRES_PASSWORD>@localhost:5432/kinetic "
        "(see apps/api/.env.example)."
    )

IS_SQLITE = DATABASE_URL.startswith("sqlite")
IS_POSTGRES = DATABASE_URL.startswith("postgresql")

if IS_SQLITE:
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    # Per process. API processes × (pool + overflow) + the worker must stay under
    # PostgreSQL's max_connections (100 by default).
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_size=_int_env("DB_POOL_SIZE", 5),
        max_overflow=_int_env("DB_MAX_OVERFLOW", 10),
        pool_recycle=1800,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """FastAPI dependency: one DB session per request, shared by every dependency in it."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
