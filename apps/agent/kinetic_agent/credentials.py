"""
Machine identity and credentials, plus the authenticated backend client.

Enrollment: the provider creates a one-time token in the web UI and passes it
as KINETIC_ENROLL_TOKEN (or `--enroll <token>`, or via the desktop app). The
agent exchanges it for a machine key, stored in machine_key.txt (mode 0600)
and sent on every backend call as `Authorization: Bearer <key>`.
"""
import os
import secrets
import sys
import threading
import uuid
from typing import Optional

import requests

from . import log, settings

logger = log.get("credentials")


def write_private(path: str, value: str) -> None:
    """Write a secret file readable only by the current user."""
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as fh:
        fh.write(value)
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


def _read(path: str) -> str:
    try:
        with open(path, "r") as fh:
            return fh.read().strip()
    except OSError:
        return ""


def load_or_create_agent_secret() -> str:
    """Shared secret for the local control API (read by the desktop app)."""
    from_env = os.environ.get("AGENT_LOCAL_SECRET", "").strip()
    if len(from_env) >= 32:
        write_private(settings.AGENT_SECRET_FILE, from_env)
        return from_env
    stored = _read(settings.AGENT_SECRET_FILE)
    if len(stored) >= 32:
        return stored
    generated = secrets.token_urlsafe(32)
    write_private(settings.AGENT_SECRET_FILE, generated)
    return generated


def enrollment_token_from_args() -> str:
    if "--enroll" in sys.argv:
        idx = sys.argv.index("--enroll")
        if idx + 1 < len(sys.argv):
            return sys.argv[idx + 1].strip()
    return os.environ.get("KINETIC_ENROLL_TOKEN", "").strip()


class Identity:
    """This machine's id and key. Thread-safe; updated by enrollment."""

    def __init__(self):
        self._lock = threading.Lock()
        self.machine_id = _read(settings.MACHINE_ID_FILE)
        if not self.machine_id:
            self.machine_id = f"node-{uuid.uuid4().hex[:6]}"
            with open(settings.MACHINE_ID_FILE, "w") as fh:
                fh.write(self.machine_id)
        self.machine_key = os.environ.get("KINETIC_MACHINE_KEY", "").strip() or _read(settings.MACHINE_KEY_FILE)

    @property
    def enrolled(self) -> bool:
        return bool(self.machine_key)

    def save(self, machine_id: str, machine_key: str) -> None:
        with self._lock:
            self.machine_id, self.machine_key = machine_id, machine_key
            write_private(settings.MACHINE_KEY_FILE, machine_key)
            with open(settings.MACHINE_ID_FILE, "w") as fh:
                fh.write(machine_id)


class BackendClient:
    """All HTTP calls from the agent to the Kinetic backend."""

    def __init__(self, identity: Identity, base_url: str = settings.BACKEND_BASE):
        self.identity = identity
        self.base_url = base_url
        self.http = requests.Session()

    def _headers(self) -> dict:
        key = self.identity.machine_key
        return {"Authorization": f"Bearer {key}"} if key else {}

    def enroll(self, enrollment_token: str) -> str:
        """Exchange a one-time enrollment token for a machine key. Raises on failure."""
        resp = self.http.post(f"{self.base_url}/agent/register",
                              json={"enrollment_token": enrollment_token, "machine_id": self.identity.machine_id},
                              timeout=10)
        if resp.status_code != 200:
            try:
                detail = resp.json().get("detail", resp.text)
            except ValueError:
                detail = resp.text
            raise RuntimeError(f"Enrollment failed ({resp.status_code}): {detail}")
        data = resp.json()
        self.identity.save(data["machine_id"], data["machine_key"])
        logger.info("Machine enrolled as %s; key saved to %s", data["machine_id"], settings.MACHINE_KEY_FILE)
        return data["machine_id"]

    def heartbeat(self, payload: dict) -> requests.Response:
        return self.http.post(f"{self.base_url}/heartbeat", json=payload, headers=self._headers(), timeout=5)

    def report_job(self, job_id, status: str, jupyter_url: Optional[str] = None, detail: Optional[str] = None) -> None:
        """Tell the backend about a session state change (running | failed | stopped)."""
        if not job_id:
            return
        body = {"job_id": int(job_id), "status": status}
        if jupyter_url:
            body["jupyter_url"] = jupyter_url
        if detail:
            body["detail"] = detail[:4000]
        try:
            resp = self.http.post(f"{self.base_url}/complete-job", json=body, headers=self._headers(), timeout=5)
            if resp.status_code >= 400:
                logger.warning("Backend rejected '%s' for job #%s: HTTP %s %s",
                               status, job_id, resp.status_code, resp.text[:200])
        except requests.RequestException as err:
            logger.warning("Could not report '%s' for job #%s: %s", status, job_id, err)
