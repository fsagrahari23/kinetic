"""Providers: desktop sign-up, public/private sharing and the people they add."""
import os

import pytest

from kinetic_api.models import User
from kinetic_api.services.access import can_use
from conftest import HEARTBEAT

PASSWORD = "user-password-123"


def email():
    return f"p{os.urandom(4).hex()}@test.local"


def auth(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def register(client):
    """Self-service sign-up. Returns (headers, user json)."""
    def _register(account_type="renter", sharing=None):
        body = {"email": email(), "password": PASSWORD, "account_type": account_type}
        if sharing:
            body["sharing"] = sharing
        r = client.post("/auth/register", json=body)
        assert r.status_code == 201, r.text
        return auth(r.json()["access_token"]), r.json()["user"]
    return _register


@pytest.fixture
def add_person(client):
    """A provider adds someone; returns that person's headers."""
    def _add(provider_headers, **quota):
        address = email()
        body = {"email": address, "password": PASSWORD, "max_vram_gb": 8, "max_cpu_cores": 4, "max_ram_gb": 8}
        body.update(quota)
        r = client.post("/provider/users", headers=provider_headers, json=body)
        assert r.status_code == 201, r.text
        r = client.post("/auth/login", json={"email": address, "password": PASSWORD})
        assert r.status_code == 200, r.text
        return auth(r.json()["access_token"])
    return _add


@pytest.fixture
def online_machine(client, enroll_machine):
    """Enroll and heartbeat a machine for `provider_headers`; returns its id."""
    def _online(provider_headers):
        machine_id, machine_headers = enroll_machine(provider_headers)
        r = client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT)
        assert r.status_code == 200, r.text
        return machine_id
    return _online


def visible(client, headers):
    r = client.get("/machines", headers=headers)
    assert r.status_code == 200, r.text
    return {m["id"] for m in r.json()}


def rent(client, headers, vram=1):
    return client.post("/rent", headers=headers, json={"vram_required": vram, "cpu_cores": 1, "ram_gb": 1})


# --- the rule -------------------------------------------------------------------------

def test_access_rule():
    owner = User(id="o", is_admin=False, sharing="private")
    assert can_use(User(id="o", is_admin=False), owner)                      # the owner
    assert can_use(User(id="a", is_admin=True), owner)                       # admins
    assert can_use(User(id="x", is_admin=False, created_by="o"), owner)      # people they added
    assert not can_use(User(id="y", is_admin=False, created_by="z"), owner)  # anyone else
    assert can_use(User(id="y", is_admin=False), User(id="o", is_admin=False, sharing="public"))
    assert can_use(User(id="y", is_admin=False), None)                       # legacy, unowned


# --- registration ---------------------------------------------------------------------

def test_provider_signup_needs_a_sharing_choice(client):
    r = client.post("/auth/register", json={"email": email(), "password": PASSWORD, "account_type": "provider"})
    assert r.status_code == 422 and r.json()["code"] == "sharing_required"


def test_provider_signup_records_choice(client, register):
    headers, user = register("provider", "private")
    assert user["is_provider"] and user["sharing"] == "private"
    me = client.get("/auth/me", headers=headers).json()
    assert me["is_provider"] and me["sharing"] == "private" and me["added_by_email"] is None


def test_website_signup_is_not_a_provider(client, register):
    headers, user = register()
    assert not user["is_provider"] and user["sharing"] is None
    assert client.get("/provider/users", headers=headers).status_code == 403


def test_provider_signup_can_be_turned_off(client, monkeypatch):
    from kinetic_api.core import config
    monkeypatch.setattr(config, "ALLOW_PROVIDER_SIGNUP", False)
    r = client.post("/auth/register", json={"email": email(), "password": PASSWORD,
                                            "account_type": "provider", "sharing": "public"})
    assert r.status_code == 403
    assert client.get("/auth/config").json()["provider_signup_enabled"] is False


