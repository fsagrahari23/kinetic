"""
Shared pytest fixtures. Each test session uses a fresh database, never the
developer's real one:

- default: SQLite in a temp directory (no setup needed)
- TEST_DATABASE_URL=postgresql://...: that PostgreSQL database, wiped first
  (CI runs the suite this way; never point it at a database you care about)
"""
import os
import sys
import tempfile
import pathlib

import pytest

_TMP = tempfile.mkdtemp(prefix="kinetic-tests-")
_TEST_DB = os.environ.get("TEST_DATABASE_URL", "").strip()
os.environ["DATABASE_URL"] = _TEST_DB or f"sqlite:///{_TMP}/test.db"
os.environ["REDIS_URL"] = ""                      # in-memory rate limits; Redis is tested with fakeredis
os.environ["KINETIC_ENV"] = "development"
os.environ["JWT_SECRET_KEY"] = "test-secret-" + "x" * 40
os.environ["ADMIN_EMAIL"] = "admin@test.local"
os.environ["ADMIN_PASSWORD"] = "admin-test-password"
os.environ["CORS_ORIGINS"] = "http://localhost:3000"
os.environ["SCHEDULER_INTERVAL_SECONDS"] = "0"   # tests run the scheduler explicitly
for _rule in ("RATE_LIMIT_LOGIN", "RATE_LIMIT_SIGNUP", "RATE_LIMIT_ENROLL"):
    os.environ[_rule] = "100000/60"              # rate-limit tests install strict limiters themselves

BACKEND_DIR = pathlib.Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

if _TEST_DB:
    from kinetic_api.core.database import engine as _engine  # noqa: E402
    with _engine.begin() as _conn:
        _conn.execute(text("DROP SCHEMA public CASCADE"))
        _conn.execute(text("CREATE SCHEMA public"))

from kinetic_api import models  # noqa: E402
from kinetic_api.app import app  # noqa: E402
from kinetic_api.core.database import SessionLocal  # noqa: E402

ADMIN_EMAIL = os.environ["ADMIN_EMAIL"]
ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]


@pytest.fixture(scope="session")
def client():
    # The context manager runs the app's lifespan: migrations + admin bootstrap.
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def isolate_cluster(client):
    """Every test starts with no online machines and no sessions holding capacity."""
    db = SessionLocal()
    try:
        db.query(models.Machine).update({models.Machine.last_heartbeat: None})
        db.query(models.Job).filter(
            models.Job.status.in_([s.value for s in models.HOLDING_STATUSES])
        ).update({models.Job.status: "stopped"}, synchronize_session=False)
        db.commit()
    finally:
        db.close()


@pytest.fixture(scope="session")
def admin_headers(client):
    r = client.post("/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def make_user(client, admin_headers):
    counter = {"n": 0}

    def _make(**quota):
        counter["n"] += 1
        email = f"user{os.urandom(4).hex()}@test.local"
        body = {"email": email, "password": "user-password-123",
                "max_vram_gb": 8.0, "max_cpu_cores": 8, "max_ram_gb": 16}
        body.update(quota)
        r = client.post("/admin/users", headers=admin_headers, json=body)
        assert r.status_code == 201, r.text
        r = client.post("/auth/login", json={"email": email, "password": "user-password-123"})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    return _make


@pytest.fixture
def enroll_machine(client):
    """Enroll a machine for the given user; returns (machine_id, machine_headers)."""

    def _enroll(user_headers, machine_id=None, sharing="public"):
        # `sharing` is only used the first time (when the provider hasn't chosen yet).
        r = client.post("/provider/enrollment-tokens", headers=user_headers, json={"sharing": sharing})
        assert r.status_code == 201, r.text
        body = {"enrollment_token": r.json()["enrollment_token"]}
        if machine_id:
            body["machine_id"] = machine_id
        r = client.post("/agent/register", json=body)
        assert r.status_code == 200, r.text
        data = r.json()
        return data["machine_id"], {"Authorization": f"Bearer {data['machine_key']}"}

    return _enroll


HEARTBEAT = {
    "vram_total_mb": 8192.0,
    "vram_free_mb": 8192.0,
    "cpus": 8,
    "shared_ram_gb": 16.0,
    "status": "online",
    "gpu_utilization_percent": 50.0,
}
