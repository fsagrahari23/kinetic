"""
Functional tests for auth, quotas and the session lifecycle
(ported from the old test_qa_suite.py script).
"""
import pytest

from kinetic_api import models
from kinetic_api.core import security
from kinetic_api.core.database import SessionLocal
from conftest import ADMIN_EMAIL, HEARTBEAT


@pytest.fixture
def online_machine(client, make_user, enroll_machine):
    machine_id, headers = enroll_machine(make_user())
    r = client.post("/heartbeat", headers=headers, json=HEARTBEAT)
    assert r.status_code == 200
    return machine_id, headers


def test_admin_login_and_me(client, admin_headers):
    r = client.get("/auth/me", headers=admin_headers)
    assert r.status_code == 200
    assert r.json()["email"] == ADMIN_EMAIL and r.json()["is_admin"] is True


def test_wrong_password_rejected(client):
    r = client.post("/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong"})
    assert r.status_code == 401


def test_non_admin_cannot_use_admin_api(client, make_user):
    assert client.get("/admin/dashboard", headers=make_user()).status_code == 403


def test_quota_enforced(client, make_user, online_machine):
    student = make_user(max_vram_gb=4.0, max_cpu_cores=4, max_ram_gb=8)
    r = client.post("/rent", headers=student, json={"vram_required": 8, "cpu_cores": 2, "ram_gb": 4})
    assert r.status_code == 400 and "VRAM" in r.json()["detail"]
    r = client.post("/rent", headers=student, json={"vram_required": 2, "cpu_cores": 8, "ram_gb": 4})
    assert r.status_code == 400 and "CPU" in r.json()["detail"]


def test_one_active_session_per_user(client, make_user, online_machine):
    student = make_user()
    assert client.post("/rent", headers=student, json={"vram_required": 2}).status_code == 200
    assert client.post("/rent", headers=student, json={"vram_required": 2}).status_code == 409


def test_full_session_lifecycle(client, admin_headers, make_user, online_machine):
    machine_id, machine_headers = online_machine
    student = make_user()

    r = client.post("/rent", headers=student, json={"vram_required": 3, "cpu_cores": 2, "ram_gb": 4})
    assert r.status_code == 200
    job_id, token = r.json()["job_id"], r.json()["access_token"]

    # Agent picks the job up on its next heartbeat
    r = client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    dispatched = r.json()["jobs"]
    assert dispatched == [{"job_id": job_id, "token": token, "cpu_cores": 2, "ram_gb": 4, "vram_gb": 3.0}]

    # Agent reports the tunnel URL
    url = "https://abc.trycloudflare.com?token=" + token
    r = client.post("/complete-job", headers=machine_headers,
                    json={"job_id": job_id, "status": "done", "jupyter_url": url})
    assert r.status_code == 200

    status = client.get(f"/session-status/{job_id}", headers=student).json()
    assert (status["status"], status["jupyter_url"]) == ("running", url)
    assert client.post("/start-jupyter", headers=student, json={"token": token}).json()["jupyter_url"] == url

    sessions = client.get("/admin/dashboard", headers=admin_headers).json()["active_sessions"]
    assert job_id in [s["job_id"] for s in sessions]

    # User stops → agent is told to stop on its next heartbeat
    assert client.post("/stop-session", headers=student, json={"job_id": job_id}).status_code == 200
    r = client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    assert r.json()["stop_jobs"] == [{"job_id": job_id, "token": token}]
    assert client.get(f"/session-status/{job_id}", headers=student).json()["status"] == "stopped"

    # And can rent again
    assert client.post("/rent", headers=student, json={"vram_required": 2}).status_code == 200


def test_agent_error_is_reported_to_user(client, make_user, online_machine):
    _, machine_headers = online_machine
    student = make_user()
    job_id = client.post("/rent", headers=student, json={"vram_required": 2}).json()["job_id"]
    client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    client.post("/complete-job", headers=machine_headers,
                json={"job_id": job_id, "status": "error", "detail": "Docker not running"})
    r = client.get(f"/session-status/{job_id}", headers=student)
    assert (r.json()["status"], r.json()["detail"]) == ("failed", "Docker not running")


def test_admin_terminate_and_deactivate(client, admin_headers, make_user, online_machine):
    _, machine_headers = online_machine
    student = make_user()
    # Terminating a session that never reached its machine ends it immediately.
    job_id = client.post("/rent", headers=student, json={"vram_required": 2}).json()["job_id"]
    assert client.post(f"/admin/sessions/{job_id}/terminate", headers=admin_headers).status_code == 200
    assert client.get(f"/session-status/{job_id}", headers=student).json()["status"] == "stopped"
    r = client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    assert r.json()["jobs"] == [] and r.json()["stop_jobs"] == []

    # A dispatched session is stopped by the agent on its next heartbeat.
    job_id = client.post("/rent", headers=student, json={"vram_required": 2}).json()["job_id"]
    client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    assert client.post(f"/admin/sessions/{job_id}/terminate", headers=admin_headers).status_code == 200
    r = client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
    assert job_id in [j["job_id"] for j in r.json()["stop_jobs"]]

    me = client.get("/auth/me", headers=student).json()
    r = client.patch(f"/admin/users/{me['id']}", headers=admin_headers, json={"is_active": False})
    assert r.status_code == 200
    assert client.get("/auth/me", headers=student).status_code == 401


def test_deactivated_provider_machine_is_locked_out(client, admin_headers, make_user, enroll_machine):
    provider = make_user()
    _, machine_headers = enroll_machine(provider)
    assert client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT).status_code == 200
    user_id = client.get("/auth/me", headers=provider).json()["id"]
    client.patch(f"/admin/users/{user_id}", headers=admin_headers, json={"is_active": False})
    assert client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT).status_code == 403
