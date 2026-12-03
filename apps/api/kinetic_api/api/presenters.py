"""Map entities to response DTOs (keeps routers and services free of formatting)."""
import datetime
from typing import Optional

from ..dto.admin import AdminJobView, AdminMachineView, AdminSessionView
from ..dto.credits import CreditEntryView, CreditsResponse
from ..dto.auth import ActiveSessionSummary, MeResponse, UserPublic
from ..dto.machines import AgentJobView, AgentMachineView, MachineSchedule, ProviderMachineView
from ..dto.sessions import MachineCapacityView, SessionStatusResponse
from ..dto.usage import (
    AdminUserUsageView, DailyUsageView, SessionHistoryItem, UsageReportResponse, UsageTotalsView,
)
from ..dto.users import AdminSessionSummary, AdminUserView
from ..models import CreditEntry, Job, JobStatus, Machine, User
from ..services.availability import Availability, machine_availability, schedule_from_dict
from ..services.capacity import MachineCapacity
from ..services.usage_service import UsageReport, UsageTotals
from ..services.job_lifecycle import parse_status
from ..utils.time import isoformat_utc, utcnow


def user_public(user: User) -> UserPublic:
    return UserPublic.model_validate(user)


def me(user: User, job: Optional[Job], added_by: Optional[User] = None) -> MeResponse:
    summary = None
    if job is not None:
        summary = ActiveSessionSummary(
            job_id=job.id, status=job.status, jupyter_url=job.jupyter_url,
            machine_id=job.machine_id, started_at=isoformat_utc(job.started_at),
            vram_required_mb=int(job.vram_required) if job.vram_required is not None else None, cpu_cores=job.cpu_cores, ram_gb=job.ram_gb,
        )
    return MeResponse(**user_public(user).model_dump(), active_session=summary,
                      added_by_email=added_by.email if added_by else None)


def session_status(job: Job) -> SessionStatusResponse:
    status = parse_status(job.status)
    return SessionStatusResponse(
        status=status.value,
        job_id=job.id,
        jupyter_url=job.jupyter_url if status == JobStatus.RUNNING else None,
        detail=(job.error_message or "Failed to launch Jupyter") if status == JobStatus.FAILED else None,
    )


def machine_capacity(machine: Machine, capacity: MachineCapacity,
                     availability: Optional[Availability] = None) -> MachineCapacityView:
    schedule = schedule_from_dict(machine.schedule)
    # Renters only need the end time if their session would be stopped then.
    until = availability.until if availability and schedule and schedule.stops_sessions else None
    return MachineCapacityView(
        available_until=isoformat_utc(until),
        id=machine.id, status=machine.status or "offline",
        vram_total_mb=capacity.vram_total_mb, vram_free_mb=capacity.vram_free_mb,
        cpus=capacity.cpus_total, cpus_free=capacity.cpus_free,
        shared_ram_gb=capacity.ram_total_gb, ram_free_gb=capacity.ram_free_gb,
        gpu_utilization_percent=machine.gpu_utilization_percent,
        last_heartbeat=isoformat_utc(machine.last_heartbeat),
    )


def provider_machine(machine: Machine, online: bool,
                     now: Optional[datetime.datetime] = None) -> ProviderMachineView:
    available = machine_availability(machine, now or utcnow())
    return ProviderMachineView(
        schedule=MachineSchedule.model_validate(machine.schedule) if machine.schedule else None,
        available_now=available.available,
        available_until=isoformat_utc(available.until),
        next_available_at=isoformat_utc(available.next_start),
        id=machine.id, vram_total_mb=machine.vram_total_mb, vram_free_mb=machine.vram_free_mb,
        cpus=machine.cpus, shared_ram_gb=machine.shared_ram_gb,
        gpu_utilization_percent=machine.gpu_utilization_percent,
        status="online" if online else "offline",
        last_heartbeat=isoformat_utc(machine.last_heartbeat),
    )


def agent_machine(machine: Machine, online: bool) -> AgentMachineView:
    return AgentMachineView(**provider_machine(machine, online).model_dump(), tailscale_ip=machine.tailscale_ip)


def container_name(job: Job) -> Optional[str]:
    return f"jupyter-{job.token[:8]}" if job.token else None


def agent_job(job: Job) -> AgentJobView:
    return AgentJobView(
        id=job.id, status=job.status, container_name=container_name(job),
        vram_required_mb=job.vram_required, cpu_cores=job.cpu_cores, ram_gb=job.ram_gb,
        started_at=isoformat_utc(job.started_at),
    )


def admin_session_summary(job: Job, seconds_ago: Optional[int]) -> AdminSessionSummary:
    return AdminSessionSummary(
        job_id=job.id, status=job.status, machine_id=job.machine_id,
        vram_required_mb=job.vram_required, cpu_cores=job.cpu_cores, ram_gb=job.ram_gb,
        jupyter_url=job.jupyter_url, started_seconds_ago=seconds_ago,
    )


