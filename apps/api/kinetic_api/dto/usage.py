from typing import List, Optional

from .common import DTO


class SessionHistoryItem(DTO):
    """One past or current session. duration_seconds counts only the time it was running."""
    job_id: int
    status: str
    machine_id: Optional[str] = None
    vram_required_mb: Optional[int] = None
    cpu_cores: Optional[int] = None
    ram_gb: Optional[int] = None
    created_at: Optional[str] = None
    running_at: Optional[str] = None
    ended_at: Optional[str] = None
    duration_seconds: int
    error_message: Optional[str] = None


class UsageTotalsView(DTO):
    sessions: int
    hours: float
    vram_gb_hours: float
    cpu_core_hours: float


class DailyUsageView(DTO):
    date: str
    rented_hours: float
    provided_hours: float


class UsageReportResponse(DTO):
    """rented: sessions you ran. provided: sessions other people ran on machines you own."""
    days: int
    since: str
    rented: UsageTotalsView
    provided: UsageTotalsView
    daily: List[DailyUsageView]


class AdminUserUsageView(DTO):
    user_id: str
    email: str
    is_active: bool
    rented: UsageTotalsView
    provided: UsageTotalsView


class AdminUsageResponse(DTO):
    days: int
    since: str
    users: List[AdminUserUsageView]
