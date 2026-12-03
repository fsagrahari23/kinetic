"""Self-service sign-up, public config and rate limiting."""
import pytest

from kinetic_api.api import guards
from kinetic_api.core import config
from kinetic_api.core.rate_limit import SlidingWindowLimiter, parse_rule


@pytest.fixture
def strict_limiter():
    """Swap a named limiter for a strict one with a controllable clock."""
    originals = {}
    clock = {"now": 0.0}

    def install(name, limit, window):
        originals[name] = guards.LIMITERS[name]
        guards.LIMITERS[name] = SlidingWindowLimiter(limit, window, clock=lambda: clock["now"])
        return clock

    yield install
    guards.LIMITERS.update(originals)


def test_signup_creates_account_with_default_quota(client):
    r = client.post("/auth/register", json={"email": "New.Renter@Example.org", "password": "long-enough-pw"})
    assert r.status_code == 201, r.text
    user = r.json()["user"]
    assert user["email"] == "new.renter@example.org" and user["is_admin"] is False
    assert user["max_vram_gb"] == config.DEFAULT_QUOTA_VRAM_GB
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"})
    assert me.status_code == 200


def test_signup_rejects_duplicates_and_weak_passwords(client):
    body = {"email": "dup@example.org", "password": "long-enough-pw"}
    assert client.post("/auth/register", json=body).status_code == 201
    r = client.post("/auth/register", json={**body, "email": "DUP@example.org"})
    assert r.status_code == 409
    r = client.post("/auth/register", json={"email": "weak@example.org", "password": "short"})
    assert r.status_code == 422


def test_signup_cannot_make_admins(client):
    r = client.post("/auth/register", json={"email": "sneaky@example.org", "password": "long-enough-pw",
                                            "is_admin": True, "max_vram_gb": 999})
    assert r.status_code == 201
    assert r.json()["user"]["is_admin"] is False
    assert r.json()["user"]["max_vram_gb"] == config.DEFAULT_QUOTA_VRAM_GB


def test_signup_can_be_disabled(client, monkeypatch):
    monkeypatch.setattr(config, "ALLOW_SIGNUP", False)
    assert client.get("/auth/config").json()["signup_enabled"] is False
    r = client.post("/auth/register", json={"email": "closed@example.org", "password": "long-enough-pw"})
    assert r.status_code == 403


def test_login_is_rate_limited(client, strict_limiter):
    clock = strict_limiter("login", 3, 60)
    bad = {"email": "nobody@example.org", "password": "wrong-password"}
    for _ in range(3):
        assert client.post("/auth/login", json=bad).status_code == 401
    r = client.post("/auth/login", json=bad)
    assert r.status_code == 429 and r.json()["code"] == "rate_limited"
    assert int(r.headers["retry-after"]) >= 1
    clock["now"] += 61
    assert client.post("/auth/login", json=bad).status_code == 401


def test_parse_rule():
    assert parse_rule("10/300") == (10, 300)
    assert parse_rule("5") == (5, 60)


def test_change_password(client):
    r = client.post("/auth/register", json={"email": "pw@example.org", "password": "first-password"})
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}

    wrong = client.post("/auth/change-password", headers=headers,
                        json={"current_password": "not-it-at-all", "new_password": "second-password"})
    assert wrong.status_code == 401 and wrong.json()["code"] == "wrong_password"
    same = client.post("/auth/change-password", headers=headers,
                       json={"current_password": "first-password", "new_password": "first-password"})
    assert same.status_code == 422
    ok = client.post("/auth/change-password", headers=headers,
                     json={"current_password": "first-password", "new_password": "second-password"})
    assert ok.status_code == 200, ok.text

    assert client.post("/auth/login", json={"email": "pw@example.org", "password": "first-password"}).status_code == 401
    assert client.post("/auth/login", json={"email": "pw@example.org", "password": "second-password"}).status_code == 200


def test_change_password_requires_sign_in(client):
    r = client.post("/auth/change-password", json={"current_password": "x" * 10, "new_password": "y" * 10})
    assert r.status_code == 401
