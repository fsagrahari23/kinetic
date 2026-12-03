from typing import Iterable, List, Optional

from sqlalchemy import func

from ..models import User
from .base import SqlAlchemyRepository


class UserRepository(SqlAlchemyRepository[User]):
    model = User

    def get_by_email(self, email: str) -> Optional[User]:
        """Case-insensitive, so accounts created before emails were normalised still match."""
        return self.session.query(User).filter(func.lower(User.email) == email.strip().lower()).first()

    def get_first_admin(self) -> Optional[User]:
        return self.session.query(User).filter(User.is_admin.is_(True)).first()

    def count_active(self) -> int:
        return self.session.query(User).filter(User.is_active.is_(True)).count()

    def get_many(self, ids: Iterable[str]) -> List[User]:
        ids = list({i for i in ids if i})
        if not ids:
            return []
        return self.session.query(User).filter(User.id.in_(ids)).all()

    def list_created_by(self, creator_id: str) -> List[User]:
        return (self.session.query(User).filter(User.created_by == creator_id)
                .order_by(User.created_at).all())

    def orphan_created_by(self, creator_id: str) -> None:
        """Before deleting `creator_id`: the people they added stay, unowned."""
        self.session.query(User).filter(User.created_by == creator_id).update(
            {User.created_by: None}, synchronize_session="fetch")
