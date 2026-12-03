"""
Usage accounting: how much each person rented, and how much their machines served.

A session counts from `running_at` (Jupyter became reachable) until `ended_at`
(or now, while it's still up). Provisioning time and sessions that never started
count as zero. These numbers are the basis for community features such as
credits and provider reputation.
"""
import datetime
from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional, Tuple

from ..models import Job, User
from ..uow import UnitOfWork
from ..utils.time import utcnow

HOUR = 3600.0
MAX_DAYS = 365


def used_seconds(job: Job, since: datetime.datetime, now: datetime.datetime) -> float:
    """Seconds `job` was running inside the window [since, now]."""
    if job.running_at is None:
        return 0.0
    start = max(job.running_at, since)
    end = min(job.ended_at or now, now)
    return max(0.0, (end - start).total_seconds())


def seconds_by_day(job: Job, since: datetime.datetime, now: datetime.datetime) -> Dict[datetime.date, float]:
    """Split a session's running time in the window into UTC calendar days."""
    out: Dict[datetime.date, float] = {}
    if job.running_at is None:
        return out
    cursor = max(job.running_at, since)
    end = min(job.ended_at or now, now)
    while cursor < end:
        next_midnight = datetime.datetime.combine(cursor.date() + datetime.timedelta(days=1), datetime.time())
        chunk_end = min(next_midnight, end)
        out[cursor.date()] = out.get(cursor.date(), 0.0) + (chunk_end - cursor).total_seconds()
        cursor = chunk_end
    return out


@dataclass
class UsageTotals:
    sessions: int = 0
    seconds: float = 0.0
    vram_gb_seconds: float = 0.0
    cpu_core_seconds: float = 0.0

    def add(self, job: Job, seconds: float) -> None:
        if seconds <= 0:
            return
        self.sessions += 1
        self.seconds += seconds
        self.vram_gb_seconds += seconds * (job.vram_required or 0.0) / 1024.0
        self.cpu_core_seconds += seconds * (job.cpu_cores or 0)

    @property
    def hours(self) -> float:
        return self.seconds / HOUR

    @property
    def vram_gb_hours(self) -> float:
        return self.vram_gb_seconds / HOUR

    @property
    def cpu_core_hours(self) -> float:
        return self.cpu_core_seconds / HOUR


@dataclass
class DailyUsage:
    day: datetime.date
    rented_seconds: float = 0.0
    provided_seconds: float = 0.0


@dataclass
class UsageReport:
    days: int
    since: datetime.datetime
    rented: UsageTotals = field(default_factory=UsageTotals)
    provided: UsageTotals = field(default_factory=UsageTotals)
    daily: List[DailyUsage] = field(default_factory=list)


class UsageService:
    def __init__(self, uow: UnitOfWork, clock: Callable[[], datetime.datetime] = utcnow):
        self.uow = uow
        self.clock = clock

    # --- history ------------------------------------------------------------------

    def history(self, user: User, limit: int, before_id: Optional[int] = None) -> List[Job]:
        return self.uow.jobs.list_for_user(user.id, limit, before_id)

    def duration_seconds(self, job: Job) -> int:
        """How long a session was usable (0 if it never started)."""
        if job.running_at is None:
            return 0
        return int(((job.ended_at or self.clock()) - job.running_at).total_seconds())

    # --- reports ------------------------------------------------------------------

    def _window(self, days: int) -> Tuple[datetime.datetime, datetime.datetime]:
        days = max(1, min(days, MAX_DAYS))
        now = self.clock()
        # Whole UTC days, so the daily chart has `days` full buckets ending today.
        since = datetime.datetime.combine(now.date() - datetime.timedelta(days=days - 1), datetime.time())
        return since, now

    def report_for(self, user: User, days: int) -> UsageReport:
        """What `user` rented, and what machines they own served to others, over `days` days."""
        since, now = self._window(days)
        report = UsageReport(days=(now.date() - since.date()).days + 1, since=since)
        buckets = {since.date() + datetime.timedelta(days=i): DailyUsage(since.date() + datetime.timedelta(days=i))
                   for i in range(report.days)}

        for job in self.uow.jobs.list_used_since(since, user_id=user.id):
            report.rented.add(job, used_seconds(job, since, now))
            for day, secs in seconds_by_day(job, since, now).items():
                if day in buckets:
                    buckets[day].rented_seconds += secs

        machine_ids = [m.id for m in self.uow.machines.list_by_owner(user.id)]
        for job in self.uow.jobs.list_used_since(since, machine_ids=machine_ids):
            report.provided.add(job, used_seconds(job, since, now))
            for day, secs in seconds_by_day(job, since, now).items():
                if day in buckets:
                    buckets[day].provided_seconds += secs

        report.daily = [buckets[d] for d in sorted(buckets)]
        return report

    def per_user(self, days: int, created_by: Optional[str] = None
                 ) -> Tuple[datetime.datetime, List[Tuple[User, UsageTotals, UsageTotals]]]:
        """Every account (or those added by `created_by`) with what it rented and what its
        machines served, busiest first."""
        since, now = self._window(days)
        owner_of = {m.id: m.owner_id for m in self.uow.machines.list_all()}
        rented: Dict[str, UsageTotals] = {}
        provided: Dict[str, UsageTotals] = {}
        for job in self.uow.jobs.list_used_since(since):
            seconds = used_seconds(job, since, now)
            if job.user_id:
                rented.setdefault(job.user_id, UsageTotals()).add(job, seconds)
            owner = owner_of.get(job.machine_id)
            if owner:
                provided.setdefault(owner, UsageTotals()).add(job, seconds)

        rows = [(u, rented.get(u.id, UsageTotals()), provided.get(u.id, UsageTotals()))
                for u in (self.uow.users.list_created_by(created_by) if created_by
                          else self.uow.users.list_all())]
        rows.sort(key=lambda r: (-(r[1].seconds + r[2].seconds), r[0].email))
        return since, rows

