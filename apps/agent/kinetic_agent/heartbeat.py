"""Heartbeat: report capacity to the backend, receive sessions to start/stop."""
import threading
import time

from . import hardware, log, provider_config, sessions, settings
from .credentials import BackendClient, Identity
from .state import state

logger = log.get("heartbeat")
_ORIGIN_OK = __import__("re").compile(r"^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$")


def build_payload(identity: Identity) -> dict:
    cfg = provider_config.current()
    shared_vram_mb = float(cfg.get("shared_vram_gb", 0)) * 1024
    used = sessions.allocated()
    live = hardware.gpu_live()
    free_mb = max(0.0, shared_vram_mb - used.vram_gb * 1024)
    if live["vram_free_mb"] is not None:
        free_mb = min(free_mb, live["vram_free_mb"])
    shared_cpus = int(cfg.get("shared_cpus", 0))
    return {
        "machine_id": identity.machine_id,
        "tailscale_ip": hardware.tailscale_ip(),
        "status": "online",
        "vram_total_mb": shared_vram_mb,          # capacity the provider shares
        "vram_free_mb": round(free_mb, 1),        # informational
        "shared_cpus": shared_cpus,               # capacity
        "cpus": max(0, shared_cpus - used.cpus),  # legacy field: currently free
        "shared_ram_gb": float(cfg.get("shared_ram_gb", 0)),
        "gpu_utilization_percent": float(live.get("gpu_util_pct", 0) or 0),
    }


class Heartbeat:
    def __init__(self, identity: Identity, backend: BackendClient):
        self.identity = identity
        self.backend = backend
        self._last_unenrolled_notice = 0.0

    def run_forever(self) -> None:
        logger.info("Machine %s reporting to %s every %ss",
                    self.identity.machine_id, settings.BACKEND_BASE, settings.HEARTBEAT_SECONDS)
        while True:
            self.beat()
            time.sleep(settings.HEARTBEAT_SECONDS)

    def beat(self) -> None:
        if not self.identity.enrolled:
            if time.time() - self._last_unenrolled_notice > 30:
                self._last_unenrolled_notice = time.time()
                logger.warning("Not enrolled: heartbeats paused. Create a token on the 'Host a Node' page.")
            return
        try:
            resp = self.backend.heartbeat(build_payload(self.identity))
        except Exception as err:
            logger.warning("Heartbeat failed: %s", err)
            return
        if resp.status_code in (401, 403):
            logger.error("Heartbeat rejected (%s): %s. The machine key is invalid or its owner is "
                         "deactivated; re-enroll this machine.", resp.status_code, resp.text[:200])
            return
        if resp.status_code != 200:
            logger.warning("Heartbeat HTTP %s", resp.status_code)
            return
        self.apply(resp.json())

    def apply(self, data: dict) -> None:
        origins = data.get("frame_ancestors")
        if isinstance(origins, list):
            with state.lock:
                state.frame_ancestors[:] = [o for o in origins if isinstance(o, str) and _ORIGIN_OK.match(o)]
        for job in data.get("jobs", []):
            logger.info("Received session #%s", job.get("job_id"))
            sessions.start_in_background(self.backend, job)
        for job in data.get("stop_jobs", []):
            token, job_id = job.get("token") or "", str(job.get("job_id", ""))
            threading.Thread(target=sessions.stop, args=(self.backend, token, job_id), daemon=True).start()
        logger.debug("Heartbeat ok")
