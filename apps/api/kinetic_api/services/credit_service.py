"""
Credits: a community currency for GPU time.

Renters spend credits for each GB of GPU memory they reserve per hour a session
runs; providers earn credits when sessions run on machines they own. Everything
is recorded in an append-only ledger (CreditEntry), so a balance is always the
sum of its entries and every change can be explained.

- Settlement happens once per session, after it ends (the scheduler calls
  settle_ended). Unique indexes make a second settlement a no-op.
- A running session's cost so far counts against the balance, so the scheduler
  can stop sessions whose owner has run out (stop_if_out_of_credits).
- Every account starts with a welcome balance. It counts from the start but is
  only written to the ledger the first time the account's credits change, so
  reading a balance never writes.
- While credits are disabled, sessions are marked settled without entries, so
  turning credits on later never charges past usage.
"""
import datetime
from dataclasses import dataclass
from typing import Callable, Dict, Iterable, List, Optional

from sqlalchemy.exc import IntegrityError

from ..core.exceptions import InsufficientCreditsError, NotFoundError, ValidationFailedError
from ..models import CreditEntry, CreditKind, Job, User
from ..uow import UnitOfWork
from ..utils.time import utcnow
from .usage_service import HOUR

K = CreditKind


@dataclass(frozen=True)
class CreditPolicy:
    enabled: bool
    starting_balance: float
    spend_per_vram_gb_hour: float
    earn_per_vram_gb_hour: float


def vram_gb_hours(job: Job, now: datetime.datetime) -> float:
    """GB of GPU memory × hours the session was running (0 if it never started)."""
    if job.running_at is None:
        return 0.0
    seconds = max(0.0, ((job.ended_at or now) - job.running_at).total_seconds())
    return seconds / HOUR * (job.vram_required or 0.0) / 1024.0


class CreditService:
    def __init__(self, uow: UnitOfWork, policy: CreditPolicy, clock: Callable[[], datetime.datetime] = utcnow):
        self.uow = uow
        self.policy = policy
        self.clock = clock

    @property
    def enabled(self) -> bool:
        return self.policy.enabled

    # --- balances -----------------------------------------------------------------

    def recorded_balance(self, user_id: str) -> float:
        """Ledger total, including the welcome balance even if not yet recorded."""
        total = self.uow.credits.total_for(user_id)
        if not self.uow.credits.has_welcome(user_id):
            total += self.policy.starting_balance
        return total

    def balances(self, user_ids: Iterable[str]) -> Dict[str, float]:
        ids = list(user_ids)
        totals = self.uow.credits.totals_for(ids)
        welcomed = self.uow.credits.users_with_welcome(ids)
        return {i: totals.get(i, 0.0) + (0.0 if i in welcomed else self.policy.starting_balance) for i in ids}

    def running_cost(self, user_id: str) -> float:
        """What the user's current session has cost so far (not yet in the ledger)."""
        job = self.uow.jobs.find_active_for_user(user_id)
        if job is None or job.settled_at is not None:
            return 0.0
        return self.cost_of(job)

    def available(self, user_id: str) -> float:
        """Balance minus the running session's cost so far."""
        return self.recorded_balance(user_id) - self.running_cost(user_id)

    def cost_of(self, job: Job) -> float:
        return vram_gb_hours(job, self.clock()) * self.policy.spend_per_vram_gb_hour

    def payout_of(self, job: Job) -> float:
        return vram_gb_hours(job, self.clock()) * self.policy.earn_per_vram_gb_hour

    def entries(self, user_id: str, limit: int, before_id: Optional[int] = None) -> List[CreditEntry]:
        return self.uow.credits.list_for(user_id, limit, before_id)

    # --- rules --------------------------------------------------------------------

    def check_can_rent(self, user: User, vram_gb: float) -> None:
        """Renting needs enough credits for at least 15 minutes at the requested size."""
        if not self.enabled:
            return
        needed = vram_gb * 0.25 * self.policy.spend_per_vram_gb_hour
        balance = self.available(user.id)
        if balance <= 0 or balance < needed:
            raise InsufficientCreditsError(
                f"You have {balance:.1f} credits; a {vram_gb:g} GB session needs at least {needed:.1f} "
                "to start. Share a GPU to earn credits, or ask an admin."
            )

    # --- commands -----------------------------------------------------------------

    def grant(self, user_id: str, amount: float, note: Optional[str], admin: User) -> float:
        """An admin adds (or with a negative amount, removes) credits. Returns the new balance."""
        if amount == 0:
            raise ValidationFailedError("Amount must not be zero")
        if self.uow.users.get(user_id) is None:
            raise NotFoundError("User not found")
        self._ensure_welcome(user_id)
        self.uow.credits.add(CreditEntry(user_id=user_id, amount=amount, kind=K.GRANT.value,
                                         note=(note or None), created_by=admin.id, created_at=self.clock()))
        self.uow.commit()
        return self.recorded_balance(user_id)

    def settle(self, job: Job) -> bool:
        """Charge the renter and pay the machine's owner for a finished session.
        Returns True if anything was recorded. Does not commit."""
        if job.settled_at is not None or job.ended_at is None:
            return False
        now = self.clock()
        recorded = False
        if self.enabled and job.running_at is not None:
            cost, payout = self.cost_of(job), self.payout_of(job)
            renter = job.user_id
            machine = self.uow.machines.get(job.machine_id) if job.machine_id else None
            owner = machine.owner_id if machine else None
            note = f"Session #{job.id}"
            if renter and cost > 0:
                self._ensure_welcome(renter)
                self.uow.credits.add(CreditEntry(user_id=renter, amount=-round(cost, 4), kind=K.SPEND.value,
                                                 job_id=job.id, note=note, created_at=now))
                recorded = True
            # Running a session on your own machine neither costs nor earns twice over.
            if owner and owner != renter and payout > 0:
                self._ensure_welcome(owner)
                self.uow.credits.add(CreditEntry(user_id=owner, amount=round(payout, 4), kind=K.EARN.value,
                                                 job_id=job.id, note=note, created_at=now))
                recorded = True
        job.settled_at = now
        return recorded

    def settle_ended(self) -> int:
        """Settle every finished session not yet settled. Commits; returns how many were settled."""
        jobs = self.uow.jobs.list_unsettled_ended()
        for job in jobs:
            self.settle(job)
        try:
            self.uow.commit()
        except IntegrityError:
            # Another worker settled some of these at the same moment; theirs stands.
            self.uow.rollback()
            return 0
        return len(jobs)

    def out_of_credits(self) -> List[Job]:
        """Running sessions whose owner's balance is used up by the session so far."""
        if not self.enabled:
            return []
        jobs = self.uow.jobs.list_unsettled_running()
        balances = self.balances(j.user_id for j in jobs if j.user_id)
        return [j for j in jobs if j.user_id and balances.get(j.user_id, 0.0) - self.cost_of(j) <= 0]

    def _ensure_welcome(self, user_id: str) -> None:
        if self.policy.starting_balance and not self.uow.credits.has_welcome(user_id):
            self.uow.credits.add(CreditEntry(user_id=user_id, amount=self.policy.starting_balance,
                                             kind=K.WELCOME.value, note="Welcome balance", created_at=self.clock()))
            self.uow.flush()
