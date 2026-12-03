"""Provider availability schedules: window maths, renting, stopping at the end, permissions."""
import datetime

import pytest

from kinetic_api.core.database import SessionLocal
from kinetic_api.maintenance import scheduler_policy
from kinetic_api.services.availability import availability, schedule_from_dict
from kinetic_api.services.capacity import CapacityService
from kinetic_api.services.job_lifecycle import JobLifecycle
from kinetic_api.services.scheduler import SchedulerService
from kinetic_api.uow import UnitOfWork
from kinetic_api.utils.time import utcnow
from conftest import HEARTBEAT

ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]


def sched(windows, tz="UTC", on_end="stop"):
    return schedule_from_dict({"timezone": tz, "windows": windows, "on_end": on_end})


def at(text):
    return datetime.datetime.fromisoformat(text)


# --- window maths (2026-12-07 is a Monday) ----------------------------------------------

def test_no_schedule_is_always_available():
    a = availability(None, at("2026-12-07 03:00"))
    assert a.available and a.until is None


def test_overnight_window_runs_past_midnight():
    nights = sched([{"days": [0], "start": "22:00", "end": "06:00"}])   # Monday night
    assert not availability(nights, at("2026-12-07 21:59")).available
    inside = availability(nights, at("2026-12-07 23:30"))
    assert inside.available and inside.until == at("2026-12-08 06:00")
    assert availability(nights, at("2026-12-08 05:59")).available            # Tuesday early morning
    closed = availability(nights, at("2026-12-08 06:00"))
    assert not closed.available and closed.next_start == at("2026-12-14 22:00")


def test_time_zone_is_respected():
    # 09:00–17:00 in Kolkata (UTC+5:30) is 03:30–11:30 UTC
    office = sched([{"days": ALL_DAYS, "start": "09:00", "end": "17:00"}], tz="Asia/Kolkata")
    assert availability(office, at("2026-12-07 03:30")).available
    assert not availability(office, at("2026-12-07 03:29")).available
    assert availability(office, at("2026-12-07 04:00")).until == at("2026-12-07 11:30")


def test_daylight_saving_change_keeps_local_hours():
    # Europe/Berlin: 08:00 local is 07:00 UTC in winter and 06:00 UTC in summer
    mornings = sched([{"days": ALL_DAYS, "start": "08:00", "end": "09:00"}], tz="Europe/Berlin")
    assert availability(mornings, at("2026-01-12 07:30")).available
    assert availability(mornings, at("2026-07-13 06:30")).available
    assert not availability(mornings, at("2026-07-13 07:30")).available


def test_back_to_back_windows_merge_and_whole_week_never_ends():
    split = sched([{"days": ALL_DAYS, "start": "00:00", "end": "12:00"},
                   {"days": ALL_DAYS, "start": "12:00", "end": "24:00"}])
    a = availability(split, at("2026-12-07 11:59"))
    assert a.available and a.until is None
    weekend = sched([{"days": [5, 6], "start": "00:00", "end": "24:00"}])
    assert availability(weekend, at("2026-12-12 10:00")).until == at("2026-12-14 00:00")


# --- API -------------------------------------------------------------------------------

def window_around_now(open_now: bool):
    """A daily one-hour window that contains now, or one that starts in two hours."""
    now = utcnow()
    start = now - datetime.timedelta(minutes=30) if open_now else now + datetime.timedelta(hours=2)
    end = start + datetime.timedelta(hours=1)
    return {"timezone": "UTC", "on_end": "stop",
            "windows": [{"days": ALL_DAYS, "start": start.strftime("%H:%M"), "end": end.strftime("%H:%M")}]}


@pytest.fixture
def provider(client, make_user, enroll_machine):
    headers = make_user()
    machine_id, machine_headers = enroll_machine(headers)
    assert client.post("/heartbeat", headers=machine_headers, json=HEARTBEAT).status_code == 200
    return headers, machine_id, machine_headers


