import os
import pathlib
import sys
import tempfile

_DATA = tempfile.mkdtemp(prefix="kinetic-agent-tests-")
os.environ["KINETIC_AGENT_DATA_DIR"] = _DATA
os.environ["BACKEND_URL"] = "http://localhost:8000"
os.environ.pop("KINETIC_MACHINE_KEY", None)
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402

from kinetic_agent import sessions  # noqa: E402
from kinetic_agent.state import state  # noqa: E402


class FakeContainer:
    def __init__(self, name, env=None, cpuset="", status="running"):
        self.name, self.status, self.short_id = name, status, name[-6:]
        self.attrs = {"Config": {"Env": env or []}, "HostConfig": {"CpusetCpus": cpuset}}
        self.stopped = self.removed = False

    def stop(self, timeout=None):
        self.stopped = True

    def remove(self, force=False):
        self.removed = True


class FakeContainers:
    def __init__(self, items):
        self.items = items

    def list(self, all=False, filters=None):
        name = (filters or {}).get("name")
        return [c for c in self.items if name is None or name in c.name]


class FakeDocker:
    def __init__(self, items):
        self.containers = FakeContainers(items)


class FakeBackend:
    def __init__(self):
        self.reports = []

    def report_job(self, job_id, status, jupyter_url=None, detail=None):
        self.reports.append((str(job_id), status, detail))


@pytest.fixture
def docker_with(monkeypatch):
    def _install(containers):
        monkeypatch.setattr(sessions, "docker_client", lambda: FakeDocker(containers))
        return containers
    return _install


@pytest.fixture
def backend():
    return FakeBackend()


@pytest.fixture(autouse=True)
def clean_state():
    state.tunnels.clear(); state.jobs.clear(); state.token_jobs.clear(); state.frame_ancestors.clear()
    yield
