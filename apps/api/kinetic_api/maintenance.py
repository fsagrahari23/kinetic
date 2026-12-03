"""
Work that runs outside request handling: database setup and the scheduler pass.

Used by the API's lifespan (single-process mode), the worker (`python -m
kinetic_api.worker`) and the one-shot setup command (`python -m kinetic_api.cli migrate`).
"""
from typing import Optional

from .api.deps import get_credit_policy
from .core import config, locks
from .core.database import SessionLocal, engine
from .core.logging import get_logger
from .db_migrate import run_migrations
from .services.bootstrap import ensure_admin
from .services.capacity import CapacityService
from .services.credit_service import CreditService
from .services.job_lifecycle import JobLifecycle
from .services.scheduler import SchedulerPolicy, SchedulerService
from .uow import UnitOfWork

log = get_logger("maintenance")
BOOTSTRAP = "kinetic:bootstrap"


def scheduler_policy() -> SchedulerPolicy:
    return SchedulerPolicy(
        provisioning_timeout_minutes=config.PROVISIONING_TIMEOUT_MINUTES,
        machine_lost_minutes=config.MACHINE_LOST_MINUTES,
        idle_check_after_hours=config.IDLE_CHECK_AFTER_HOURS,
        idle_gpu_percent=config.IDLE_GPU_PERCENT,
        max_session_hours=config.MAX_SESSION_HOURS,
    )


def bootstrap() -> None:
    """Bring the schema up to date and make sure an admin exists. Safe to run concurrently."""
    run_migrations()
    with engine.begin() as connection:
        locks.lock_in_transaction(connection, BOOTSTRAP)   # one process creates the admin
        db = SessionLocal()
        try:
            ensure_admin(UnitOfWork(db), config.ADMIN_EMAIL, config.ADMIN_PASSWORD)
        finally:
            db.close()


def run_scheduler_once() -> Optional[dict]:
    """One maintenance pass in its own DB session.

    Returns the pass's counts, or None when another process is running a pass
    right now (only one may run at a time, cluster-wide).
    """
    with locks.try_lock(engine, locks.SCHEDULER) as got:
        if not got:
            return None
        db = SessionLocal()
        try:
            uow = UnitOfWork(db)
            return SchedulerService(uow, JobLifecycle(), CapacityService(uow), scheduler_policy(),
                                    credits=CreditService(uow, get_credit_policy())).run_once()
        finally:
            db.close()
