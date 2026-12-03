"""
Job state machine.

The allowed transitions are data (TRANSITIONS), so adding a state means adding
a row here, not hunting for status checks across the codebase.

    pending ──► provisioning ──► running ──► stopping ──► stopped
       │             │              │            │
       └─────────────┴──────────────┴────────────┴──► failed
    (pending/provisioning/running can also go straight to stopped)
"""
import datetime
from typing import Callable, Optional

from ..core.exceptions import InvalidTransitionError
from ..models import Job, JobStatus
from ..utils.time import utcnow

S = JobStatus

TRANSITIONS = {
    S.PENDING:      {S.PROVISIONING, S.STOPPED, S.FAILED},
    S.PROVISIONING: {S.RUNNING, S.STOPPING, S.STOPPED, S.FAILED},
    S.RUNNING:      {S.STOPPING, S.STOPPED, S.FAILED},
    S.STOPPING:     {S.STOPPED, S.FAILED},
    S.STOPPED:      set(),
    S.FAILED:       set(),
}

# Statuses written by versions before the state machine existed.
LEGACY_STATUS_MAP = {"assigned": S.PROVISIONING, "done": S.RUNNING, "error": S.FAILED}


def parse_status(value: str) -> JobStatus:
    if value in LEGACY_STATUS_MAP:
        return LEGACY_STATUS_MAP[value]
    return JobStatus(value)


def can_transition(current: JobStatus, target: JobStatus) -> bool:
    return target in TRANSITIONS[current]


class JobLifecycle:
    """Applies status changes to jobs, enforcing TRANSITIONS."""

    def __init__(self, clock: Callable[[], datetime.datetime] = utcnow):
        self.clock = clock

    def transition(self, job: Job, target: JobStatus, *, error: Optional[str] = None) -> bool:
        """Move `job` to `target`. Returns False if it is already there (idempotent
        agent reports), raises InvalidTransitionError if the move isn't allowed."""
        current = parse_status(job.status)
        if current == target:
            return False
        if not can_transition(current, target):
            raise InvalidTransitionError(f"Session #{job.id} cannot go from {current.value} to {target.value}")
        now = self.clock()
        job.status = target.value
        job.status_changed_at = now
        if target == S.RUNNING and job.running_at is None:
            job.running_at = now
        if target in (S.STOPPED, S.FAILED):
            job.ended_at = now
        if target == S.FAILED:
            job.error_message = (error or "Session failed")[:1000]
        return True

    def request_stop(self, job: Job) -> None:
        """A user/admin/provider asked to end the session. Sessions that never
        reached a machine end immediately; the rest are stopped by the agent."""
        current = parse_status(job.status)
        if current == S.PENDING:
            self.transition(job, S.STOPPED)
        elif current in (S.PROVISIONING, S.RUNNING):
            self.transition(job, S.STOPPING)
