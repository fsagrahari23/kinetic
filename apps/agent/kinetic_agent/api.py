"""
Local control API for the desktop app on this machine.

- Bound to 127.0.0.1 (AGENT_BIND_HOST) so the LAN/tailnet can't reach it.
- No CORS headers, so web pages can't read its responses.
- Host header must be loopback (blocks DNS rebinding).
- Every route except /health requires the X-Agent-Secret header.
"""
import hmac
import os
import threading
import time

from flask import Flask, jsonify, request

from . import hardware, metrics, provider_config, sessions, settings
from .credentials import BackendClient, Identity
from .state import CONTAINER_NAME_RE, state

_LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "[::1]"}
_PUBLIC_ROUTES = {"/health"}


def create_app(identity: Identity, backend: BackendClient, secret: str, sampler=None) -> Flask:
    app = Flask("kinetic_agent")
    # Container stats are slow to read; /health serves the background sampler's latest numbers.
    if sampler is None:
        sampler = metrics.MetricsSampler(sessions.session_containers)
        threading.Thread(target=sampler.run_forever, daemon=True, name="metrics").start()
    app.config["METRICS_SAMPLER"] = sampler

    @app.before_request
    def guard():
        host = (request.host or "").rsplit(":", 1)[0].lower()
        if settings.AGENT_BIND_HOST in ("127.0.0.1", "localhost") and host not in _LOOPBACK_HOSTS:
            return jsonify({"error": "forbidden host"}), 403
        if request.path in _PUBLIC_ROUTES:
            return None
        supplied = request.headers.get("X-Agent-Secret", "")
        if not hmac.compare_digest(supplied.encode(), secret.encode()):
            return jsonify({"error": "missing or invalid X-Agent-Secret"}), 401
        return None

    @app.get("/health")
    def health():
        hw = hardware.system_hardware()
        live = hardware.gpu_live()
        load = hardware.host_load()
        containers = sessions.session_containers()
        usage = sampler.snapshot([c.name for c in containers])
        cfg = provider_config.current()
        return jsonify({
            "status": "ok",
            "machine_id": identity.machine_id,
            "enrolled": identity.enrolled,
            "backend_url": settings.BACKEND_BASE,
            "provider_config": cfg,
            "active_containers": [c.name for c in containers],
            "active_jobs": len(containers),
            "gpu": {
                "model": hw["gpu_name"],
                "total_vram_mb": round(hw["total_vram_gb"] * 1024),
                "used_vram_mb": live["vram_used_mb"],
                "free_vram_mb": live["vram_free_mb"] if live["vram_free_mb"] is not None
                else round(hw["total_vram_gb"] * 1024),
                "gpu_util_pct": live["gpu_util_pct"],
                "temp_c": live["temp_c"],
                "has_nvidia": hardware.GPU_AVAILABLE,
                "client_used_vram_mb": sum(u["vram_mb"] for u in usage.values()),
            },
            "cpu": {
                "cores": hw["total_cpus"], "physicalCores": hw["total_cpus"], "brand": hw["cpu_brand"],
                "loadPct": load["cpu_load_pct"],
                "client_used_cores": sum(u["cpu_cores"] for u in usage.values()),
            },
            "ram": {
                "totalGb": load["ram_total_gb"], "usedGb": load["ram_used_gb"],
                "freeGb": max(0.1, round(load["ram_total_gb"] - load["ram_used_gb"], 1)),
                "usedPct": load["ram_used_pct"],
                "client_used_gb": sum(u["ram_gb"] for u in usage.values()),
            },
            "active_containers_telemetry": usage,
            "overload_alerts": state.recent_alerts(),
        })

    @app.get("/container-logs")
    def container_logs():
        return jsonify(sessions.container_logs())

    @app.post("/stop-container")
    def stop_container():
        """Provider-initiated stop of one session; needs the exact container name."""
        name = ((request.get_json(silent=True) or {}).get("container_name") or "").strip()
        if not CONTAINER_NAME_RE.match(name):
            return jsonify({"status": "error", "message": "container_name must look like jupyter-<8 hex chars>"}), 400
        prefix = name[len("jupyter-"):]
        token = state.token_by_prefix(prefix) or prefix
        stopped = sessions.stop(backend, token, report=True)
        return jsonify({"status": "stopped" if stopped else "not_found", "container_name": name})

    @app.post("/enroll")
    def enroll():
        token = ((request.get_json(silent=True) or {}).get("enrollment_token") or "").strip()
        if not token:
            return jsonify({"status": "error", "message": "enrollment_token is required"}), 400
        try:
            machine_id = backend.enroll(token)
        except Exception as err:
            return jsonify({"status": "error", "message": str(err)}), 400
        return jsonify({"status": "enrolled", "machine_id": machine_id})

    @app.post("/shutdown")
    def shutdown():
        stopped = sessions.stop_all(backend)

        def _exit():
            time.sleep(1)
            os._exit(0)

        threading.Thread(target=_exit, daemon=True).start()
        return jsonify({"status": "shutdown_initiated", "containers_stopped": stopped})

    return app
