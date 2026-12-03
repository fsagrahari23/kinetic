"""Credits: welcome balance, renting needs credits, settlement, running out, admin grants."""
import datetime

import pytest

from kinetic_api import models
from kinetic_api.api.deps import get_credit_policy
from kinetic_api.app import app
from kinetic_api.maintenance import scheduler_policy
from kinetic_api.core.database import SessionLocal
from kinetic_api.services.capacity import CapacityService
from kinetic_api.services.credit_service import CreditPolicy, CreditService, vram_gb_hours
from kinetic_api.services.job_lifecycle import JobLifecycle
from kinetic_api.services.scheduler import SchedulerService
from kinetic_api.uow import UnitOfWork
from kinetic_api.utils.time import utcnow
from conftest import HEARTBEAT

ON = CreditPolicy(enabled=True, starting_balance=20, spend_per_vram_gb_hour=1, earn_per_vram_gb_hour=1)
OFF = CreditPolicy(enabled=False, starting_balance=20, spend_per_vram_gb_hour=1, earn_per_vram_gb_hour=1)


@pytest.fixture
def credits_on():
    app.dependency_overrides[get_credit_policy] = lambda: ON
    yield ON
    app.dependency_overrides.pop(get_credit_policy, None)


def run_scheduler(policy):
    db = SessionLocal()
    try:
        uow = UnitOfWork(db)
        return SchedulerService(uow, JobLifecycle(), CapacityService(uow), scheduler_policy(),
                                credits=CreditService(uow, policy)).run_once()
    finally:
        db.close()


def set_running_since(job_id, hours_ago):
    db = SessionLocal()
    try:
        db.query(models.Job).filter(models.Job.id == job_id).update(
            {models.Job.running_at: utcnow() - datetime.timedelta(hours=hours_ago)})
        db.commit()
    finally:
        db.close()


@pytest.fixture
def provider(client, make_user, enroll_machine):
    headers = make_user()
    machine_id, machine_headers = enroll_machine(headers)
    assert client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT).status_code == 200
    return headers, machine_headers


def start_session(client, renter, machine_headers, vram=4):
    r = client.post("/rent", headers=renter, json={"vram_required": vram, "cpu_cores": 2, "ram_gb": 4})
    assert r.status_code == 200, r.text
    job_id = r.json()["job_id"]
    client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    client.post("/complete-job", headers=machine_headers,
                json={"job_id": job_id, "status": "done", "jupyter_url": "https://x.trycloudflare.com"})
    return job_id


def finish_session(client, renter, machine_headers, job_id):
    client.post("/stop-session", headers=renter, json={"job_id": job_id})
    client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)


def credits_of(client, headers):
    return client.get("/credits/me", headers=headers).json()


# --- pure ------------------------------------------------------------------------

def test_cost_is_gpu_memory_times_running_hours():
    now = datetime.datetime(2026, 1, 1, 12)
    job = models.Job(vram_required=4096, running_at=now - datetime.timedelta(hours=2))
    assert vram_gb_hours(job, now) == pytest.approx(8.0)
    assert vram_gb_hours(models.Job(vram_required=4096), now) == 0.0


# --- HTTP ------------------------------------------------------------------------

def test_credits_off_by_default(client, make_user):
    user = make_user()
    body = credits_of(client, user)
    assert body["enabled"] is False and body["balance"] == 20 and body["entries"] == []
    assert client.get("/auth/config").json()["credits_enabled"] is False


def test_renting_needs_credits(client, admin_headers, make_user, provider, credits_on):
    renter = make_user()
    user_id = client.get("/auth/me", headers=renter).json()["id"]
    assert credits_of(client, renter)["available"] == 20

    r = client.post(f"/admin/users/{user_id}/credits", headers=admin_headers, json={"amount": -19.5, "note": "test"})
    assert r.status_code == 200 and r.json()["balance"] == 0.5

    r = client.post("/rent", headers=renter, json={"vram_required": 4})   # needs 1 credit (15 min × 4 GB)
    assert r.status_code == 402 and r.json()["code"] == "insufficient_credits"
    assert client.post("/rent", headers=renter, json={"vram_required": 2}).status_code == 200


