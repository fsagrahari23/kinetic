"""
Regression tests for the security fixes made before open-sourcing.
Each test describes the attack it prevents.
"""
import datetime
import os
import subprocess
import sys

import pytest

from kinetic_api import models
from kinetic_api.core import security
from kinetic_api.core.database import SessionLocal
from conftest import BACKEND_DIR, HEARTBEAT


def _rent_on_new_machine(client, make_user, enroll_machine):
    """Provider enrolls a machine, renter rents it, agent picks the job up."""
    provider = make_user()
    machine_id, machine_headers = enroll_machine(provider)
    r = client.post("/heartbeat", headers=machine_headers, json={**HEARTBEAT, "machine_id": machine_id})
    assert r.status_code == 200, r.text

    renter = make_user()
    r = client.post("/rent", headers=renter, json={"vram_required": 2, "cpu_cores": 2, "ram_gb": 4})
    assert r.status_code == 200, r.text
    rent = r.json()
    return {
        "provider": provider, "renter": renter, "machine_id": machine_id,
        "machine_headers": machine_headers, "job_id": rent["job_id"], "token": rent["access_token"],
    }


# ---------------------------------------------------------------------------
# Machine authentication
# ---------------------------------------------------------------------------

def test_heartbeat_requires_machine_key(client):
    r = client.post("/heartbeat", json={**HEARTBEAT, "machine_id": "node-x"})
    assert r.status_code == 401


def test_heartbeat_rejects_forged_key(client):
    r = client.post("/heartbeat", headers={"Authorization": "Bearer kmk_forged"}, json=HEARTBEAT)
    assert r.status_code == 401


def test_heartbeat_rejects_user_jwt(client, make_user):
    r = client.post("/heartbeat", headers=make_user(), json=HEARTBEAT)
    assert r.status_code == 401


def test_machine_cannot_impersonate_another_machine(client, make_user, enroll_machine):
    _, headers_a = enroll_machine(make_user())
    machine_b, _ = enroll_machine(make_user())
    r = client.post("/heartbeat", headers=headers_a, json={**HEARTBEAT, "machine_id": machine_b})
    assert r.status_code == 403


