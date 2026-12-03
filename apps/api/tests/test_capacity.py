"""Capacity accounting and placement."""
from kinetic_api.models import Machine
from kinetic_api.services.capacity import BestFitPlacement, MachineCapacity, ResourceRequest
from conftest import HEARTBEAT


def cap(vram_total, vram_alloc=0, cpus=8, cpus_alloc=0, ram=16, ram_alloc=0):
    return MachineCapacity(vram_total, vram_alloc, cpus, cpus_alloc, ram, ram_alloc)


# --- unit: placement strategy ---------------------------------------------------------

def test_best_fit_prefers_tightest_machine():
    small, big = Machine(id="small"), Machine(id="big")
    request = ResourceRequest(vram_mb=2048, cpu_cores=1, ram_gb=1)
    chosen = BestFitPlacement().choose([(big, cap(24576)), (small, cap(4096))], request)
    assert chosen is small


def test_best_fit_checks_cpu_and_ram_not_just_vram():
    m = Machine(id="m")
    assert BestFitPlacement().choose([(m, cap(8192, cpus=2, cpus_alloc=2))],
                                     ResourceRequest(2048, 1, 1)) is None
    assert BestFitPlacement().choose([(m, cap(8192, ram=8, ram_alloc=6))],
                                     ResourceRequest(2048, 1, 4)) is None


# --- integration: accounting through the API ------------------------------------------

def _machine(client, make_user, enroll_machine, **heartbeat):
    _, headers = enroll_machine(make_user())
    r = client.post("/heartbeat", headers=headers, json={**HEARTBEAT, **heartbeat})
    assert r.status_code == 200
    return headers


def test_free_vram_is_not_subtracted_twice(client, make_user, enroll_machine):
    """Regression: the agent's vram_free_mb already excludes running sessions, and
    the old backend subtracted them again, so an 8 GB machine with one 4 GB session
    looked full. Free capacity must be shared capacity minus allocations only."""
    headers = _machine(client, make_user, enroll_machine, vram_total_mb=8192, vram_free_mb=8192)
    first = make_user()
    assert client.post("/rent", headers=first, json={"vram_required": 4}).status_code == 200
    # Agent now reports less physical free memory because the session is using it.
    client.post("/heartbeat", headers=headers, json={**HEARTBEAT, "vram_total_mb": 8192, "vram_free_mb": 4096})
    second = make_user()
    assert client.post("/rent", headers=second, json={"vram_required": 4}).status_code == 200


def test_machine_is_never_overbooked(client, make_user, enroll_machine):
    _machine(client, make_user, enroll_machine, vram_total_mb=8192)
    assert client.post("/rent", headers=make_user(), json={"vram_required": 4}).status_code == 200
    assert client.post("/rent", headers=make_user(), json={"vram_required": 4}).status_code == 200
    r = client.post("/rent", headers=make_user(), json={"vram_required": 1})
    assert r.status_code == 404 and r.json()["code"] == "no_capacity"


def test_cpu_capacity_is_enforced(client, make_user, enroll_machine):
    _machine(client, make_user, enroll_machine, vram_total_mb=24576, shared_cpus=4)
    assert client.post("/rent", headers=make_user(), json={"vram_required": 1, "cpu_cores": 3}).status_code == 200
    r = client.post("/rent", headers=make_user(), json={"vram_required": 1, "cpu_cores": 2})
    assert r.status_code == 404


def test_stopping_a_session_frees_capacity(client, make_user, enroll_machine):
    headers = _machine(client, make_user, enroll_machine, vram_total_mb=4096)
    renter = make_user()
    job_id = client.post("/rent", headers=renter, json={"vram_required": 4}).json()["job_id"]
    assert client.post("/rent", headers=make_user(), json={"vram_required": 4}).status_code == 404
    client.post("/stop-session", headers=renter, json={"job_id": job_id})
    assert client.post("/rent", headers=make_user(), json={"vram_required": 4}).status_code == 200
    machines = client.get("/machines", headers=renter).json()
    assert machines[0]["vram_free_mb"] == 0
