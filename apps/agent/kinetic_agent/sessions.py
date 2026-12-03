"""
Renter sessions on this machine: capacity checks, launching hardened Jupyter
containers, and tearing them down.
"""
import os
import socket
import threading
import time
from dataclasses import dataclass
from typing import List, Optional

import requests

from . import hardware, log, provider_config, settings, tunnel
from .credentials import BackendClient
from .metrics import limits_of
from .state import CONTAINER_NAME_RE, container_name_for, state

logger = log.get("sessions")

try:
    import docker
    DOCKER_SDK = True
except ImportError:
    docker = None
    DOCKER_SDK = False

PREFERRED_IMAGES = [
    "quay.io/jupyter/pytorch-notebook:cuda12-python-3.11.8",
    "quay.io/jupyter/pytorch-notebook:latest",
    "gpu-jupyter:latest",
]

_client = None
_client_lock = threading.Lock()
# Serialises port + CPU-core allocation and container creation.
_launch_lock = threading.Lock()


def docker_client():
    """Cached Docker client (raises if Docker isn't available)."""
    global _client
    if not DOCKER_SDK:
        raise RuntimeError("The 'docker' Python package is not installed")
    with _client_lock:
        if _client is None:
            _client = docker.from_env()
        return _client


def session_containers(all_states: bool = False) -> list:
    try:
        return [c for c in docker_client().containers.list(all=all_states) if CONTAINER_NAME_RE.match(c.name)]
    except Exception:
        return []


# --- capacity -------------------------------------------------------------------------

@dataclass
class Allocation:
    vram_gb: float = 0.0
    cpus: int = 0
    ram_gb: float = 0.0
    containers: List[str] = None


def allocated() -> Allocation:
    """Resources reserved by renter containers currently running here."""
    total = Allocation(containers=[])
    for c in session_containers():
        if c.status != "running":
            continue
        vram, cpus, ram = limits_of(c)
        total.vram_gb += vram or 0
        total.cpus += int(cpus or 0)
        total.ram_gb += ram or 0
        total.containers.append(c.name)
    return total


def remaining() -> dict:
    cfg = provider_config.current()
    used = allocated()
    return {
        "vram_gb": max(0.0, float(cfg.get("shared_vram_gb", 0)) - used.vram_gb),
        "cpus": max(0, int(cfg.get("shared_cpus", 0)) - used.cpus),
        "ram_gb": max(0.0, float(cfg.get("shared_ram_gb", 0)) - used.ram_gb),
    }


def capacity_error(vram_gb: float, cpus: int, ram_gb: float) -> Optional[str]:
    left = remaining()
    if vram_gb > left["vram_gb"] + 0.05 or cpus > left["cpus"] or ram_gb > left["ram_gb"] + 0.1:
        return (f"Shared capacity exhausted. Available: {left['vram_gb']:.1f} GB VRAM, "
                f"{left['cpus']} CPUs, {left['ram_gb']:.1f} GB RAM")
    return None


# --- launching --------------------------------------------------------------------------

def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _parse_cpuset(spec: str) -> set:
    cores = set()
    for part in (spec or "").split(","):
        part = part.strip()
        if "-" in part:
            a, b = part.split("-", 1)
            cores.update(range(int(a), int(b) + 1))
        elif part:
            cores.add(int(part))
    return cores


def _allocate_cpuset(cpu_cores: int) -> Optional[str]:
    """Cores not pinned by other renter containers (filled from the top, so the
    host keeps core 0). None means fall back to quota-only CPU limiting."""
    total = os.cpu_count() or 1
    if cpu_cores >= total:
        return None
    used = set()
    for c in session_containers():
        used |= _parse_cpuset(c.attrs.get("HostConfig", {}).get("CpusetCpus", ""))
    free = [i for i in range(total - 1, -1, -1) if i not in used]
    if len(free) < cpu_cores:
        return None
    return ",".join(str(i) for i in sorted(free[:cpu_cores]))


def _pick_image(client) -> str:
    for image in PREFERRED_IMAGES + [settings.DOCKER_IMAGE]:
        try:
            client.images.get(image)
            return image
        except Exception:
            continue
    target = settings.DOCKER_IMAGE
    logger.info("Pulling %s (first launch only)...", target)
    client.images.pull(target)
    return target


