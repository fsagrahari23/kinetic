import datetime
from typing import Dict, Iterable, List, Optional, Tuple

from sqlalchemy import func

from ..models import ACTIVE_STATUSES, HOLDING_STATUSES, Job, JobStatus
from .base import SqlAlchemyRepository


def _values(statuses: Iterable[JobStatus]) -> List[str]:
    return [s.value for s in statuses]


class JobRepository(SqlAlchemyRepository[Job]):
    model = Job

    def get_by_token(self, token: str) -> Optional[Job]:
        if not token:
            return None
        return self.session.query(Job).filter(Job.token == token).first()

    def get_for_machine(self, job_id: int, machine_id: str) -> Optional[Job]:
        return self.session.query(Job).filter(Job.id == job_id, Job.machine_id == machine_id).first()

    def find_active_for_user(self, user_id: str) -> Optional[Job]:
        return self.session.query(Job).filter(
            Job.user_id == user_id, Job.status.in_(_values(ACTIVE_STATUSES)),
        ).order_by(Job.id.desc()).first()

    def list_active_for_user(self, user_id: str) -> List[Job]:
        return self.session.query(Job).filter(
            Job.user_id == user_id, Job.status.in_(_values(ACTIVE_STATUSES)),
        ).all()

    def active_by_user(self, user_ids: Iterable[str]) -> Dict[str, Job]:
        """Latest active session per user, in one query (avoids N+1 in admin lists)."""
        ids = list({i for i in user_ids if i})
        if not ids:
            return {}
        rows = self.session.query(Job).filter(
            Job.user_id.in_(ids), Job.status.in_(_values(ACTIVE_STATUSES)),
        ).order_by(Job.id).all()
        return {job.user_id: job for job in rows}

    def list_active(self) -> List[Job]:
        return self.session.query(Job).filter(Job.status.in_(_values(ACTIVE_STATUSES))).all()

    def list_for_machine(self, machine_id: str, statuses: Iterable[JobStatus]) -> List[Job]:
        return self.session.query(Job).filter(
            Job.machine_id == machine_id, Job.status.in_(_values(statuses)),
        ).order_by(Job.id).all()

    def list_in_status(self, status: JobStatus, changed_before: datetime.datetime = None) -> List[Job]:
        query = self.session.query(Job).filter(Job.status == status.value)
        if changed_before is not None:
            query = query.filter(Job.status_changed_at < changed_before)
        return query.all()

    def list_running_started_before(self, started_before: datetime.datetime) -> List[Job]:
        return self.session.query(Job).filter(
            Job.status == JobStatus.RUNNING.value, Job.started_at <= started_before,
        ).all()

    def list_holding_on_machines(self, machine_ids: Iterable[str]) -> List[Job]:
        ids = list(machine_ids)
        if not ids:
            return []
        return self.session.query(Job).filter(
            Job.machine_id.in_(ids), Job.status.in_(_values(ACTIVE_STATUSES)),
        ).all()

    def list_for_user(self, user_id: str, limit: int, before_id: Optional[int] = None) -> List[Job]:
        """A user's sessions, newest first; pass before_id to page backwards."""
        query = self.session.query(Job).filter(Job.user_id == user_id)
        if before_id is not None:
            query = query.filter(Job.id < before_id)
        return query.order_by(Job.id.desc()).limit(limit).all()

    def list_used_since(self, since: datetime.datetime, *, user_id: Optional[str] = None,
                        machine_ids: Optional[Iterable[str]] = None) -> List[Job]:
        """Sessions that were running at some point after `since` (for usage accounting)."""
        query = self.session.query(Job).filter(
            Job.running_at.isnot(None), (Job.ended_at.is_(None)) | (Job.ended_at >= since),
        )
        if user_id is not None:
            query = query.filter(Job.user_id == user_id)
        if machine_ids is not None:
            ids = list(machine_ids)
            if not ids:
                return []
            query = query.filter(Job.machine_id.in_(ids))
        return query.all()

    def list_unsettled_ended(self, limit: int = 500) -> List[Job]:
        """Finished sessions whose credits haven't been settled yet."""
        return self.session.query(Job).filter(Job.ended_at.isnot(None), Job.settled_at.is_(None)) \
            .order_by(Job.id).limit(limit).all()

    def list_unsettled_running(self) -> List[Job]:
        """Sessions that are running (or being stopped) and not yet settled."""
        return self.session.query(Job).filter(
            Job.running_at.isnot(None), Job.ended_at.is_(None), Job.settled_at.is_(None)).all()

    def list_recent(self, limit: int = 100) -> List[Job]:
        return self.session.query(Job).order_by(Job.id.desc()).limit(limit).all()

    def allocation_totals(self, machine_id: str) -> Tuple[float, int, float]:
        """(VRAM MB, CPU cores, RAM GB) held by sessions on a machine."""
        vram, cpus, ram = self.session.query(
            func.coalesce(func.sum(Job.vram_required), 0.0),
            func.coalesce(func.sum(Job.cpu_cores), 0),
            func.coalesce(func.sum(Job.ram_gb), 0),
        ).filter(
            Job.machine_id == machine_id, Job.status.in_(_values(HOLDING_STATUSES)),
        ).one()
        return float(vram or 0.0), int(cpus or 0), float(ram or 0.0)

    def detach_user(self, user_id: str) -> None:
        """Keep session history when a user is deleted, without the foreign key."""
        self.session.query(Job).filter(Job.user_id == user_id).update(
            {Job.user_id: None}, synchronize_session=False
        )
