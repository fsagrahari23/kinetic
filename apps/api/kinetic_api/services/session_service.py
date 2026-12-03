"""Renter sessions: reserve capacity, look up and stop sessions."""
import datetime
from typing import Callable, List, Optional, Tuple

from sqlalchemy.exc import IntegrityError

from ..core import security
from ..core.exceptions import (
    AuthenticationError, CapacityUnavailableError, ConflictError, NotFoundError, QuotaExceededError,
)
from ..models import Job, JobStatus, Machine, User
from ..uow import UnitOfWork
from ..utils.time import utcnow
from .access import usable
from .availability import Availability, machine_availability
from .capacity import CapacityService, MachineCapacity, PlacementStrategy, ResourceRequest
from .credit_service import CreditService
from .job_lifecycle import JobLifecycle

ONE_SESSION_MESSAGE = "You already have an active session. Stop it before starting a new one."


def owns(user: User, job: Job) -> bool:
    return job.user_id == user.id or bool(user.is_admin)


class SessionService:
    def __init__(
        self,
        uow: UnitOfWork,
        capacity: CapacityService,
        lifecycle: JobLifecycle,
        placement: PlacementStrategy,
        online_seconds: int,
        clock: Callable[[], datetime.datetime] = utcnow,
        credits: Optional[CreditService] = None,
    ):
        self.uow = uow
        self.capacity = capacity
        self.lifecycle = lifecycle
        self.placement = placement
        self.online_seconds = online_seconds
        self.clock = clock
        self.credits = credits

    # --- queries ------------------------------------------------------------------

    def online_capacity(self, user: User) -> List[Tuple[Machine, MachineCapacity, Availability]]:
        """Online machines `user` may use (services/access.py) inside their sharing hours,
        with free capacity and availability."""
        now = self.clock()
        since = now - datetime.timedelta(seconds=self.online_seconds)
        offers = []
        for machine in self._usable(user, self.uow.machines.list_online(since)):
            available = machine_availability(machine, now)
            if available.available:
                offers.append((machine, self.capacity.capacity_of(machine), available))
        return offers

    def active_for(self, user: User) -> Optional[Job]:
        return self.uow.jobs.find_active_for_user(user.id)

    def get_owned(self, user: User, job_id: int) -> Job:
        job = self.uow.jobs.get(job_id)
        # Same answer for "doesn't exist" and "not yours", so ids can't be enumerated.
        if job is None or not owns(user, job):
            raise NotFoundError("Session not found")
        return job

    def get_owned_by_token(self, user: User, token: str) -> Job:
        job = self.uow.jobs.get_by_token(token)
        if job is None or not owns(user, job):
            raise AuthenticationError("Invalid or expired token")
        return job

    # --- commands -----------------------------------------------------------------

    def rent(self, user: User, request: ResourceRequest) -> Job:
        if self.uow.jobs.find_active_for_user(user.id):
            raise ConflictError(ONE_SESSION_MESSAGE)
        self._check_quota(user, request)
        if self.credits is not None:
            self.credits.check_can_rent(user, request.vram_mb / 1024)

        now = self.clock()
        since = now - datetime.timedelta(seconds=self.online_seconds)
        online = self.uow.machines.lock_online(since)
        if not online:
            raise CapacityUnavailableError("No GPU machines are currently online in this cluster.")
        online = self._usable(user, online)
        if not online:
            raise CapacityUnavailableError(
                "No GPU machines you can use are online. Private machines are only for people their "
                "provider added.")
        states = [(m, machine_availability(m, now)) for m in online]
        machines = [m for m, a in states if a.available]
        if not machines:
            opens = [a.next_start for _, a in states if a.next_start is not None]
            hint = f" The next one opens at {min(opens).strftime('%H:%M')} UTC." if opens else ""
            raise CapacityUnavailableError(
                "GPU machines are online but outside their owners' sharing hours." + hint)

        candidates = [(m, self.capacity.capacity_of(m)) for m in machines]
        machine = self.placement.choose(candidates, request)
        if machine is None:
            best = max(candidates, key=lambda mc: mc[1].vram_free_mb)[1]
            raise CapacityUnavailableError(
                f"No machine has {request.vram_mb / 1024:.1f} GB VRAM, {request.cpu_cores} CPU cores and "
                f"{request.ram_gb:g} GB RAM free right now. Most free VRAM on one machine: "
                f"{best.vram_free_mb / 1024:.1f} GB."
            )

        now = self.clock()
        job = self.uow.jobs.add(Job(
            machine_id=machine.id,
            user_id=user.id,
            vram_required=request.vram_mb,
            cpus_required=request.cpu_cores,
            cpu_cores=request.cpu_cores,
            ram_gb=int(request.ram_gb),
            status=JobStatus.PENDING.value,
            token=security.new_session_token(),
            started_at=now,
            status_changed_at=now,
        ))
        try:
            self.capacity.refresh(machine)
            self.uow.commit()
        except IntegrityError:
            # The unique index caught a concurrent rent by the same user.
            self.uow.rollback()
            raise ConflictError(ONE_SESSION_MESSAGE)
        return job

    def stop(self, user: User, token: str = "", job_id: int = 0) -> Optional[Job]:
        """Stop the caller's session (by token, id, or their latest active one).
        Returns None if they have nothing to stop."""
        job = None
        if token:
            candidate = self.uow.jobs.get_by_token(token)
            job = candidate if candidate and owns(user, candidate) else None
        if job is None and job_id:
            candidate = self.uow.jobs.get(job_id)
            job = candidate if candidate and owns(user, candidate) else None
        if job is None:
            job = self.uow.jobs.find_active_for_user(user.id)
        if job is None:
            return None
        self._stop(job)
        return job

    def admin_terminate(self, job_id: int) -> Job:
        job = self.uow.jobs.get(job_id)
        if job is None:
            raise NotFoundError("Session not found")
        self._stop(job)
        return job

    # --- helpers ------------------------------------------------------------------

    def _usable(self, user: User, machines: List[Machine]) -> List[Machine]:
        owners = {u.id: u for u in self.uow.users.get_many(m.owner_id for m in machines)}
        return usable(user, machines, owners)

    def _stop(self, job: Job) -> None:
        self.lifecycle.request_stop(job)
        machine = self.uow.machines.get(job.machine_id) if job.machine_id else None
        if machine is not None:
            self.capacity.refresh(machine)
        self.uow.commit()

    @staticmethod
    def _check_quota(user: User, request: ResourceRequest) -> None:
        vram_gb = request.vram_mb / 1024
        if vram_gb > user.max_vram_gb:
            raise QuotaExceededError(f"Requested {vram_gb:g} GB VRAM exceeds your quota of {user.max_vram_gb:g} GB.")
        if request.cpu_cores > user.max_cpu_cores:
            raise QuotaExceededError(
                f"Requested {request.cpu_cores} CPU cores exceeds your quota of {user.max_cpu_cores} cores.")
        if request.ram_gb > user.max_ram_gb:
            raise QuotaExceededError(f"Requested {request.ram_gb:g} GB RAM exceeds your quota of {user.max_ram_gb} GB.")
