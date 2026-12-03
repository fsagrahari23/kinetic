"""Middleware, error format and health checks."""
from fastapi import APIRouter

from kinetic_api.app import app


def test_request_id_is_generated_and_echoed(client):
    r = client.get("/")
    assert len(r.headers["x-request-id"]) >= 8
    r = client.get("/", headers={"X-Request-ID": "trace-12345678"})
    assert r.headers["x-request-id"] == "trace-12345678"


def test_malformed_request_id_is_replaced(client):
    r = client.get("/", headers={"X-Request-ID": "bad id\nwith newline"})
    assert r.headers["x-request-id"] != "bad id\nwith newline"


def test_security_headers(client):
    r = client.get("/")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["cache-control"] == "no-store"


def test_error_shape(client):
    r = client.get("/auth/me")
    body = r.json()
    assert r.status_code == 401
    assert body["code"] == "unauthenticated" and body["detail"] and body["request_id"] == r.headers["x-request-id"]


def test_validation_errors_are_readable(client, make_user):
    r = client.post("/rent", headers=make_user(), json={"vram_required": -1})
    assert r.status_code == 422
    assert r.json()["code"] == "validation_failed" and "vram_required" in r.json()["detail"]


def test_path_pipes_reject_bad_ids(client, admin_headers):
    assert client.get("/session-status/0", headers=admin_headers).status_code == 422
    assert client.delete("/admin/users/not-a-user-id", headers=admin_headers).status_code == 422


def test_email_is_normalised(client, admin_headers):
    r = client.post("/admin/users", headers=admin_headers,
                    json={"email": "  Mixed.Case@Example.ORG ", "password": "password-123"})
    assert r.status_code == 201 and r.json()["email"] == "mixed.case@example.org"
    r = client.post("/auth/login", json={"email": "MIXED.case@example.org", "password": "password-123"})
    assert r.status_code == 200


def test_unhandled_errors_do_not_leak_internals(client):
    router = APIRouter()

    @router.get("/__boom")
    def boom():
        raise RuntimeError("database password is hunter2")

    app.include_router(router)
    from fastapi.testclient import TestClient
    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.get("/__boom")
    assert r.status_code == 500
    assert "hunter2" not in r.text and r.json()["code"] == "internal_error"


def test_healthz(client):
    assert client.get("/healthz").json() == {"status": "ok"}