def test_job_tokens_only_dispatched_to_assigned_machine(client, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    # Another enrolled machine heartbeats — it must not receive the job.
    _, other_headers = enroll_machine(make_user())
    r = client.post("/heartbeat", headers=other_headers, json=HEARTBEAT)
    assert r.status_code == 200
    assert r.json()["jobs"] == []
    # The assigned machine gets it.
    r = client.post("/heartbeat", headers=s["machine_headers"], json=HEARTBEAT)
    assert [j["job_id"] for j in r.json()["jobs"]] == [s["job_id"]]


def test_complete_job_requires_machine_key(client, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    r = client.post("/complete-job", json={"job_id": s["job_id"], "status": "done",
                                           "jupyter_url": "https://evil.example/phish"})
    assert r.status_code == 401


def test_other_machine_cannot_rewrite_job_url(client, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    _, other_headers = enroll_machine(make_user())
    r = client.post("/complete-job", headers=other_headers,
                    json={"job_id": s["job_id"], "status": "done", "jupyter_url": "https://evil.example/phish"})
    assert r.status_code == 404


def test_complete_job_rejects_non_https_url_and_unknown_status(client, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    h = s["machine_headers"]
    r = client.post("/complete-job", headers=h,
                    json={"job_id": s["job_id"], "status": "done", "jupyter_url": "javascript:alert(1)"})
    assert r.status_code == 422
    r = client.post("/complete-job", headers=h, json={"job_id": s["job_id"], "status": "pending"})
    assert r.status_code == 422


def test_late_running_report_does_not_resurrect_stopped_session(client, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    r = client.post("/stop-session", headers=s["renter"], json={"job_id": s["job_id"]})
    assert r.status_code == 200
    r = client.post("/complete-job", headers=s["machine_headers"],
                    json={"job_id": s["job_id"], "status": "running", "jupyter_url": "https://x.trycloudflare.com"})
    assert r.json()["status"] == "ignored"


# ---------------------------------------------------------------------------
# Enrollment
# ---------------------------------------------------------------------------

def test_enrollment_requires_login(client):
    assert client.post("/provider/enrollment-tokens").status_code == 401


def test_enrollment_token_is_single_use(client, make_user):
    token = client.post("/provider/enrollment-tokens", headers=make_user(), json={"sharing": "public"}).json()["enrollment_token"]
    assert client.post("/agent/register", json={"enrollment_token": token}).status_code == 200
    assert client.post("/agent/register", json={"enrollment_token": token}).status_code == 401


def test_expired_enrollment_token_rejected(client, make_user):
    token = client.post("/provider/enrollment-tokens", headers=make_user(), json={"sharing": "public"}).json()["enrollment_token"]
    db = SessionLocal()
    try:
        row = db.query(models.EnrollmentToken).filter(
            models.EnrollmentToken.token_hash == security.hash_secret(token)).one()
        row.expires_at = datetime.datetime.utcnow() - datetime.timedelta(minutes=1)
        db.commit()
    finally:
        db.close()
    assert client.post("/agent/register", json={"enrollment_token": token}).status_code == 401


def test_cannot_hijack_machine_enrolled_by_someone_else(client, make_user, enroll_machine):
    machine_id, _ = enroll_machine(make_user(), machine_id="node-owned1")
    token = client.post("/provider/enrollment-tokens", headers=make_user(), json={"sharing": "public"}).json()["enrollment_token"]
    r = client.post("/agent/register", json={"enrollment_token": token, "machine_id": machine_id})
    assert r.status_code == 409


def test_machine_key_is_not_stored_in_plaintext(client, make_user, enroll_machine):
    machine_id, headers = enroll_machine(make_user())
    key = headers["Authorization"].split(" ", 1)[1]
    db = SessionLocal()
    try:
        m = db.query(models.Machine).filter(models.Machine.id == machine_id).one()
        assert m.api_key_hash and key not in m.api_key_hash
    finally:
        db.close()


def test_provider_sees_own_machines_only(client, make_user, enroll_machine):
    me = make_user()
    mine, _ = enroll_machine(me)
    theirs, _ = enroll_machine(make_user())
    ids = [m["id"] for m in client.get("/provider/machines", headers=me).json()]
    assert mine in ids and theirs not in ids


def test_agent_me(client, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    r = client.get("/agent/me", headers=s["machine_headers"])
    assert r.status_code == 200
    body = r.json()
    assert body["machine"]["id"] == s["machine_id"]
    assert [j["id"] for j in body["jobs"]] == [s["job_id"]]
    assert "token" not in body["jobs"][0]


# ---------------------------------------------------------------------------
# Session ownership (IDOR)
# ---------------------------------------------------------------------------

def test_session_status_hidden_from_other_users(client, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    client.post("/heartbeat", headers=s["machine_headers"], json=HEARTBEAT)  # agent picks the job up
    client.post("/complete-job", headers=s["machine_headers"],
                json={"job_id": s["job_id"], "status": "done",
                      "jupyter_url": "https://abc.trycloudflare.com?token=secret"})
    attacker = make_user()
    r = client.get(f"/session-status/{s['job_id']}", headers=attacker)
    assert r.status_code == 404
    assert "secret" not in r.text
    # The owner still sees it.
    r = client.get(f"/session-status/{s['job_id']}", headers=s["renter"])
    assert r.json()["status"] == "running"
    assert r.json()["jupyter_url"] == "https://abc.trycloudflare.com?token=secret"


def test_start_jupyter_rejects_other_users_token(client, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    r = client.post("/start-jupyter", headers=make_user(), json={"token": s["token"]})
    assert r.status_code == 401
    r = client.post("/start-jupyter", headers=s["renter"], json={"token": s["token"]})
    assert r.status_code == 200
    assert "machine_tailscale_ip" not in r.json()


def test_stop_session_cannot_stop_other_users_session(client, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    attacker = make_user()
    r = client.post("/stop-session", headers=attacker, json={"token": s["token"], "job_id": s["job_id"]})
    assert r.json()["status"] == "no_active_session"
    r = client.get(f"/session-status/{s['job_id']}", headers=s["renter"])
    assert r.json()["status"] == "pending"


def test_admin_jobs_does_not_leak_tokens(client, admin_headers, make_user, enroll_machine):
    s = _rent_on_new_machine(client, make_user, enroll_machine)
    r = client.get("/admin/jobs", headers=admin_headers)
    assert r.status_code == 200
    assert s["token"] not in r.text


# ---------------------------------------------------------------------------
# Information exposure
# ---------------------------------------------------------------------------

def test_machines_list_requires_login_and_hides_ips(client, make_user, enroll_machine):
    assert client.get("/machines").status_code == 401
    provider = make_user()
    _, h = enroll_machine(provider)
    client.post("/heartbeat", headers=h, json={**HEARTBEAT, "tailscale_ip": "100.64.0.7"})
    r = client.get("/machines", headers=provider)
    assert r.status_code == 200
    assert "100.64.0.7" not in r.text and "tailscale_ip" not in r.text


def test_install_scripts_never_contain_server_secrets(client):
    os.environ["TAILSCALE_AUTHKEY"] = "tskey-auth-SERVER-SECRET"
    try:
        for path in ("/install-script", "/install-script-windows"):
            r = client.get(path)
            assert r.status_code == 200
            assert "SERVER-SECRET" not in r.text
            assert "KINETIC_ENROLL_TOKEN" in r.text
    finally:
        del os.environ["TAILSCALE_AUTHKEY"]


def test_cors_rejects_unknown_origins(client):
    r = client.options("/auth/login", headers={
        "Origin": "https://evil.example",
        "Access-Control-Request-Method": "POST",
    })
    assert r.headers.get("access-control-allow-origin") is None
    r = client.options("/auth/login", headers={
        "Origin": "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
    })
    assert r.headers.get("access-control-allow-origin") == "http://localhost:3000"


# ---------------------------------------------------------------------------
# Insecure defaults
# ---------------------------------------------------------------------------

def _import_config(env_overrides):
    env = {k: v for k, v in os.environ.items()
           if k not in ("JWT_SECRET_KEY", "ADMIN_PASSWORD", "KINETIC_ENV", "CORS_ORIGINS")}
    env.update(env_overrides)
    return subprocess.run(
        [sys.executable, "-c", "import kinetic_api.core.config"],
        cwd=BACKEND_DIR, env=env, capture_output=True, text=True,
    )


@pytest.mark.parametrize("overrides", [
    {},  # nothing set
    {"JWT_SECRET_KEY": "change-me-in-production-please", "ADMIN_PASSWORD": "a-strong-admin-pass"},
    {"JWT_SECRET_KEY": "y" * 48, "ADMIN_PASSWORD": "changeme123"},
    {"JWT_SECRET_KEY": "y" * 48, "ADMIN_PASSWORD": "a-strong-admin-pass", "CORS_ORIGINS": "*"},
])
def test_production_refuses_insecure_config(overrides):
    r = _import_config({"KINETIC_ENV": "production", **overrides})
    assert r.returncode != 0
    assert "InsecureConfigError" in r.stderr


def test_production_accepts_real_secrets():
    r = _import_config({"KINETIC_ENV": "production", "JWT_SECRET_KEY": "y" * 48,
                        "ADMIN_PASSWORD": "a-strong-admin-pass"})
    assert r.returncode == 0, r.stderr


def test_default_admin_password_no_longer_works(client):
    r = client.post("/auth/login", json={"email": "admin@kinetic.local", "password": "changeme123"})
    assert r.status_code == 401


def test_agent_bundle_contains_code_but_no_secrets(client, tmp_path):
    import io
    import tarfile
    r = client.get("/static/agent.tar.gz")
    assert r.status_code == 200
    names = tarfile.open(fileobj=io.BytesIO(r.content)).getnames()
    assert "agent.py" in names and "kinetic_agent/main.py" in names and "gpushare_mount/sitecustomize.py" in names
    assert not any(n.endswith(("machine_key.txt", "agent_secret.txt", "host_config.json", ".env")) for n in names)
    assert not any("tests/" in n for n in names)
