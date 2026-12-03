from typing import Dict, Iterable, List, Optional, Set

from sqlalchemy import func

from ..models import CreditEntry, CreditKind
from .base import SqlAlchemyRepository


class CreditRepository(SqlAlchemyRepository[CreditEntry]):
    model = CreditEntry

    def total_for(self, user_id: str) -> float:
        total = self.session.query(func.coalesce(func.sum(CreditEntry.amount), 0.0)).filter(
            CreditEntry.user_id == user_id).scalar()
        return float(total or 0.0)

    def totals_for(self, user_ids: Iterable[str]) -> Dict[str, float]:
        ids = list({i for i in user_ids if i})
        if not ids:
            return {}
        rows = self.session.query(CreditEntry.user_id, func.sum(CreditEntry.amount)).filter(
            CreditEntry.user_id.in_(ids)).group_by(CreditEntry.user_id).all()
        return {user_id: float(total or 0.0) for user_id, total in rows}

    def has_welcome(self, user_id: str) -> bool:
        return self.session.query(CreditEntry.id).filter(
            CreditEntry.user_id == user_id, CreditEntry.kind == CreditKind.WELCOME.value).first() is not None

    def users_with_welcome(self, user_ids: Iterable[str]) -> Set[str]:
        ids = list({i for i in user_ids if i})
        if not ids:
            return set()
        rows = self.session.query(CreditEntry.user_id).filter(
            CreditEntry.user_id.in_(ids), CreditEntry.kind == CreditKind.WELCOME.value).all()
        return {r[0] for r in rows}

    def list_for(self, user_id: str, limit: int, before_id: Optional[int] = None) -> List[CreditEntry]:
        query = self.session.query(CreditEntry).filter(CreditEntry.user_id == user_id)
        if before_id is not None:
            query = query.filter(CreditEntry.id < before_id)
        return query.order_by(CreditEntry.id.desc()).limit(limit).all()

    def delete_for_user(self, user_id: str) -> None:
        self.session.query(CreditEntry).filter(CreditEntry.user_id == user_id).delete(synchronize_session=False)
