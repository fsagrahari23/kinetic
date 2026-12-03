"""
Unit of Work: one database transaction plus the repositories that share it.
Services receive a UnitOfWork, change entities through its repositories, and
decide when to commit. Nothing below the service layer commits.
"""
from sqlalchemy.orm import Session

from .repositories import CreditRepository, EnrollmentTokenRepository, JobRepository, MachineRepository, UserRepository


class UnitOfWork:
    def __init__(self, session: Session):
        self.session = session
        self.users = UserRepository(session)
        self.machines = MachineRepository(session)
        self.jobs = JobRepository(session)
        self.enrollment_tokens = EnrollmentTokenRepository(session)
        self.credits = CreditRepository(session)

    def commit(self) -> None:
        self.session.commit()

    def rollback(self) -> None:
        self.session.rollback()

    def flush(self) -> None:
        self.session.flush()
