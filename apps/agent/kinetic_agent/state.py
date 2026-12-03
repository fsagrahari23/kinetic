"""
Runtime state shared by the agent's threads (heartbeat, watchdog, launches,
local API). All access goes through this object and its lock.
"""
import re
import threading
import time
from typing import Dict, List, Optional

CONTAINER_NAME_RE = re.compile(r"^jupyter-[0-9a-f]{8}$")


def container_name_for(token: str) -> str:
    return f"jupyter-{token[:8]}"


class AgentState:
    def __init__(self):
        self.lock = threading.RLock()
        self.tunnels: Dict[str, object] = {}       # session token -> cloudflared Popen
        self.jobs: Dict[str, dict] = {}            # backend job id -> {"status": ..., ...}
        self.token_jobs: Dict[str, str] = {}       # session token -> backend job id
        self.frame_ancestors: List[str] = []       # origins allowed to iframe sessions
        self.alerts: List[dict] = []               # recent safety-guard alerts

    # sessions -------------------------------------------------------------------

    def track(self, token: str, job_id: str) -> None:
        with self.lock:
            self.token_jobs[token] = str(job_id)
            self.jobs[str(job_id)] = {"status": "provisioning"}

    def job_for(self, token: str) -> Optional[str]:
        with self.lock:
            return self.token_jobs.get(token)

    def token_by_prefix(self, prefix: str) -> Optional[str]:
        with self.lock:
            return next((t for t in self.token_jobs if t.startswith(prefix)), None)

    def set_job(self, job_id, **fields) -> None:
        with self.lock:
            self.jobs[str(job_id)] = dict(fields)

    def job_status(self, job_id) -> Optional[str]:
        with self.lock:
            return self.jobs.get(str(job_id), {}).get("status")

    def forget(self, token: str) -> Optional[str]:
        with self.lock:
            return self.token_jobs.pop(token, None)

    def all_tracked(self) -> Dict[str, str]:
        with self.lock:
            return dict(self.token_jobs)

    # tunnels --------------------------------------------------------------------

    def set_tunnel(self, token: str, proc) -> None:
        with self.lock:
            self.tunnels[token] = proc

    def pop_tunnel(self, token: str):
        with self.lock:
            return self.tunnels.pop(token, None)

    def pop_all_tunnels(self) -> list:
        with self.lock:
            procs = list(self.tunnels.values())
            self.tunnels.clear()
            return procs

    # alerts ---------------------------------------------------------------------

    def alert(self, reason: str, message: str) -> None:
        with self.lock:
            self.alerts.append({"time": time.time(), "reason": reason, "message": message})
            del self.alerts[:-50]

    def recent_alerts(self, n: int = 5) -> List[dict]:
        with self.lock:
            return list(self.alerts[-n:])


state = AgentState()
