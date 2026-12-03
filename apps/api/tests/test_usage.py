"""Usage accounting: session history, personal usage report, admin usage per account."""
import datetime

import pytest

from kinetic_api import models
from kinetic_api.core.database import SessionLocal
from kinetic_api.services.usage_service import seconds_by_day, used_seconds
from kinetic_api.utils.time import utcnow
from conftest import HEARTBEAT

T0 = datetime.datetime(2026, 3, 1, 22, 0, 0)


def job(running_at=None, ended_at=None, vram_mb=4096, cpus=2):
    return models.Job(running_at=running_at, ended_at=ended_at, vram_required=vram_mb, cpu_cores=cpus)


# --- pure accounting -------------------------------------------------------------

def test_session_that_never_ran_uses_nothing():
    assert used_seconds(job(), T0, T0 + datetime.timedelta(hours=5)) == 0


def test_usage_is_clipped_to_the_window():
    j = job(running_at=T0 - datetime.timedelta(hours=2), ended_at=T0 + datetime.timedelta(hours=1))
    assert used_seconds(j, T0, T0 + datetime.timedelta(hours=10)) == 3600


def test_running_session_counts_until_now():
    j = job(running_at=T0)
    assert used_seconds(j, T0, T0 + datetime.timedelta(minutes=30)) == 1800


def test_usage_is_split_at_midnight():
    j = job(running_at=T0, ended_at=T0 + datetime.timedelta(hours=3))   # 22:00 → 01:00
    by_day = seconds_by_day(j, T0 - datetime.timedelta(days=1), T0 + datetime.timedelta(days=1))
    assert by_day == {datetime.date(2026, 3, 1): 7200, datetime.date(2026, 3, 2): 3600}


# --- HTTP ------------------------------------------------------------------------

@pytest.fixture
def provider(client, make_user, enroll_machine):
    headers = make_user()
    machine_id, machine_headers = enroll_machine(headers)
    assert client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT).status_code == 200
    return headers, machine_id, machine_headers


def run_session(client, renter, machine_headers, hours_ago):
    """Rent, start and stop a session that ran from `hours_ago` hours ago until now."""
    job_id = client.post("/rent", headers=renter, json={"vram_required": 4, "cpu_cores": 2, "ram_gb": 4}).json()["job_id"]
    client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    r = client.post("/complete-job", headers=machine_headers,
                    json={"job_id": job_id, "status": "done", "jupyter_url": "https://x.trycloudflare.com"})
    assert r.status_code == 200
    db = SessionLocal()
    try:
        db.query(models.Job).filter(models.Job.id == job_id).update(
            {models.Job.running_at: utcnow() - datetime.timedelta(hours=hours_ago)})
        db.commit()
    finally:
        db.close()
    client.post("/stop-session", headers=renter, json={"job_id": job_id})
    client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    return job_id


def test_history_lists_only_my_sessions(client, make_user, provider):
    _, _, machine_headers = provider
    renter, other = make_user(), make_user()
    job_id = run_session(client, renter, machine_headers, hours_ago=2)

    history = client.get("/sessions/history", headers=renter).json()
    assert [h["job_id"] for h in history] == [job_id]
    item = history[0]
    assert item["status"] == "stopped" and item["vram_required_mb"] == 4096
    assert 2 * 3600 - 60 <= item["duration_seconds"] <= 2 * 3600 + 60
    assert item["running_at"] and item["ended_at"]

    assert client.get("/sessions/history", headers=other).json() == []


def test_history_pages_backwards(client, make_user, provider):
    _, _, machine_headers = provider
    renter = make_user()
    first = run_session(client, renter, machine_headers, hours_ago=1)
    second = run_session(client, renter, machine_headers, hours_ago=1)
    assert [h["job_id"] for h in client.get("/sessions/history?limit=1", headers=renter).json()] == [second]
    assert [h["job_id"] for h in client.get(f"/sessions/history?before={second}", headers=renter).json()] == [first]
    assert client.get("/sessions/history?limit=0", headers=renter).status_code == 422


def test_usage_report_for_renter_and_provider(client, make_user, provider):
    provider_headers, _, machine_headers = provider
    renter = make_user()
    run_session(client, renter, machine_headers, hours_ago=3)

    mine = client.get("/usage/me?days=7", headers=renter).json()
    assert mine["days"] == 7 and len(mine["daily"]) == 7
    assert mine["rented"]["sessions"] == 1
    assert 2.95 <= mine["rented"]["hours"] <= 3.05
    assert 11.8 <= mine["rented"]["vram_gb_hours"] <= 12.2       # 4 GB for 3 hours
    assert mine["provided"]["sessions"] == 0
    assert abs(sum(d["rented_hours"] for d in mine["daily"]) - mine["rented"]["hours"]) < 0.05

    served = client.get("/usage/me", headers=provider_headers).json()
    assert served["days"] == 30 and served["provided"]["sessions"] == 1
    assert 2.95 <= served["provided"]["hours"] <= 3.05
    assert served["rented"]["sessions"] == 0


def test_usage_requires_sign_in_and_valid_days(client, make_user):
    assert client.get("/usage/me").status_code == 401
    assert client.get("/sessions/history").status_code == 401
    assert client.get("/usage/me?days=0", headers=make_user()).status_code == 422
    assert client.get("/usage/me?days=999", headers=make_user()).status_code == 422


def test_admin_usage_per_account(client, admin_headers, make_user, provider):
    provider_headers, _, machine_headers = provider
    renter = make_user()
    run_session(client, renter, machine_headers, hours_ago=1)
    renter_email = client.get("/auth/me", headers=renter).json()["email"]
    provider_email = client.get("/auth/me", headers=provider_headers).json()["email"]

    body = client.get("/admin/usage?days=1", headers=admin_headers).json()
    rows = {u["email"]: u for u in body["users"]}
    assert rows[renter_email]["rented"]["sessions"] == 1
    assert rows[provider_email]["provided"]["sessions"] == 1
    assert client.get("/admin/usage", headers=renter).status_code == 403
