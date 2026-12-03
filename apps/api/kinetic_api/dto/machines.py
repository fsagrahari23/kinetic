import re
from typing import List, Literal, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, field_validator, model_validator

from ..pipes import SessionUrl
from .common import DTO


# --- provider (web UI) -------------------------------------------------------------

class EnrollmentTokenResponse(DTO):
    enrollment_token: str
    expires_at: str
    expires_in_minutes: int


_TIME_RE = re.compile(r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$|^24:00$")


class ScheduleWindow(DTO):
    """One weekly window. An end at or before the start runs past midnight."""
    days: List[int] = Field(min_length=1, max_length=7, description="0 = Monday … 6 = Sunday")
    start: str = Field(description="HH:MM, local time", examples=["22:00"])
    end: str = Field(description="HH:MM, local time; 24:00 = midnight", examples=["08:00"])

    @field_validator("days")
    @classmethod
    def _days(cls, value: List[int]) -> List[int]:
        if any(d < 0 or d > 6 for d in value):
            raise ValueError("days are 0 (Monday) to 6 (Sunday)")
        return sorted(set(value))

    @field_validator("start", "end")
    @classmethod
    def _time(cls, value: str) -> str:
        if not _TIME_RE.match(value):
            raise ValueError("use HH:MM (00:00 to 24:00)")
        return value

    @model_validator(mode="after")
    def _not_empty(self):
        if self.start == self.end:
            raise ValueError("start and end must differ (use 00:00 to 24:00 for a whole day)")
        if self.start == "24:00":
            raise ValueError("start must be before 24:00")
        return self


class MachineSchedule(DTO):
    """When a machine is shared. on_end: stop running sessions when a window ends, or let them finish."""
    timezone: str = Field(max_length=64, examples=["Europe/Berlin"])
    windows: List[ScheduleWindow] = Field(min_length=1, max_length=21)
    on_end: Literal["stop", "finish"] = "stop"

    @field_validator("timezone")
    @classmethod
    def _timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("unknown time zone (use an IANA name such as Europe/Berlin)")
        return value


class SetScheduleRequest(DTO):
    """schedule: null shares the machine at all times."""
    schedule: Optional[MachineSchedule] = None


class ProviderMachineView(DTO):
    id: str
    vram_total_mb: Optional[float] = None
    vram_free_mb: Optional[float] = None
    cpus: Optional[int] = None
    shared_ram_gb: Optional[float] = None
    gpu_utilization_percent: Optional[float] = None
    status: str
    last_heartbeat: Optional[str] = None
    schedule: Optional[MachineSchedule] = None
    available_now: bool = True
    available_until: Optional[str] = None     # current window's end (UTC); null = no end soon
    next_available_at: Optional[str] = None   # when closed: next window's start (UTC)


# --- host agent --------------------------------------------------------------------

class AgentRegisterRequest(DTO):
    enrollment_token: str = Field(min_length=1, max_length=256)
    machine_id: Optional[str] = None   # suggestion only; invalid values get a generated id


class AgentRegisterResponse(DTO):
    machine_id: str
    machine_key: str


class HeartbeatRequest(DTO):
    machine_id: Optional[str] = None      # informational; identity comes from the machine key
    tailscale_ip: Optional[str] = Field(default=None, max_length=64)
    vram_total_mb: float = Field(ge=0)    # VRAM the provider shares
    vram_free_mb: float = Field(ge=0)     # informational (physical headroom)
    cpus: int = Field(ge=0)               # legacy agents: currently *available* shared cores
    shared_cpus: Optional[int] = Field(default=None, ge=0)  # shared CPU cores (capacity)
    shared_ram_gb: float = Field(default=8.0, ge=0)
    status: str = "online"
    gpu_utilization_percent: float = Field(default=0.0, ge=0, le=100)


class DispatchedJob(DTO):
    job_id: int
    token: str
    cpu_cores: int
    ram_gb: int
    vram_gb: float


class StopInstruction(DTO):
    job_id: int
    token: Optional[str] = None


class HeartbeatResponse(DTO):
    status: str = "success"
    jobs: List[DispatchedJob]
    stop_jobs: List[StopInstruction]
    frame_ancestors: List[str]


# Agents send these; older agents use the legacy names on the right.
AGENT_STATUS_ALIASES = {
    "running": "running", "done": "running",
    "failed": "failed", "error": "failed",
    "stopped": "stopped",
}


class CompleteJobRequest(DTO):
    job_id: int = Field(ge=1)
    status: str
    jupyter_url: Optional[SessionUrl] = None
    detail: Optional[str] = Field(default=None, max_length=4000)

    @model_validator(mode="after")
    def _normalise(self):
        normalised = AGENT_STATUS_ALIASES.get(self.status)
        if normalised is None:
            raise ValueError(f"status must be one of {sorted(AGENT_STATUS_ALIASES)}")
        self.status = normalised
        if normalised == "running" and not self.jupyter_url:
            raise ValueError("jupyter_url is required when status is running")
        return self


class CompleteJobResponse(DTO):
    status: str
    reason: Optional[str] = None


class AgentMachineView(ProviderMachineView):
    tailscale_ip: Optional[str] = None


class AgentJobView(DTO):
    id: int
    status: str
    container_name: Optional[str] = None
    vram_required_mb: Optional[float] = None
    cpu_cores: Optional[int] = None
    ram_gb: Optional[int] = None
    started_at: Optional[str] = None


class AgentMeResponse(DTO):
    machine: AgentMachineView
    jobs: List[AgentJobView]




class EnrollmentTokenRequest(DTO):
    """Optional body for POST /provider/enrollment-tokens. `sharing` is required the first
    time (when you haven't chosen Public or Private yet) and ignored afterwards."""
    sharing: Optional[Literal["public", "private"]] = None
