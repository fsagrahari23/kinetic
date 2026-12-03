from typing import List, Optional

from .common import DTO


class DashboardStats(DTO):
    total_machines: int
    online_machines: int
    offline_machines: int
    active_sessions: int
    total_users: int
    total_vram_mb: float
    free_vram_mb: float
    used_vram_mb: float


class AdminMachineView(DTO):
    id: str
    tailscale_ip: Optional[str] = None
    owner_id: Optional[str] = None
    vram_total_mb: Optional[float] = None
    vram_free_mb: Optional[float] = None
    vram_used_mb: float = 0
    cpus: Optional[int] = None
    shared_ram_gb: Optional[float] = None
    gpu_utilization_percent: Optional[float] = None
    status: str
    last_heartbeat_seconds_ago: Optional[int] = None


class AdminSessionView(DTO):
    job_id: int
    user_email: str
    machine_id: Optional[str] = None
    machine_ip: Optional[str] = None
    gpu_utilization_percent: Optional[float] = None
    vram_required_mb: Optional[float] = None
    cpu_cores: Optional[int] = None
    ram_gb: Optional[int] = None
    status: str
    jupyter_url: Optional[str] = None
    started_seconds_ago: Optional[int] = None


class DashboardResponse(DTO):
    stats: DashboardStats
    machines: List[AdminMachineView]
    active_sessions: List[AdminSessionView]


class AdminJobView(DTO):
    id: int
    machine_id: Optional[str] = None
    user_id: Optional[str] = None
    status: str
    error_message: Optional[str] = None
    vram_required_mb: Optional[float] = None
    cpu_cores: Optional[int] = None
    ram_gb: Optional[int] = None
    jupyter_url: Optional[str] = None
    started_at: Optional[str] = None
    started_seconds_ago: Optional[int] = None
