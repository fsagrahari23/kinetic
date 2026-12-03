"""GPU machines: enrollment, heartbeats and job reports from host agents."""
import datetime
import uuid
from dataclasses import dataclass, field
from typing import Callable, List, Optional, Tuple

from ..core import security
from ..core.exceptions import AuthenticationError, ConflictError, InvalidTransitionError, NotFoundError, \
    PermissionDeniedError, ValidationFailedError
from ..dto.machines import HeartbeatRequest
from ..models import EnrollmentToken, HOLDING_STATUSES, Job, JobStatus, Machine, User
from ..pipes import is_valid_machine_id
from ..uow import UnitOfWork
from ..utils.time import utcnow
from .capacity import CapacityService
from .job_lifecycle import JobLifecycle

S = JobStatus


@dataclass
class HeartbeatResult:
    dispatch: List[Job] = field(default_factory=list)
    stop: List[Job] = field(default_factory=list)


class MachineService:
    def __init__(
        self,
        uow: UnitOfWork,
        capacity: CapacityService,
        lifecycle: JobLifecycle,
        enrollment_ttl_minutes: int,
        clock: Callable[[], datetime.datetime] = utcnow,
    ):
        self.uow = uow
        self.capacity = capacity
        self.lifecycle = lifecycle
        self.enrollment_ttl_minutes = enrollment_ttl_minutes
        self.clock = clock

    # --- provider side --------------------------------------------------------------

    def create_enrollment_token(self, user: User, sharing: Optional[str] = None) -> Tuple[str, datetime.datetime]:
        """`sharing` (public/private) is needed the first time a user shares a machine."""
        if user.sharing is None:
            if sharing is None:
                raise ValidationFailedError(
                    "Choose who can use your machines (public or private) before adding one",
                    code="sharing_required")
            user.sharing = sharing
        user.is_provider = True
        token = security.new_enrollment_token()
        expires_at = self.clock() + datetime.timedelta(minutes=self.enrollment_ttl_minutes)
        self.uow.enrollment_tokens.add(EnrollmentToken(
            token_hash=security.hash_secret(token), user_id=user.id,
            created_at=self.clock(), expires_at=expires_at,
        ))
        self.uow.commit()
        return token, expires_at

    def list_for_owner(self, user: User) -> List[Machine]:
        return self.uow.machines.list_by_owner(user.id)

    def set_schedule(self, user: User, machine_id: str, schedule: Optional[dict]) -> Machine:
        """Set when a machine is shared (None = always). Owners only, or admins.

        New rentals follow it at once; the scheduler stops running sessions when a
        window ends if the schedule says so.
        """
        machine = self.uow.machines.get(machine_id)
        if machine is None or (machine.owner_id != user.id and not user.is_admin):
            raise NotFoundError("Machine not found")
        machine.schedule = schedule
        self.uow.commit()
        return machine

    # --- agent side -----------------------------------------------------------------

    def register(self, enrollment_token: str, requested_id: Optional[str]) -> Tuple[Machine, str]:
        """Exchange a one-time enrollment token for a machine key. The key is
        returned once; only its hash is stored."""
        now = self.clock()
        enrollment = self.uow.enrollment_tokens.get_by_hash(security.hash_secret(enrollment_token))
        if enrollment is None or enrollment.used_at is not None or enrollment.expires_at < now:
            raise AuthenticationError("Enrollment token is invalid, expired or already used")
        owner = self.uow.users.get(enrollment.user_id)
        if owner is None or not owner.is_active:
            raise PermissionDeniedError("The account that issued this token is deactivated")

        machine = None
        if is_valid_machine_id(requested_id):
            machine = self.uow.machines.get(requested_id)
            # Re-keying is allowed for the same owner, or for a legacy machine with no key.
            if machine is not None and machine.api_key_hash and machine.owner_id != owner.id:
                raise ConflictError("This machine ID is enrolled to another account")
        if machine is None:
            machine_id = requested_id if is_valid_machine_id(requested_id) else f"node-{uuid.uuid4().hex[:6]}"
            machine = self.uow.machines.add(Machine(id=machine_id, status="offline", created_at=now))

        key = security.new_machine_key()
        machine.api_key_hash = security.hash_secret(key)
        machine.owner_id = owner.id
        owner.is_provider = True
        enrollment.used_at = now
        enrollment.machine_id = machine.id
        self.uow.commit()
        return machine, key

    def heartbeat(self, machine: Machine, report: HeartbeatRequest) -> HeartbeatResult:
        if report.machine_id and report.machine_id != machine.id:
            raise PermissionDeniedError("machine_id does not match the machine key")

        machine.tailscale_ip = report.tailscale_ip
        machine.vram_total_mb = report.vram_total_mb
        # New agents report the shared-core capacity; older ones only send free cores.
        machine.cpus = report.shared_cpus if report.shared_cpus is not None else report.cpus
        machine.shared_ram_gb = report.shared_ram_gb
        machine.status = report.status if report.status in ("online", "offline", "paused") else "online"
        machine.gpu_utilization_percent = report.gpu_utilization_percent
        machine.last_heartbeat = self.clock()

        result = HeartbeatResult()
        for job in self.uow.jobs.list_for_machine(machine.id, [S.PENDING]):
            self.lifecycle.transition(job, S.PROVISIONING)
            result.dispatch.append(job)
        for job in self.uow.jobs.list_for_machine(machine.id, [S.STOPPING]):
            # The agent tears the container down when it receives this list.
            self.lifecycle.transition(job, S.STOPPED)
            result.stop.append(job)

        self.capacity.refresh(machine)
        self.uow.commit()
        return result

    def report_job(self, machine: Machine, job_id: int, status: str,
                   jupyter_url: Optional[str], detail: Optional[str]) -> Tuple[str, Optional[str]]:
        """Apply an agent's report about one of its jobs. Returns (status, reason)."""
        job = self.uow.jobs.get_for_machine(job_id, machine.id)
        if job is None:
            raise NotFoundError("Job not found on this machine")
        target = JobStatus(status)
        try:
            self.lifecycle.transition(job, target, error=detail)
        except InvalidTransitionError as exc:
            # e.g. a late "running" for a session the user already stopped.
            return "ignored", exc.message
        if target == S.RUNNING and jupyter_url:
            job.jupyter_url = jupyter_url
        self.capacity.refresh(machine)
        self.uow.commit()
        return "success", None

    def agent_overview(self, machine: Machine) -> List[Job]:
        jobs = self.uow.jobs.list_for_machine(machine.id, HOLDING_STATUSES)
        return sorted(jobs, key=lambda j: j.id, reverse=True)