def put_schedule(client, headers, machine_id, schedule):
    return client.put(f"/provider/machines/{machine_id}/schedule", headers=headers, json={"schedule": schedule})


def run_scheduler():
    db = SessionLocal()
    try:
        uow = UnitOfWork(db)
        return SchedulerService(uow, JobLifecycle(), CapacityService(uow), scheduler_policy()).run_once()
    finally:
        db.close()


def test_owner_sets_and_clears_a_schedule(client, provider):
    headers, machine_id, _ = provider
    r = put_schedule(client, headers, machine_id, window_around_now(open_now=False))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["schedule"]["on_end"] == "stop" and body["available_now"] is False
    assert body["next_available_at"].endswith("Z")
    mine = client.get("/provider/machines", headers=headers).json()
    assert next(m for m in mine if m["id"] == machine_id)["available_now"] is False

    r = put_schedule(client, headers, machine_id, None)
    assert r.status_code == 200 and r.json()["schedule"] is None and r.json()["available_now"] is True


def test_others_cannot_change_a_machine_schedule_but_admins_can(client, provider, make_user, admin_headers):
    _, machine_id, _ = provider
    assert put_schedule(client, make_user(), machine_id, None).status_code == 404
    assert put_schedule(client, admin_headers, machine_id, None).status_code == 200


@pytest.mark.parametrize("bad", [
    {"timezone": "Mars/Olympus", "windows": [{"days": [0], "start": "01:00", "end": "02:00"}]},
    {"timezone": "UTC", "windows": []},
    {"timezone": "UTC", "windows": [{"days": [7], "start": "01:00", "end": "02:00"}]},
    {"timezone": "UTC", "windows": [{"days": [0], "start": "25:00", "end": "02:00"}]},
    {"timezone": "UTC", "windows": [{"days": [0], "start": "03:00", "end": "03:00"}]},
    {"timezone": "UTC", "windows": [{"days": [0], "start": "01:00", "end": "02:00"}], "on_end": "explode"},
])
def test_invalid_schedules_are_rejected(client, provider, bad):
    headers, machine_id, _ = provider
    assert put_schedule(client, headers, machine_id, bad).status_code == 422


def test_closed_machines_are_hidden_and_not_rented(client, provider, make_user):
    headers, machine_id, _ = provider
    renter = make_user()
    assert put_schedule(client, headers, machine_id, window_around_now(open_now=False)).status_code == 200
    assert machine_id not in [m["id"] for m in client.get("/machines", headers=renter).json()]
    r = client.post("/rent", headers=renter, json={"vram_required": 2, "cpu_cores": 2, "ram_gb": 4})
    assert r.status_code == 404 and r.json()["code"] == "no_capacity"
    assert "sharing hours" in r.json()["detail"]

    assert put_schedule(client, headers, machine_id, window_around_now(open_now=True)).status_code == 200
    listed = next(m for m in client.get("/machines", headers=renter).json() if m["id"] == machine_id)
    assert listed["available_until"].endswith("Z")
    assert client.post("/rent", headers=renter, json={"vram_required": 2, "cpu_cores": 2, "ram_gb": 4}).status_code == 200


def test_sessions_stop_when_the_window_ends_unless_they_may_finish(client, provider, make_user):
    headers, machine_id, machine_headers = provider
    renter = make_user()
    job_id = client.post("/rent", headers=renter, json={"vram_required": 2, "cpu_cores": 2, "ram_gb": 4}).json()["job_id"]

    finish = {**window_around_now(open_now=False), "on_end": "finish"}
    assert put_schedule(client, headers, machine_id, finish).status_code == 200
    assert run_scheduler()["schedule_stopped"] == 0
    assert client.get(f"/session-status/{job_id}", headers=renter).json()["status"] == "pending"

    assert put_schedule(client, headers, machine_id, window_around_now(open_now=False)).status_code == 200
    assert run_scheduler()["schedule_stopped"] == 1
    assert client.get(f"/session-status/{job_id}", headers=renter).json()["status"] == "stopped"