def prefetch_image() -> None:
    """Pull the session image at startup so the first renter doesn't wait for it."""
    try:
        client = docker_client()
        try:
            client.images.get(settings.DOCKER_IMAGE)
            logger.info("Session image %s is cached", settings.DOCKER_IMAGE)
            return
        except Exception:
            pass
        logger.info("Pre-fetching %s in the background (one-time download)...", settings.DOCKER_IMAGE)
        client.images.pull(settings.DOCKER_IMAGE)
        logger.info("Session image ready")
    except Exception as err:
        logger.warning("Image pre-fetch failed (will pull on first use): %s", err)


def _jupyter_command(image: str, token: str) -> List[str]:
    ancestors = " ".join(state.frame_ancestors)
    csp = f"frame-ancestors 'self' {ancestors}".strip()
    flags = [
        f"--ServerApp.token={token}",
        "--ServerApp.allow_remote_access=True",   # needed behind the tunnel's Host header
        '--ServerApp.tornado_settings={"headers":{"Content-Security-Policy":"%s"}}' % csp,
    ]
    if "gpu-jupyter" in image:
        return ["python3", "-m", "notebook", "--ip=0.0.0.0", "--port=8888", "--no-browser"] + flags
    return ["start-notebook.sh"] + flags


def _wait_until_ready(port: int, timeout_s: int = 60) -> bool:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            if requests.get(f"http://127.0.0.1:{port}/api", timeout=1).status_code in (200, 302, 403):
                return True
        except requests.RequestException:
            pass
        time.sleep(1)
    return False


def launch(backend: BackendClient, job_id: str, token: str, cpu_cores: int, ram_gb: int, vram_gb: float) -> None:
    """Start one renter session (runs in a background thread) and report the result."""
    name = container_name_for(token)
    try:
        client = docker_client()
        image = _pick_image(client)
        for old in client.containers.list(all=True, filters={"name": name}):
            if old.name == name:
                old.remove(force=True)

        mount_dir = os.path.abspath(settings.SITECUSTOMIZE_DIR)
        if not os.path.exists(os.path.join(mount_dir, "sitecustomize.py")):
            logger.warning("[%s] %s/sitecustomize.py missing: PyTorch/TensorFlow VRAM capping is off",
                           job_id, mount_dir)

        device_requests = []
        if hardware.GPU_AVAILABLE:
            device_requests = [docker.types.DeviceRequest(device_ids=[str(settings.GPU_INDEX)],
                                                          capabilities=[["gpu"]])]
        mem_limit = f"{ram_gb}g"

        with _launch_lock:
            port = _free_port()
            cpuset = _allocate_cpuset(cpu_cores)
            logger.info("[%s] Starting %s on 127.0.0.1:%s (%.1f GB VRAM, %s CPUs [%s], %s GB RAM)",
                        job_id, name, port, vram_gb, cpu_cores, cpuset or "quota", ram_gb)
            kwargs = dict(
                image=image, detach=True, name=name, remove=True,
                command=_jupyter_command(image, token),
                # Loopback only: reachable through the tunnel, never from the LAN.
                ports={"8888/tcp": ("127.0.0.1", port)},
                cpu_period=100000, cpu_quota=int(cpu_cores * 100000),
                mem_limit=mem_limit, memswap_limit=mem_limit, pids_limit=4096,
                device_requests=device_requests,
                environment={
                    "JUPYTER_TOKEN": token, "GRANT_SUDO": "no",
                    "GPUSHARE_VRAM_GB": str(vram_gb), "GPUSHARE_CPU_CORES": str(cpu_cores),
                    "GPUSHARE_RAM_GB": str(ram_gb),
                    "OMP_NUM_THREADS": str(cpu_cores), "MKL_NUM_THREADS": str(cpu_cores),
                    "PYTHONPATH": "/etc/gpushare",
                },
                volumes={mount_dir: {"bind": "/etc/gpushare", "mode": "ro"}},
                security_opt=["no-new-privileges:true"], cap_drop=["ALL"],
                labels={"kinetic.job_id": str(job_id)},
            )
            if cpuset:
                kwargs["cpuset_cpus"] = cpuset
            container = client.containers.run(**kwargs)
        logger.info("[%s] Container %s started", job_id, container.short_id)

        if not _wait_until_ready(port):
            logger.warning("[%s] Jupyter did not answer within 60s; opening the tunnel anyway", job_id)

        if state.job_status(job_id) == "stopped":   # stopped while we were starting
            stop(backend, token, job_id)
            return

        url = tunnel.open_tunnel(port, token)
        public_url = f"{url}?token={token}"
        state.set_job(job_id, status="running", public_url=public_url)
        backend.report_job(job_id, "running", jupyter_url=public_url)
        logger.info("[%s] Session ready at %s", job_id, url)
    except Exception as err:
        logger.error("[%s] Launch failed: %s", job_id, err)
        state.set_job(job_id, status="failed", detail=str(err))
        backend.report_job(job_id, "failed", detail=str(err))
        tunnel.close_tunnel(token)