def admin_user(user: User, job: Optional[Job], seconds_ago: Optional[int],
               credits_balance: Optional[float] = None, added_by: Optional[User] = None) -> AdminUserView:
    return AdminUserView(
        id=user.id, email=user.email, is_admin=bool(user.is_admin), is_active=bool(user.is_active),
        max_vram_gb=user.max_vram_gb, max_cpu_cores=user.max_cpu_cores, max_ram_gb=user.max_ram_gb,
        created_at=isoformat_utc(user.created_at),
        is_provider=bool(user.is_provider), sharing=user.sharing,
        added_by_email=added_by.email if added_by else None,
        active_session=admin_session_summary(job, seconds_ago) if job else None,
        credits_balance=round(credits_balance, 2) if credits_balance is not None else None,
    )


def admin_machine(machine: Machine, online: bool, seconds_ago: Optional[int]) -> AdminMachineView:
    return AdminMachineView(
        id=machine.id, tailscale_ip=machine.tailscale_ip, owner_id=machine.owner_id,
        vram_total_mb=machine.vram_total_mb, vram_free_mb=machine.vram_free_mb,
        vram_used_mb=(machine.vram_total_mb or 0) - (machine.vram_free_mb or 0),
        cpus=machine.cpus, shared_ram_gb=machine.shared_ram_gb,
        gpu_utilization_percent=machine.gpu_utilization_percent,
        status="online" if online else "offline", last_heartbeat_seconds_ago=seconds_ago,
    )


def admin_session(job: Job, user: Optional[User], machine: Optional[Machine], seconds_ago) -> AdminSessionView:
    return AdminSessionView(
        job_id=job.id, user_email=user.email if user else "unknown",
        machine_id=job.machine_id, machine_ip=machine.tailscale_ip if machine else None,
        gpu_utilization_percent=machine.gpu_utilization_percent if machine else None,
        vram_required_mb=job.vram_required, cpu_cores=job.cpu_cores, ram_gb=job.ram_gb,
        status=job.status, jupyter_url=job.jupyter_url, started_seconds_ago=seconds_ago,
    )


def admin_job(job: Job, seconds_ago: Optional[int]) -> AdminJobView:
    return AdminJobView(
        id=job.id, machine_id=job.machine_id, user_id=job.user_id, status=job.status,
        error_message=job.error_message, vram_required_mb=job.vram_required,
        cpu_cores=job.cpu_cores, ram_gb=job.ram_gb, jupyter_url=job.jupyter_url,
        started_at=isoformat_utc(job.started_at), started_seconds_ago=seconds_ago,
    )


# --- usage -------------------------------------------------------------------------

def session_history_item(job: Job, duration_seconds: int) -> SessionHistoryItem:
    return SessionHistoryItem(
        job_id=job.id, status=parse_status(job.status).value, machine_id=job.machine_id,
        vram_required_mb=int(job.vram_required) if job.vram_required is not None else None,
        cpu_cores=job.cpu_cores, ram_gb=job.ram_gb,
        created_at=isoformat_utc(job.started_at), running_at=isoformat_utc(job.running_at),
        ended_at=isoformat_utc(job.ended_at), duration_seconds=max(0, duration_seconds),
        error_message=job.error_message,
    )


def usage_totals(totals: UsageTotals) -> UsageTotalsView:
    return UsageTotalsView(sessions=totals.sessions, hours=round(totals.hours, 2),
                           vram_gb_hours=round(totals.vram_gb_hours, 2),
                           cpu_core_hours=round(totals.cpu_core_hours, 2))


def usage_report(report: UsageReport) -> UsageReportResponse:
    return UsageReportResponse(
        days=report.days, since=isoformat_utc(report.since),
        rented=usage_totals(report.rented), provided=usage_totals(report.provided),
        daily=[DailyUsageView(date=d.day.isoformat(), rented_hours=round(d.rented_seconds / 3600, 2),
                              provided_hours=round(d.provided_seconds / 3600, 2)) for d in report.daily],
    )


def admin_user_usage(user: User, rented: UsageTotals, provided: UsageTotals) -> AdminUserUsageView:
    return AdminUserUsageView(user_id=user.id, email=user.email, is_active=bool(user.is_active),
                              rented=usage_totals(rented), provided=usage_totals(provided))


# --- credits -----------------------------------------------------------------------

def credit_entry(entry: CreditEntry) -> CreditEntryView:
    return CreditEntryView(id=entry.id, amount=round(entry.amount, 2), kind=entry.kind, job_id=entry.job_id,
                           note=entry.note, created_at=isoformat_utc(entry.created_at))


def credits(enabled: bool, balance: float, running_cost: float, policy, entries) -> CreditsResponse:
    return CreditsResponse(
        enabled=enabled, balance=round(balance, 2), available=round(balance - running_cost, 2),
        running_cost=round(running_cost, 2), starting_balance=policy.starting_balance,
        spend_per_vram_gb_hour=policy.spend_per_vram_gb_hour, earn_per_vram_gb_hour=policy.earn_per_vram_gb_hour,
        entries=[credit_entry(e) for e in entries],
    )
