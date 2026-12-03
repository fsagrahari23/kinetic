"""
Per-container resource measurement, shared by the telemetry API and the
watchdog (previously duplicated in both).
"""
import json
import os
from dataclasses import dataclass, field
from typing import List, Optional, Tuple

from . import hardware


@dataclass
class GpuProcess:
    pid: int
    vram_mb: float
    inside_container: bool   # True: PID is in the container's namespace


@dataclass
class ContainerUsage:
    vram_mb: float = 0.0
    gpu_processes: List[GpuProcess] = field(default_factory=list)


def limits_of(container) -> Tuple[Optional[float], Optional[float], Optional[float]]:
    """(VRAM GB, CPU cores, RAM GB) caps recorded in the container's environment."""
    caps = {"GPUSHARE_VRAM_GB": None, "GPUSHARE_CPU_CORES": None, "GPUSHARE_RAM_GB": None}
    for entry in container.attrs.get("Config", {}).get("Env", []) or []:
        key, _, value = entry.partition("=")
        if key in caps:
            try:
                caps[key] = float(value)
            except ValueError:
                pass
    return caps["GPUSHARE_VRAM_GB"], caps["GPUSHARE_CPU_CORES"], caps["GPUSHARE_RAM_GB"]


def host_pids(container) -> List[int]:
    try:
        top = container.top()
        titles = [t.upper() for t in top.get("Titles", [])]
        idx = titles.index("PID")
        return [int(row[idx]) for row in top.get("Processes", [])]
    except Exception:
        try:
            return [int(container.attrs["State"]["Pid"])]
        except Exception:
            return []


def gpu_usage(container, nvml_processes=None, pids: Optional[List[int]] = None) -> ContainerUsage:
    """GPU memory used by a container. Tries, in order:
    A. nvidia-smi inside the container (works on Windows/WSL2)
    B. host NVML processes matched to the container's host PIDs
    C. the telemetry files written by sitecustomize.py
    """
    usage = ContainerUsage()

    try:  # A
        res = container.exec_run(["nvidia-smi", "--query-compute-apps=pid,used_memory",
                                  "--format=csv,noheader,nounits"])
        if res.exit_code == 0:
            for line in res.output.decode("utf-8", "replace").splitlines():
                parts = [p.strip() for p in line.split(",")]
                if len(parts) == 2:
                    try:
                        proc = GpuProcess(int(parts[0]), float(parts[1]), True)
                    except ValueError:
                        continue
                    usage.gpu_processes.append(proc)
                    usage.vram_mb += proc.vram_mb
    except Exception:
        pass

    if usage.vram_mb == 0:  # B
        pids = pids if pids is not None else host_pids(container)
        procs = nvml_processes if nvml_processes is not None else hardware.gpu_processes()
        for proc in procs:
            if proc.pid in pids and getattr(proc, "usedGpuMemory", None):
                mb = proc.usedGpuMemory / 1024 ** 2
                usage.gpu_processes.append(GpuProcess(proc.pid, mb, False))
                usage.vram_mb += mb

    if usage.vram_mb == 0:  # C
        try:
            res = container.exec_run(["sh", "-c", "ls -1 /tmp/gpushare_usage_*.json 2>/dev/null"])
            for path in res.output.decode("utf-8", "replace").split():
                name = os.path.basename(path)
                try:
                    pid = int(name[len("gpushare_usage_"):-len(".json")])
                except ValueError:
                    continue
                if container.exec_run(["kill", "-0", str(pid)]).exit_code != 0:
                    container.exec_run(["rm", "-f", path])  # stale file
                    continue
                cat = container.exec_run(["cat", path])
                if cat.exit_code == 0:
                    try:
                        mb = float(json.loads(cat.output.decode("utf-8")).get("vram_mb", 0.0))
                    except (ValueError, AttributeError):
                        continue
                    usage.gpu_processes.append(GpuProcess(pid, mb, True))
                    usage.vram_mb += mb
        except Exception:
            pass

    usage.vram_mb = round(usage.vram_mb, 1)
    return usage


def cpu_ram_usage(container) -> Tuple[float, float]:
    """(CPU cores in use, RAM GB in use) from Docker stats."""
    stats = container.stats(stream=False)
    ram_gb = round(stats.get("memory_stats", {}).get("usage", 0) / 1024 ** 3, 2)
    cpu, pre = stats.get("cpu_stats", {}), stats.get("precpu_stats", {})
    cpu_delta = cpu.get("cpu_usage", {}).get("total_usage", 0) - pre.get("cpu_usage", {}).get("total_usage", 0)
    sys_delta = cpu.get("system_cpu_usage", 0) - pre.get("system_cpu_usage", 0)
    cores = 0.0
    if cpu_delta > 0 and sys_delta > 0:
        online = cpu.get("online_cpus") or len(cpu.get("cpu_usage", {}).get("percpu_usage", [1]))
        cores = round(cpu_delta / sys_delta * online, 2)
    return cores, ram_gb


def all_container_metrics(containers) -> dict:
    """{container name: {"cpu_cores", "ram_gb", "vram_mb"}} for the telemetry API."""
    nvml = hardware.gpu_processes()
    result = {}
    for container in containers:
        try:
            cores, ram_gb = cpu_ram_usage(container)
            vram = gpu_usage(container, nvml).vram_mb
        except Exception:
            cores, ram_gb, vram = 0.0, 0.0, 0.0
        result[container.name] = {"cpu_cores": cores, "ram_gb": ram_gb, "vram_mb": vram}
    return result


class MetricsSampler:
    """Samples every session container's CPU, RAM and GPU use in the background.

    Docker's one-off stats call waits for two samples (about 1-2 s per container),
    which made /health slow enough with running sessions that the desktop app
    thought the agent had stopped. Requests now read the latest sample instead.
    """

    def __init__(self, list_containers, interval: float = 3.0):
        import threading
        self._list = list_containers
        self.interval = interval
        self._lock = threading.Lock()
        self._latest: dict = {}
        self._stop = threading.Event()

    def sample_once(self) -> dict:
        latest = all_container_metrics(self._list())
        with self._lock:
            self._latest = latest
        return latest

    def snapshot(self, names) -> dict:
        """Latest numbers for these containers (zeros until a container's first sample)."""
        with self._lock:
            latest = dict(self._latest)
        return {n: latest.get(n, {"cpu_cores": 0.0, "ram_gb": 0.0, "vram_mb": 0.0}) for n in names}

    def run_forever(self) -> None:
        while not self._stop.is_set():
            try:
                self.sample_once()
            except Exception:
                pass
            self._stop.wait(self.interval)

    def stop(self) -> None:
        self._stop.set()
