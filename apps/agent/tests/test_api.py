import pytest

from kinetic_agent import api, heartbeat, sessions
from kinetic_agent.credentials import Identity
from kinetic_agent.state import state

SECRET = "s" * 40


@pytest.fixture
def client(backend, docker_with):
    docker_with([])
    app = api.create_app(Identity(), backend, SECRET)
    return app.test_client()


def test_health_is_public_but_has_no_cors(client):
    r = client.get("/health", headers={"Origin": "https://evil.example"})
    assert r.status_code == 200
    assert "Access-Control-Allow-Origin" not in r.headers


@pytest.mark.parametrize("method,path", [("get", "/container-logs"), ("post", "/shutdown"),
                                         ("post", "/stop-container"), ("post", "/enroll")])
def test_everything_else_needs_the_secret(client, method, path):
    assert getattr(client, method)(path).status_code == 401
    assert getattr(client, method)(path, headers={"X-Agent-Secret": "wrong"}).status_code == 401


def test_dns_rebinding_is_blocked(client):
    r = client.get("/health", headers={"Host": "evil.example:9000"})
    assert r.status_code == 403


def test_stop_container_validates_name(client):
    r = client.post("/stop-container", json={"container_name": "jupyter-"}, headers={"X-Agent-Secret": SECRET})
    assert r.status_code == 400


def test_heartbeat_response_sanitises_origins(backend, monkeypatch):
    started = []
    monkeypatch.setattr(sessions, "start_in_background", lambda b, job: started.append(job["job_id"]))
    hb = heartbeat.Heartbeat(Identity(), backend)
    hb.apply({"frame_ancestors": ["https://ok.example", "javascript:alert(1)", "https://x.org; script-src *"],
              "jobs": [{"job_id": 5, "token": "c" * 32}], "stop_jobs": []})
    assert state.frame_ancestors == ["https://ok.example"]
    assert started == [5]


def test_health_stays_fast_while_sessions_run(backend, docker_with):
    """Regression: Docker stats take ~1-2 s per container; /health must not wait for them,
    or the desktop app thinks the agent stopped whenever a session is running."""
    import time

    from conftest import FakeContainer
    from kinetic_agent import metrics

    class SlowStats(FakeContainer):
        def stats(self, stream=False):
            time.sleep(1.5)
            return {"memory_stats": {"usage": 2 * 1024 ** 3}, "cpu_stats": {}, "precpu_stats": {}}

    docker_with([SlowStats("jupyter-0123abcd"), SlowStats("jupyter-89abcdef")])
    sampler = metrics.MetricsSampler(sessions.session_containers)
    client = api.create_app(Identity(), backend, SECRET, sampler=sampler).test_client()

    started = time.monotonic()
    r = client.get("/health")
    assert r.status_code == 200 and time.monotonic() - started < 1.0
    assert r.get_json()["active_containers"] == ["jupyter-0123abcd", "jupyter-89abcdef"]

    sampler.sample_once()                      # what the background thread does
    usage = client.get("/health").get_json()["active_containers_telemetry"]
    assert usage["jupyter-0123abcd"]["ram_gb"] == 2.0
