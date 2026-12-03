from typing import Literal, Optional

from pydantic import Field

from ..pipes import CpuCores, Email, Password, RamGb
from .common import DTO



class CreateUserRequest(DTO):
    email: Email
    password: Password
    max_vram_gb: float = Field(default=2.0, ge=0, le=1024)
    max_cpu_cores: CpuCores = 2
    max_ram_gb: RamGb = 4
    is_admin: bool = False


class UpdateUserRequest(DTO):
    max_vram_gb: Optional[float] = Field(default=None, ge=0, le=1024)
    max_cpu_cores: Optional[CpuCores] = None
    max_ram_gb: Optional[RamGb] = None
    is_active: Optional[bool] = None
    password: Optional[Password] = None


class CreateUserResponse(DTO):
    id: str
    email: str
    message: str = "User created successfully"


class AdminSessionSummary(DTO):
    job_id: int
    status: str
    machine_id: Optional[str] = None
    vram_required_mb: Optional[float] = None
    cpu_cores: Optional[int] = None
    ram_gb: Optional[int] = None
    jupyter_url: Optional[str] = None
    started_seconds_ago: Optional[int] = None


class AdminUserView(DTO):
    id: str
    email: str
    is_admin: bool
    is_active: bool
    max_vram_gb: float
    max_cpu_cores: int
    max_ram_gb: int
    created_at: Optional[str] = None
    is_provider: bool = False
    sharing: Optional[str] = None
    added_by_email: Optional[str] = None
    active_session: Optional[AdminSessionSummary] = None
    credits_balance: Optional[float] = None   # null when credits are turned off


class SharingRequest(DTO):
    sharing: Literal["public", "private"]


class SharingResponse(DTO):
    sharing: Optional[Literal["public", "private"]] = None
    is_provider: bool
    # People you added (they may use your machines when you are Private).
    people: int
