from kinetic_agent import provider_config, sessions
from kinetic_agent.metrics import limits_of
from kinetic_agent.state import state
from conftest import FakeContainer

TOKEN_A = "aaaaaaaa" + "1" * 24
TOKEN_B = "bbbbbbbb" + "2" * 24


def test_stop_refuses_empty_or_short_tokens(docker_with, backend):
    containers = docker_with([FakeContainer("jupyter-aaaaaaaa"), FakeContainer("jupyter-bbbbbbbb")])
    for bad in ("", "   ", "abc"):
        assert sessions.stop(backend, bad) is False
    assert not any(c.removed for c in containers)


def test_stop_removes_only_the_matching_session(docker_with, backend):
    a, b = docker_with([FakeContainer("jupyter-aaaaaaaa"), FakeContainer("jupyter-bbbbbbbb")])
    state.track(TOKEN_A, "7")
    assert sessions.stop(backend, TOKEN_A, report=True) is True
    assert a.removed and not b.removed
    assert backend.reports == [("7", "stopped", None)]
    assert state.job_for(TOKEN_A) is None


def test_limits_are_read_from_container_env():
    c = FakeContainer("jupyter-aaaaaaaa", env=["GPUSHARE_VRAM_GB=2.5", "GPUSHARE_CPU_CORES=4", "GPUSHARE_RAM_GB=8", "X=1"])
    assert limits_of(c) == (2.5, 4.0, 8.0)


def test_cpusets_do_not_overlap(docker_with, monkeypatch):
    monkeypatch.setattr(sessions.os, "cpu_count", lambda: 8)
    docker_with([FakeContainer("jupyter-aaaaaaaa", cpuset="6,7")])
    assert sessions._allocate_cpuset(2) == "4,5"
    assert sessions._parse_cpuset("0-2,5") == {0, 1, 2, 5}


def test_cpuset_falls_back_when_cores_run_out(docker_with, monkeypatch):
    monkeypatch.setattr(sessions.os, "cpu_count", lambda: 4)
    docker_with([FakeContainer("jupyter-aaaaaaaa", cpuset="1-3")])
    assert sessions._allocate_cpuset(2) is None


def test_capacity_guard(docker_with, monkeypatch):
    monkeypatch.setattr(provider_config, "current",
                        lambda: {"shared_vram_gb": 8, "shared_cpus": 4, "shared_ram_gb": 16})
    docker_with([FakeContainer("jupyter-aaaaaaaa",
                               env=["GPUSHARE_VRAM_GB=6", "GPUSHARE_CPU_CORES=2", "GPUSHARE_RAM_GB=8"])])
    assert sessions.capacity_error(2, 2, 8) is None
    assert "exhausted" in sessions.capacity_error(3, 1, 1)


def test_dispatched_job_with_bad_token_is_rejected(backend):
    sessions.start_in_background(backend, {"job_id": 3, "token": "short"})
    assert backend.reports == [("3", "failed", "Invalid session token from backend")]
