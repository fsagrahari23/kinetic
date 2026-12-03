"""
Safety watchdog.

Per container (renter limits):
  - RAM over its cap            -> kill the biggest process in it
  - CPU over its cap 3x in a row -> kill the busiest process in it
  - VRAM over its cap           -> kill the biggest GPU process in it
Host-wide (protect the provider's hardware):
  - GPU temperature >= MAX_GPU_TEMP_C, or host RAM >= MAX_HOST_RAM_PCT
    three times in a row -> stop every session and tell the backend why
"""
import os
import signal
import time
from collections import defaultdict

from . import hardware, log, metrics, sessions, settings
from .credentials import BackendClient
from .state import state

logger = log.get("watchdog")


class Watchdog:
    def __init__(self, backend: BackendClient):
        self.backend = backend
        self.cpu_strikes = defaultdict(int)
        self.ram_strikes = 0

    def run_forever(self) -> None:
        while True:
            time.sleep(settings.WATCHDOG_SECONDS)
            try:
                self.check_once()
            except Exception:
                logger.exception("Watchdog pass failed")
                time.sleep(5)

    def check_once(self) -> None:
        containers = sessions.session_containers()
        if not containers:
            self.ram_strikes = 0
            return
        nvml = hardware.gpu_processes()
        for container in containers:
            self._check_container(container, nvml)
        self._check_host()

    # --- per container --------------------------------------------------------------

    def _check_container(self, container, nvml) -> None:
        vram_cap, cpu_cap, ram_cap = metrics.limits_of(container)
        pids = metrics.host_pids(container)
        if not pids:
            return
        procs = []
        if hardware.psutil is not None:
            for pid in pids:
                try:
                    p = hardware.psutil.Process(pid)
                    procs.append((pid, p.memory_info().rss, p.cpu_percent(interval=None)))
                except Exception:
                    pass

        ram_gb = sum(rss for _, rss, _ in procs) / 1024 ** 3
        if ram_cap is not None and ram_gb > ram_cap and procs:
            pid = max(procs, key=lambda p: p[1])[0]
            self._alert(container, "RAM", f"{ram_gb:.2f} GB > {ram_cap:.2f} GB")
            self._kill_host_pid(pid)

        cores = sum(cpu for _, _, cpu in procs) / 100.0
        if cpu_cap is not None and cores > cpu_cap:
            self.cpu_strikes[container.name] += 1
            if self.cpu_strikes[container.name] >= 3 and procs:
                pid = max(procs, key=lambda p: p[2])[0]
                self._alert(container, "CPU", f"{cores:.2f} cores > {cpu_cap:.2f} for 3 checks")
                self._kill_host_pid(pid)
                self.cpu_strikes[container.name] = 0
        else:
            self.cpu_strikes.pop(container.name, None)

        if vram_cap is not None:
            usage = metrics.gpu_usage(container, nvml, pids)
            if usage.vram_mb > vram_cap * 1024 and usage.gpu_processes:
                biggest = max(usage.gpu_processes, key=lambda p: p.vram_mb)
                self._alert(container, "VRAM", f"{usage.vram_mb:.0f} MB > {vram_cap * 1024:.0f} MB")
                if biggest.inside_container:
                    container.exec_run(["kill", "-9", str(biggest.pid)])
                else:
                    self._kill_host_pid(biggest.pid)

    @staticmethod
    def _kill_host_pid(pid: int) -> None:
        try:
            os.kill(pid, getattr(signal, "SIGKILL", 9))
        except Exception as err:
            logger.warning("Could not kill PID %s: %s", pid, err)

    @staticmethod
    def _alert(container, resource: str, detail: str) -> None:
        message = f"Container {container.name} exceeded its {resource} limit ({detail}); killing the offending process"
        logger.warning(message)
        state.alert(f"{resource} cap exceeded on {container.name}", message)

    # --- host -----------------------------------------------------------------------

    def _check_host(self) -> None:
        temp = hardware.gpu_live().get("temp_c", 0) or 0
        ram_pct = hardware.host_load()["ram_used_pct"]
        reason = None
        if temp >= settings.MAX_GPU_TEMP_C:
            reason = f"GPU temperature {temp}°C reached the {settings.MAX_GPU_TEMP_C:g}°C safety limit"
        elif ram_pct >= settings.MAX_HOST_RAM_PCT:
            self.ram_strikes += 1
            if self.ram_strikes >= 3:
                reason = f"host RAM at {ram_pct}% (limit {settings.MAX_HOST_RAM_PCT:g}%)"
        else:
            self.ram_strikes = 0

        if reason:
            logger.error("Safety guard: %s. Stopping all sessions.", reason)
            state.alert(reason, f"Stopped all sessions: {reason}")
            sessions.stop_all(self.backend, reason=f"Stopped by the host's safety guard: {reason}")
            self.ram_strikes = 0
