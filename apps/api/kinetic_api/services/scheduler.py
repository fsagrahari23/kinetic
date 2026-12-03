"""
Periodic maintenance, run by a background task (see app.py) instead of inside
request handlers:

- fail sessions that never came up (provisioning timeout)
- fail sessions on machines that stopped sending heartbeats
- stop sessions that have been idle too long, and enforce the hard session cap
- stop sessions whose owner ran out of credits, and settle finished sessions' credits
- stop sessions on machines whose sharing hours ended (when the schedule says so)
- delete old enrollment tokens
"""
import datetime
from dataclasses import dataclass
from typing import Callable, Dict, Optional, Set

from ..core.logging import get_logger
from ..models import HOLDING_STATUSES, JobStatus
from ..uow import UnitOfWork
from ..utils.time import utcnow
from .availability import machine_availability, schedule_from_dict
from .capacity import CapacityService
from .credit_service import CreditService
from .job_lifecycle import JobLifecycle

S = JobStatus
log = get_logger("scheduler")


@dataclass(frozen=True)
class SchedulerPolicy:
    provisioning_timeout_minutes: int
    machine_lost_minutes: int
    idle_check_after_hours: int
    idle_gpu_percent: float
    max_session_hours: int


class SchedulerService:
    def __init__(self, uow: UnitOfWork, lifecycle: JobLifecycle, capacity: CapacityService,
                 policy: SchedulerPolicy, clock: Callable[[], datetime.datetime] = utcnow,
                 credits: Optional[CreditService] = None):
        self.uow = uow
        self.lifecycle = lifecycle
        self.capacity = capacity
        self.policy = policy
        self.clock = clock
        self.credits = credits

    def run_once(self) -> Dict[str, int]:
        now = self.clock()
        touched: Set[str] = set()
        counts = {"provisioning_timeouts": 0, "machine_lost": 0, "idle_stopped": 0,
                  "max_age_stopped": 0, "schedule_stopped": 0, "out_of_credits_stopped": 0, "credits_settled": 0, "tokens_deleted": 0}

        cutoff = now - datetime.timedelta(minutes=self.policy.provisioning_timeout_minutes)
        for job in self.uow.jobs.list_in_status(S.PROVISIONING, changed_before=cutoff):
            self.lifecycle.transition(
                job, S.FAILED,
                error=f"The machine did not start the session within {self.policy.provisioning_timeout_minutes} minutes",
            )
            touched.add(job.machine_id)
            counts["provisioning_timeouts"] += 1

        lost_since = now - datetime.timedelta(minutes=self.policy.machine_lost_minutes)
        for machine in self.uow.machines.list_silent_since(lost_since):
            if machine.status == "online":
                machine.status = "offline"
            for job in self.uow.jobs.list_for_machine(machine.id, HOLDING_STATUSES):
                if job.status == S.STOPPING.value:
                    self.lifecycle.transition(job, S.STOPPED)
                else:
                    self.lifecycle.transition(job, S.FAILED, error="The GPU machine went offline")
                touched.add(machine.id)
                counts["machine_lost"] += 1

        idle_after = now - datetime.timedelta(hours=self.policy.idle_check_after_hours)
        max_age = now - datetime.timedelta(hours=self.policy.max_session_hours)
        for job in self.uow.jobs.list_running_started_before(idle_after):
            machine = self.uow.machines.get(job.machine_id)
            if job.started_at <= max_age:
                self.lifecycle.request_stop(job)
                counts["max_age_stopped"] += 1
            elif machine is not None and (machine.gpu_utilization_percent or 0) < self.policy.idle_gpu_percent:
                self.lifecycle.request_stop(job)
                counts["idle_stopped"] += 1
            else:
                continue
            touched.add(job.machine_id)

        for machine in self.uow.machines.list_with_schedule():
            schedule = schedule_from_dict(machine.schedule)
            if schedule is None or not schedule.stops_sessions or machine_availability(machine, now).available:
                continue
            for job in self.uow.jobs.list_for_machine(machine.id, [S.PENDING, S.PROVISIONING, S.RUNNING]):
                self.lifecycle.request_stop(job)
                touched.add(machine.id)
                counts["schedule_stopped"] += 1

        if self.credits is not None:
            for job in self.credits.out_of_credits():
                if job.status == S.RUNNING.value or job.status == S.PROVISIONING.value:
                    self.lifecycle.request_stop(job)
                    touched.add(job.machine_id)
                    counts["out_of_credits_stopped"] += 1

        counts["tokens_deleted"] = self.uow.enrollment_tokens.delete_expired_before(now - datetime.timedelta(days=1))

        for machine_id in touched:
            machine = self.uow.machines.get(machine_id) if machine_id else None
            if machine is not None:
                self.capacity.refresh(machine)
        self.uow.commit()

        if self.credits is not None:
            counts["credits_settled"] = self.credits.settle_ended()

        if any(counts.values()):
            log.info("maintenance: %s", ", ".join(f"{k}={v}" for k, v in counts.items() if v))
        return counts
