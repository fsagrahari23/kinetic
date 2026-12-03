"""
Dependency wiring (the composition root for requests).

Each request gets one DB session → one UnitOfWork → services built on it.
Routes ask for the service they need; tests can override any of these with
app.dependency_overrides.
"""
from fastapi import Depends
from sqlalchemy.orm import Session

from ..core import config
from ..core.database import get_db
from ..services.admin_service import AdminQueryService
from ..services.auth_service import AuthService
from ..services.capacity import BestFitPlacement, CapacityService
from ..services.credit_service import CreditPolicy, CreditService
from ..services.job_lifecycle import JobLifecycle
from ..services.machine_service import MachineService
from ..services.session_service import SessionService
from ..services.usage_service import UsageService
from ..services.user_service import UserService
from ..uow import UnitOfWork


def get_uow(db: Session = Depends(get_db)) -> UnitOfWork:
    return UnitOfWork(db)


def get_lifecycle() -> JobLifecycle:
    return JobLifecycle()


def get_capacity(uow: UnitOfWork = Depends(get_uow)) -> CapacityService:
    return CapacityService(uow)


def get_auth_service(uow: UnitOfWork = Depends(get_uow)) -> AuthService:
    return AuthService(uow)


def get_user_service(
    uow: UnitOfWork = Depends(get_uow),
    lifecycle: JobLifecycle = Depends(get_lifecycle),
    capacity: CapacityService = Depends(get_capacity),
) -> UserService:
    return UserService(uow, lifecycle, capacity)


def get_credit_policy() -> CreditPolicy:
    return CreditPolicy(
        enabled=config.CREDITS_ENABLED,
        starting_balance=config.CREDITS_STARTING_BALANCE,
        spend_per_vram_gb_hour=config.CREDITS_SPEND_PER_VRAM_GB_HOUR,
        earn_per_vram_gb_hour=config.CREDITS_EARN_PER_VRAM_GB_HOUR,
    )


def get_credit_service(uow: UnitOfWork = Depends(get_uow),
                       policy: CreditPolicy = Depends(get_credit_policy)) -> CreditService:
    return CreditService(uow, policy)


def get_session_service(
    uow: UnitOfWork = Depends(get_uow),
    lifecycle: JobLifecycle = Depends(get_lifecycle),
    capacity: CapacityService = Depends(get_capacity),
    credits: CreditService = Depends(get_credit_service),
) -> SessionService:
    return SessionService(uow, capacity, lifecycle, BestFitPlacement(), config.MACHINE_ONLINE_SECONDS,
                          credits=credits)


def get_machine_service(
    uow: UnitOfWork = Depends(get_uow),
    lifecycle: JobLifecycle = Depends(get_lifecycle),
    capacity: CapacityService = Depends(get_capacity),
) -> MachineService:
    return MachineService(uow, capacity, lifecycle, config.ENROLLMENT_TOKEN_TTL_MINUTES)


def get_admin_query_service(
    uow: UnitOfWork = Depends(get_uow),
    capacity: CapacityService = Depends(get_capacity),
) -> AdminQueryService:
    return AdminQueryService(uow, capacity, config.MACHINE_ONLINE_SECONDS)


def get_usage_service(uow: UnitOfWork = Depends(get_uow)) -> UsageService:
    return UsageService(uow)


_download_catalog = None


def get_download_catalog():
    """One catalog per process (it caches checksums)."""
    global _download_catalog
    from ..services.downloads import DownloadCatalog
    if _download_catalog is None or str(_download_catalog.directory) != config.DOWNLOADS_DIR:
        _download_catalog = DownloadCatalog(config.DOWNLOADS_DIR)
    return _download_catalog
