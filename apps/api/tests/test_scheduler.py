"""Background maintenance, driven with an injected clock."""
import datetime

import pytest

from kinetic_api import models
from kinetic_api.maintenance import scheduler_policy
from kinetic_api.core.database import SessionLocal
from kinetic_api.services.capacity import CapacityService
from kinetic_api.services.job_lifecycle import JobLifecycle
from kinetic_api.services.scheduler import SchedulerService
from kinetic_api.uow import UnitOfWork
from kinetic_api.utils.time import utcnow
from conftest import HEARTBEAT


def run_scheduler(at):
    db = SessionLocal()
    try:
        uow = UnitOfWork(db)
        return SchedulerService(uow, JobLifecycle(lambda: at), CapacityService(uow),
                                scheduler_policy(), clock=lambda: at).run_once()
    finally:
        db.close()


def status_of(client, headers, job_id):
    return client.get(f"/session-status/{job_id}", headers=headers).json()


@pytest.fixture
def session(client, make_user, enroll_machine):
    _, machine_headers = enroll_machine(make_user())
    client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    renter = make_user()
    job_id = client.post("/rent", headers=renter, json={"vram_required": 2}).json()["job_id"]
    client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)  # -> provisioning
    return {"renter": renter, "machine": machine_headers, "job_id": job_id}


def _set(job_id, **fields):
    db = SessionLocal()
    try:
        db.query(models.Job).filter(models.Job.id == job_id).update(fields)
        db.commit()
    finally:
        db.close()


def test_nothing_happens_to_healthy_sessions(client, session):
    counts = run_scheduler(utcnow())
    assert status_of(client, session["renter"], session["job_id"])["status"] == "provisioning"
    assert counts["provisioning_timeouts"] == 0


def test_provisioning_timeout_fails_session(client, session):
    run_scheduler(utcnow() + datetime.timedelta(minutes=31))
    status = status_of(client, session["renter"], session["job_id"])
    assert status["status"] == "failed" and "did not start" in status["detail"]


def test_machine_going_silent_fails_its_sessions(client, session):
    client.post("/complete-job", headers=session["machine"],
                json={"job_id": session["job_id"], "status": "running", "jupyter_url": "https://a.trycloudflare.com"})
    run_scheduler(utcnow() + datetime.timedelta(minutes=6))
    status = status_of(client, session["renter"], session["job_id"])
    assert status["status"] == "failed" and "offline" in status["detail"]


def test_idle_long_session_is_stopped_busy_one_is_kept(client, session):
    client.post("/complete-job", headers=session["machine"],
                json={"job_id": session["job_id"], "status": "running", "jupyter_url": "https://a.trycloudflare.com"})
    now = utcnow()
    _set(session["job_id"], started_at=now - datetime.timedelta(hours=9))

    client.post("/heartbeat", headers=session["machine"], json={**HEARTBEAT, "gpu_utilization_percent": 80})
    run_scheduler(now)
    assert status_of(client, session["renter"], session["job_id"])["status"] == "running"

    client.post("/heartbeat", headers=session["machine"], json={**HEARTBEAT, "gpu_utilization_percent": 1})
    run_scheduler(now)
    assert status_of(client, session["renter"], session["job_id"])["status"] == "stopping"


def test_hard_cap_stops_even_busy_sessions(client, session):
    client.post("/complete-job", headers=session["machine"],
                json={"job_id": session["job_id"], "status": "running", "jupyter_url": "https://a.trycloudflare.com"})
    now = utcnow()
    _set(session["job_id"], started_at=now - datetime.timedelta(hours=49))
    client.post("/heartbeat", headers=session["machine"], json={**HEARTBEAT, "gpu_utilization_percent": 99})
    counts = run_scheduler(now)
    assert counts["max_age_stopped"] == 1
    assert status_of(client, session["renter"], session["job_id"])["status"] == "stopping"