def start_in_background(backend: BackendClient, job: dict) -> None:
    """Validate a job dispatched by the backend and launch it in a thread."""
    job_id, token = str(job.get("job_id")), job.get("token") or ""
    cpu, ram, vram = int(job.get("cpu_cores", 2)), int(job.get("ram_gb", 8)), float(job.get("vram_gb", 2.0))
    if len(token) < 8:
        backend.report_job(job_id, "failed", detail="Invalid session token from backend")
        return
    problem = capacity_error(vram, cpu, ram)
    if problem:
        logger.warning("Rejecting job #%s: %s", job_id, problem)
        backend.report_job(job_id, "failed", detail=problem)
        return
    state.track(token, job_id)
    threading.Thread(target=launch, args=(backend, job_id, token, cpu, ram, vram), daemon=True).start()


# --- stopping ----------------------------------------------------------------------------

def stop(backend: BackendClient, token: str, job_id: str = "", report: bool = False) -> bool:
    """Stop exactly one session's container and tunnel. Refuses empty/short
    tokens, which once matched (and killed) every renter's container."""
    token = (token or "").strip()
    if len(token) < 8:
        logger.warning("Refusing teardown: invalid session token %r", token)
        return False
    name = container_name_for(token)
    job_id = job_id or state.job_for(token) or ""
    logger.info("Stopping session #%s (%s)", job_id, name)

    tunnel.close_tunnel(token)
    stopped = False
    try:
        for c in docker_client().containers.list(all=True, filters={"name": name}):
            if c.name != name:
                continue
            try:
                c.stop(timeout=5)
            except Exception:
                pass
            try:
                c.remove(force=True)
            except Exception:
                pass
            stopped = True
    except Exception as err:
        logger.warning("Docker error while stopping %s: %s", name, err)

    if job_id:
        state.set_job(job_id, status="stopped")
        if report:
            backend.report_job(job_id, "stopped")
    state.forget(token)
    return stopped


def stop_all(backend: BackendClient, reason: Optional[str] = None) -> int:
    """Stop every session (shutdown or safety guard). With a reason, sessions
    are reported as failed so renters see why."""
    count = 0
    for token, job_id in state.all_tracked().items():
        if stop(backend, token, job_id):
            count += 1
        if reason:
            backend.report_job(job_id, "failed", detail=reason)
        else:
            backend.report_job(job_id, "stopped")
    for c in session_containers():   # anything not tracked (e.g. from before a restart)
        try:
            c.stop(timeout=10)
            count += 1
        except Exception:
            pass
    tunnel.close_all()
    return count


def container_logs(tail: int = 80) -> dict:
    containers, logs = [], {}
    for c in session_containers():
        try:
            logs[c.name] = [l for l in c.logs(tail=tail).decode("utf-8", "replace").splitlines() if l.strip()]
        except Exception:
            logs[c.name] = []
        ports = c.attrs.get("NetworkSettings", {}).get("Ports", {}) or {}
        bound = ports.get("8888/tcp") or [{}]
        containers.append({
            "name": c.name, "id": c.short_id,
            "image": c.image.tags[0] if c.image.tags else settings.DOCKER_IMAGE,
            "status": c.status, "port": bound[0].get("HostPort", "8888"),
            "created": c.attrs.get("Created", ""),
        })
    return {"containers": containers, "logs": logs}