def test_session_is_charged_and_provider_paid_once(client, make_user, provider, credits_on):
    provider_headers, machine_headers = provider
    renter = make_user()
    job_id = start_session(client, renter, machine_headers, vram=4)
    set_running_since(job_id, 2)

    running = credits_of(client, renter)
    assert running["running_cost"] == pytest.approx(8, abs=0.1) and running["available"] == pytest.approx(12, abs=0.1)

    finish_session(client, renter, machine_headers, job_id)
    assert run_scheduler(ON)["credits_settled"] >= 1
    run_scheduler(ON)   # settling again changes nothing

    mine = credits_of(client, renter)
    assert mine["balance"] == pytest.approx(12, abs=0.1) and mine["running_cost"] == 0
    assert [e["kind"] for e in mine["entries"]] == ["spend", "welcome"]
    assert mine["entries"][0]["job_id"] == job_id

    theirs = credits_of(client, provider_headers)
    assert theirs["balance"] == pytest.approx(28, abs=0.1)
    assert [e["kind"] for e in theirs["entries"]] == ["earn", "welcome"]


def test_session_on_own_machine_earns_nothing(client, provider, credits_on):
    provider_headers, machine_headers = provider
    job_id = start_session(client, provider_headers, machine_headers, vram=2)
    set_running_since(job_id, 1)
    finish_session(client, provider_headers, machine_headers, job_id)
    run_scheduler(ON)
    assert [e["kind"] for e in credits_of(client, provider_headers)["entries"]] == ["spend", "welcome"]


def test_running_out_of_credits_stops_the_session(client, make_user, provider, credits_on):
    _, machine_headers = provider
    renter = make_user()
    job_id = start_session(client, renter, machine_headers, vram=4)
    set_running_since(job_id, 6)                          # 24 credits > 20 balance
    assert run_scheduler(ON)["out_of_credits_stopped"] == 1
    assert client.get(f"/session-status/{job_id}", headers=renter).json()["status"] == "stopping"


def test_usage_while_disabled_is_never_charged(client, make_user, provider, credits_on):
    _, machine_headers = provider
    renter = make_user()
    job_id = start_session(client, renter, machine_headers, vram=4)
    set_running_since(job_id, 3)
    finish_session(client, renter, machine_headers, job_id)
    run_scheduler(OFF)                                    # settled while credits were off
    run_scheduler(ON)
    assert credits_of(client, renter)["balance"] == 20 and credits_of(client, renter)["entries"] == []


def test_admin_grants_and_sees_balances(client, admin_headers, make_user, credits_on):
    member = make_user()
    member_id = client.get("/auth/me", headers=member).json()["id"]

    assert client.post(f"/admin/users/{member_id}/credits", headers=member, json={"amount": 5}).status_code == 403
    assert client.post(f"/admin/users/{'0' * 32}/credits", headers=admin_headers, json={"amount": 5}).status_code == 404
    assert client.post(f"/admin/users/{member_id}/credits", headers=admin_headers, json={"amount": 0}).status_code == 422
    r = client.post(f"/admin/users/{member_id}/credits", headers=admin_headers, json={"amount": 5, "note": "Thanks!"})
    assert r.status_code == 200 and r.json()["balance"] == 25

    users = {u["id"]: u for u in client.get("/admin/users", headers=admin_headers).json()}
    assert users[member_id]["credits_balance"] == 25
    grant = credits_of(client, member)["entries"][0]
    assert grant["kind"] == "grant" and grant["note"] == "Thanks!"


def test_admin_users_has_no_balance_when_disabled(client, admin_headers, make_user):
    make_user()
    assert all(u["credits_balance"] is None for u in client.get("/admin/users", headers=admin_headers).json())


def test_deleting_a_user_removes_their_ledger(client, admin_headers, make_user, credits_on):
    member = make_user()
    member_id = client.get("/auth/me", headers=member).json()["id"]
    client.post(f"/admin/users/{member_id}/credits", headers=admin_headers, json={"amount": 5})
    assert client.delete(f"/admin/users/{member_id}", headers=admin_headers).status_code == 200
    db = SessionLocal()
    try:
        assert db.query(models.CreditEntry).filter(models.CreditEntry.user_id == member_id).count() == 0
    finally:
        db.close()
