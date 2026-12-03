import datetime
from typing import Optional

from ..models import EnrollmentToken
from .base import SqlAlchemyRepository


class EnrollmentTokenRepository(SqlAlchemyRepository[EnrollmentToken]):
    model = EnrollmentToken

    def get_by_hash(self, token_hash: str) -> Optional[EnrollmentToken]:
        return self.session.query(EnrollmentToken).filter(EnrollmentToken.token_hash == token_hash).first()

    def delete_for_user(self, user_id: str) -> None:
        self.session.query(EnrollmentToken).filter(EnrollmentToken.user_id == user_id).delete(
            synchronize_session=False
        )

    def delete_expired_before(self, cutoff: datetime.datetime) -> int:
        return self.session.query(EnrollmentToken).filter(EnrollmentToken.expires_at < cutoff).delete(
            synchronize_session=False
        )
