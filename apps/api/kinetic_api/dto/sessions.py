from typing import Optional

from ..pipes import CpuCores, RamGb, VramGb
from .common import DTO


class RentRequest(DTO):
    vram_required: VramGb
    cpu_cores: CpuCores = 2
    ram_gb: RamGb = 4


class RentResponse(DTO):
    message: str
    access_token: str
    job_id: int
    jupyter_url: Optional[str] = None


class StopSessionRequest(DTO):
    token: str = ""
    job_id: int = 0


class StopSessionResponse(DTO):
    status: str
    message: str
    job_id: Optional[int] = None


class StartJupyterRequest(DTO):
    token: str


class SessionStatusResponse(DTO):
    """status: pending | provisioning | running | stopping | stopped | failed"""
    status: str
    job_id: Optional[int] = None
    jupyter_url: Optional[str] = None
    detail: Optional[str] = None


class MachineCapacityView(DTO):
    """What renters see about an online machine (no network addresses)."""
    id: str
    vram_total_mb: Optional[float] = None
    vram_free_mb: Optional[float] = None
    cpus: Optional[int] = None
    cpus_free: Optional[int] = None
    shared_ram_gb: Optional[float] = None
    ram_free_gb: Optional[float] = None
    status: str
    gpu_utilization_percent: Optional[float] = None
    last_heartbeat: Optional[str] = None
    # Set when the provider's sharing hours end and running sessions are stopped then (UTC).
    available_until: Optional[str] = None
