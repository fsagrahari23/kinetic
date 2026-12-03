"""Upgrading a database created by the pre-Alembic versions."""
import sqlite3

from sqlalchemy import create_engine, inspect, text

from kinetic_api.db_migrate import run_migrations

LEGACY_SCHEMA = """
CREATE TABLE users (id VARCHAR PRIMARY KEY, email VARCHAR NOT NULL UNIQUE, password_hash VARCHAR NOT NULL,
    is_admin BOOLEAN, is_active BOOLEAN, max_vram_gb FLOAT, max_cpu_cores INTEGER, max_ram_gb INTEGER,
    created_at DATETIME);
CREATE TABLE machines (id VARCHAR PRIMARY KEY, tailscale_ip VARCHAR, vram_total_mb FLOAT, vram_free_mb FLOAT,
    cpus INTEGER, status VARCHAR, last_heartbeat DATETIME);
CREATE TABLE jobs (id INTEGER PRIMARY KEY, machine_id VARCHAR, vram_required FLOAT, cpus_required INTEGER,
    status VARCHAR, token VARCHAR, jupyter_url VARCHAR, cpu_cores INTEGER, ram_gb INTEGER,
    started_at DATETIME, user_id VARCHAR);
INSERT INTO users (id, email, password_hash) VALUES ('u1', 'a@b.org', 'x');
INSERT INTO machines (id) VALUES ('node-1');
INSERT INTO jobs (id, machine_id, status, user_id, started_at) VALUES (1, 'node-1', 'done', 'u1', '2026-01-01');
INSERT INTO jobs (id, machine_id, status, user_id, started_at) VALUES (2, 'node-1', 'assigned', 'u1', '2026-01-02');
INSERT INTO jobs (id, machine_id, status, jupyter_url, started_at) VALUES (3, 'node-1', 'error', 'Docker down', '2026-01-03');
"""


def test_legacy_database_is_upgraded_in_place(tmp_path):
    path = tmp_path / "legacy.db"
    with sqlite3.connect(path) as conn:
        conn.executescript(LEGACY_SCHEMA)

    engine = create_engine(f"sqlite:///{path}")
    run_migrations(engine)
    run_migrations(engine)  # idempotent

    with engine.connect() as conn:
        version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar()
        rows = {r.id: r for r in conn.execute(text(
            "SELECT id, status, jupyter_url, error_message, running_at, ended_at FROM jobs"))}
    assert version == "0006_provider_users"
    # Two active sessions for one user: the newest is kept, the older one closed.
    assert rows[2].status == "provisioning"
    assert rows[1].status == "failed" and "more than one active session" in rows[1].error_message
    # Old error text moves out of jupyter_url.
    assert rows[3].status == "failed" and rows[3].error_message == "Docker down" and rows[3].jupyter_url is None
    # Usage backfill: finished sessions get an end time; sessions that never ran count as zero.
    assert rows[1].ended_at is not None and rows[3].ended_at is not None and rows[2].ended_at is None
    assert all(r.running_at is None for r in rows.values())

    columns = {c["name"] for c in inspect(engine).get_columns("machines")}
    assert {"owner_id", "api_key_hash", "shared_ram_gb"} <= columns
    assert {"enrollment_tokens", "credit_entries"} <= set(inspect(engine).get_table_names())
    # Sessions that ended before credits existed are never charged.
    with engine.connect() as conn:
        unsettled = conn.execute(text("SELECT COUNT(*) FROM jobs WHERE ended_at IS NOT NULL AND settled_at IS NULL")).scalar()
    assert unsettled == 0


def test_fresh_database_matches_models(tmp_path):
    from kinetic_api.core.database import Base
    from kinetic_api import models  # noqa: F401

    engine = create_engine(f"sqlite:///{tmp_path / 'fresh.db'}")
    run_migrations(engine)
    inspector = inspect(engine)
    for table in Base.metadata.sorted_tables:
        db_columns = {c["name"] for c in inspector.get_columns(table.name)}
        assert {c.name for c in table.columns} == db_columns, table.name
