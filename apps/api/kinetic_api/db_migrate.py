"""
Run database migrations at startup.

Fresh databases: run every migration.
Several processes may start at once (API replicas, the worker): an advisory lock
makes them take turns, and the ones that wait find nothing left to do.

Databases from before Alembic (tables exist, no alembic_version): add any
columns/tables the old auto-ALTER code would have added, stamp them at the
baseline revision, then run the newer migrations.
"""
import pathlib

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, text

from .core import locks
from .core.database import engine
from .core.logging import get_logger

log = get_logger("migrations")
_MIGRATIONS_DIR = pathlib.Path(__file__).resolve().parent / "migrations"
BASELINE = "0001_baseline"

# Columns added over time by the pre-Alembic startup code: (table, column, DDL type)
_LEGACY_COLUMNS = [
    ("jobs", "token", "VARCHAR"),
    ("jobs", "jupyter_url", "VARCHAR"),
    ("jobs", "cpu_cores", "INTEGER DEFAULT 2"),
    ("jobs", "ram_gb", "INTEGER DEFAULT 8"),
    ("jobs", "started_at", "TIMESTAMP"),
    ("jobs", "user_id", "VARCHAR"),
    ("jobs", "error_message", "VARCHAR"),
    ("machines", "shared_ram_gb", "REAL DEFAULT 8.0"),
    ("machines", "gpu_utilization_percent", "REAL DEFAULT 0.0"),
    ("machines", "owner_id", "VARCHAR"),
    ("machines", "api_key_hash", "VARCHAR"),
    ("machines", "created_at", "TIMESTAMP"),
]


def _alembic_config(connection) -> Config:
    cfg = Config()
    cfg.set_main_option("script_location", str(_MIGRATIONS_DIR))
    cfg.attributes["connection"] = connection
    return cfg


def _patch_legacy_schema(connection) -> None:
    inspector = inspect(connection)
    for table, column, ddl in _LEGACY_COLUMNS:
        if table in inspector.get_table_names():
            existing = {c["name"] for c in inspector.get_columns(table)}
            if column not in existing:
                log.info("Legacy upgrade: adding %s.%s", table, column)
                connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
    if "enrollment_tokens" not in inspector.get_table_names():
        from .models import EnrollmentToken
        EnrollmentToken.__table__.create(connection)


def run_migrations(target_engine=None) -> None:
    with (target_engine or engine).begin() as connection:
        locks.lock_in_transaction(connection, locks.MIGRATIONS)
        tables = set(inspect(connection).get_table_names())
        cfg = _alembic_config(connection)
        if "alembic_version" not in tables and "users" in tables:
            log.info("Existing pre-Alembic database detected; upgrading it in place")
            _patch_legacy_schema(connection)
            command.stamp(cfg, BASELINE)
        command.upgrade(cfg, "head")
    log.info("Database schema is up to date")
