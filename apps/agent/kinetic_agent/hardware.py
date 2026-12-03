"""Hardware detection and live telemetry (GPU via NVML, CPU/RAM via psutil)."""
import os
import subprocess
from contextlib import contextmanager

from . import settings

try:
    import pynvml
    GPU_AVAILABLE = True
except ImportError:  # no NVIDIA driver bindings: run in mock mode
    pynvml = None
    GPU_AVAILABLE = False

try:
    import psutil
except ImportError:
    psutil = None


@contextmanager
def nvml_device():
    """Yield an NVML handle for the shared GPU, or None if unavailable."""
    if not GPU_AVAILABLE:
        yield None
        return
    try:
        pynvml.nvmlInit()
    except Exception:
        yield None
        return
    try:
        yield pynvml.nvmlDeviceGetHandleByIndex(settings.GPU_INDEX)
    except Exception:
        yield None
    finally:
        try:
            pynvml.nvmlShutdown()
        except Exception:
            pass


def total_ram_gb() -> float:
    if psutil is not None:
        return round(psutil.virtual_memory().total / 1024 ** 3, 1)
    try:
        with open("/proc/meminfo") as fh:
            for line in fh:
                if line.startswith("MemTotal"):
                    return round(int(line.split()[1]) / 1024 ** 2, 1)
    except OSError:
        pass
    return 8.0


def system_hardware() -> dict:
    """Physical capabilities: GPU model and VRAM, CPU cores, RAM."""
    gpu_name, total_vram_gb = "No NVIDIA GPU detected (mock mode)", 8.0
    with nvml_device() as handle:
        if handle is not None:
            name = pynvml.nvmlDeviceGetName(handle)
            gpu_name = name.decode("utf-8") if isinstance(name, bytes) else name
            total_vram_gb = round(pynvml.nvmlDeviceGetMemoryInfo(handle).total / 1024 ** 3, 1)
    cpu_brand = ""
    try:
        import platform
        cpu_brand = platform.processor()
    except Exception:
        pass
    return {
        "gpu_name": gpu_name,
        "total_vram_gb": total_vram_gb,
        "total_cpus": os.cpu_count() or 4,
        "total_ram_gb": total_ram_gb(),
        "cpu_brand": cpu_brand or f"{os.cpu_count() or 4}-core CPU",
    }


def gpu_live() -> dict:
    """Live GPU numbers: used/free VRAM (MB), utilisation (%), temperature (°C)."""
    with nvml_device() as handle:
        if handle is None:
            return {"vram_used_mb": 0.0, "vram_free_mb": None, "gpu_util_pct": 0, "temp_c": 0}
        info = pynvml.nvmlDeviceGetMemoryInfo(handle)
        try:
            util = pynvml.nvmlDeviceGetUtilizationRates(handle).gpu
        except Exception:
            util = 0
        try:
            temp = pynvml.nvmlDeviceGetTemperature(handle, pynvml.NVML_TEMPERATURE_GPU)
        except Exception:
            temp = 0
        return {"vram_used_mb": round(info.used / 1024 ** 2, 1), "vram_free_mb": round(info.free / 1024 ** 2, 1),
                "gpu_util_pct": util, "temp_c": temp}


def gpu_processes() -> list:
    """NVML compute processes on the shared GPU (host PIDs + memory)."""
    with nvml_device() as handle:
        if handle is None:
            return []
        try:
            return list(pynvml.nvmlDeviceGetComputeRunningProcesses(handle))
        except Exception:
            return []


def host_load() -> dict:
    """CPU load % and RAM usage of the whole host."""
    if psutil is None:
        return {"cpu_load_pct": 0, "ram_used_gb": 0.0, "ram_total_gb": total_ram_gb(), "ram_used_pct": 0}
    mem = psutil.virtual_memory()
    return {
        "cpu_load_pct": round(psutil.cpu_percent(interval=None)),
        "ram_used_gb": round(mem.used / 1024 ** 3, 1),
        "ram_total_gb": round(mem.total / 1024 ** 3, 1),
        "ram_used_pct": round(mem.percent),
    }


def tailscale_ip():
    """This machine's Tailscale IPv4 if Tailscale is installed (optional), else None."""
    for cmd in (["tailscale", "ip", "-4"], [r"C:\Program Files\Tailscale\tailscale.exe", "ip", "-4"]):
        try:
            out = subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=3).stdout.strip()
            if out:
                return out.splitlines()[0]
        except Exception:
            continue
    return None
