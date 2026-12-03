"""Read-only cluster views for the admin dashboard."""
import datetime
from typing import Callable, List

from ..models import Job, Machine
from ..uow import UnitOfWork
from ..utils.time import utcnow
from .capacity import CapacityService


class AdminQueryService:
    def __init__(self, uow: UnitOfWork, capacity: CapacityService, online_seconds: int,
                 clock: Callable[[], datetime.datetime] = utcnow):
        self.uow = uow
        self.capacity = capacity
        self.online_seconds = online_seconds
        self.clock = clock

    def is_online(self, machine: Machine) -> bool:
        cutoff = self.clock() - datetime.timedelta(seconds=self.online_seconds)
        return bool(machine.last_heartbeat and machine.last_heartbeat >= cutoff and machine.status == "online")

    def machines(self) -> List[Machine]:
        return self.uow.machines.list_all()

    def active_jobs(self) -> List[Job]:
        return self.uow.jobs.list_active()

    def recent_jobs(self, limit: int = 100) -> List[Job]:
        return self.uow.jobs.list_recent(limit)

    def users_by_id(self, user_ids):
        return {u.id: u for u in self.uow.users.get_many(user_ids)}

    def active_user_count(self) -> int:
        return self.uow.users.count_active()

    def seconds_since(self, when) -> int:
        return int((self.clock() - when).total_seconds()) if when else None
