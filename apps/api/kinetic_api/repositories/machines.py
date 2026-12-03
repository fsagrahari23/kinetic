import datetime
from typing import List, Optional

from ..models import Machine
from .base import SqlAlchemyRepository


class MachineRepository(SqlAlchemyRepository[Machine]):
    model = Machine

    def get_by_key_hash(self, key_hash: str) -> Optional[Machine]:
        return self.session.query(Machine).filter(Machine.api_key_hash == key_hash).first()

    def list_by_owner(self, owner_id: str) -> List[Machine]:
        return self.session.query(Machine).filter(Machine.owner_id == owner_id).all()

    def list_online(self, seen_since: datetime.datetime) -> List[Machine]:
        return self.session.query(Machine).filter(
            Machine.status == "online",
            Machine.last_heartbeat >= seen_since,
            Machine.api_key_hash.isnot(None),
        ).all()

    def lock_online(self, seen_since: datetime.datetime) -> List[Machine]:
        """Online machines, row-locked until the transaction ends (PostgreSQL
        SELECT ... FOR UPDATE), so concurrent rentals can't overbook a machine."""
        return self.session.query(Machine).filter(
            Machine.status == "online",
            Machine.last_heartbeat >= seen_since,
            Machine.api_key_hash.isnot(None),
        ).order_by(Machine.id).with_for_update().all()

    def list_with_schedule(self) -> List[Machine]:
        return self.session.query(Machine).filter(Machine.schedule.isnot(None)).all()

    def list_silent_since(self, silent_since: datetime.datetime) -> List[Machine]:
        return self.session.query(Machine).filter(
            (Machine.last_heartbeat.is_(None)) | (Machine.last_heartbeat < silent_since)
        ).all()