def test_first_machine_needs_a_sharing_choice(client, register):
    headers, _ = register()
    r = client.post("/provider/enrollment-tokens", headers=headers)
    assert r.status_code == 422 and r.json()["code"] == "sharing_required"
    r = client.post("/provider/enrollment-tokens", headers=headers, json={"sharing": "private"})
    assert r.status_code == 201
    sharing = client.get("/provider/sharing", headers=headers).json()
    assert sharing == {"sharing": "private", "is_provider": True, "people": 0}
    # Later tokens don't need it, and don't change the choice.
    assert client.post("/provider/enrollment-tokens", headers=headers, json={"sharing": "public"}).status_code == 201
    assert client.get("/provider/sharing", headers=headers).json()["sharing"] == "private"


# --- managing people ------------------------------------------------------------------

def test_provider_manages_only_their_own_people(client, register, add_person, admin_headers):
    alice, _ = register("provider", "private")
    bob, _ = register("provider", "public")
    add_person(alice)

    mine = client.get("/provider/users", headers=alice).json()
    assert len(mine) == 1 and mine[0]["added_by_email"]
    assert client.get("/provider/users", headers=bob).json() == []
    assert client.get("/provider/sharing", headers=alice).json()["people"] == 1

    person_id = mine[0]["id"]
    r = client.patch(f"/provider/users/{person_id}", headers=alice, json={"max_vram_gb": 2})
    assert r.status_code == 200
    assert client.get("/provider/users", headers=alice).json()[0]["max_vram_gb"] == 2

    # Another provider gets "not found" for someone else's person.
    assert client.patch(f"/provider/users/{person_id}", headers=bob, json={"max_vram_gb": 99}).status_code == 404
    assert client.delete(f"/provider/users/{person_id}", headers=bob).status_code == 404

    # Admins see who added whom.
    row = next(u for u in client.get("/admin/users", headers=admin_headers).json() if u["id"] == person_id)
    assert row["added_by_email"] is not None

    assert client.delete(f"/provider/users/{person_id}", headers=alice).status_code == 200
    assert client.get("/provider/users", headers=alice).json() == []


def test_providers_cannot_create_admins(client, register):
    alice, _ = register("provider", "public")
    r = client.post("/provider/users", headers=alice,
                    json={"email": email(), "password": PASSWORD, "is_admin": True})
    assert r.status_code == 403


def test_added_person_knows_who_added_them(client, register, add_person):
    alice, user = register("provider", "private")
    person = add_person(alice)
    assert client.get("/auth/me", headers=person).json()["added_by_email"] == user["email"]


def test_provider_usage_lists_their_people(client, register, add_person):
    alice, _ = register("provider", "public")
    add_person(alice)
    r = client.get("/provider/usage", headers=alice)
    assert r.status_code == 200 and len(r.json()["users"]) == 1


# --- who sees which machines ----------------------------------------------------------

def test_private_machines_are_only_for_the_providers_people(client, register, add_person, online_machine):
    alice, _ = register("provider", "private")
    machine = online_machine(alice)
    person = add_person(alice)
    stranger, _ = register()

    assert machine in visible(client, alice)
    assert machine in visible(client, person)
    assert machine not in visible(client, stranger)

    r = rent(client, stranger)
    assert r.status_code == 404 and "Private" in r.json()["detail"]
    assert rent(client, person).status_code == 200


def test_switching_to_public_opens_the_machine(client, register, online_machine):
    alice, _ = register("provider", "private")
    machine = online_machine(alice)
    stranger, _ = register()
    assert machine not in visible(client, stranger)

    r = client.put("/provider/sharing", headers=alice, json={"sharing": "public"})
    assert r.status_code == 200 and r.json()["sharing"] == "public"
    assert machine in visible(client, stranger)
    assert rent(client, stranger).status_code == 200


def test_added_people_also_use_other_public_machines(client, register, add_person, online_machine):
    alice, _ = register("provider", "private")
    bob, _ = register("provider", "public")
    public_machine = online_machine(bob)
    person = add_person(alice)
    assert public_machine in visible(client, person)
    assert rent(client, person).status_code == 200


def test_added_people_stay_within_their_quota(client, register, add_person, online_machine):
    alice, _ = register("provider", "private")
    online_machine(alice)
    person = add_person(alice, max_vram_gb=1)
    r = rent(client, person, vram=4)
    assert r.status_code == 400 and r.json()["code"] == "quota_exceeded"


def test_sharing_rejects_unknown_values(client, register):
    alice, _ = register("provider", "public")
    assert client.put("/provider/sharing", headers=alice, json={"sharing": "friends"}).status_code == 422
