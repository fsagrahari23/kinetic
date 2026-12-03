"""
Provider routes: your machines, who may use them, and the people you added.

A provider registers in the desktop app (POST /auth/register with account_type=provider)
or becomes one by enrolling a machine. They choose Public or Private sharing
(services/access.py) and can add accounts that use their quota of the cluster.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends

from ...dto.common import MessageResponse
from ...dto.machines import (
    EnrollmentTokenRequest, EnrollmentTokenResponse, ProviderMachineView, SetScheduleRequest,
)
from ...dto.usage import AdminUsageResponse
from ...dto.users import (
    AdminUserView, CreateUserRequest, CreateUserResponse, SharingRequest, SharingResponse, UpdateUserRequest,
)
from ...pipes import MachineIdPath, UsageDays, UserIdPath
from ...services.admin_service import AdminQueryService
from ...services.credit_service import CreditService
from ...services.machine_service import MachineService
from ...services.usage_service import UsageService
from ...services.user_service import UserService
from ...utils.time import isoformat_utc
from .. import presenters
from ..deps import (
    get_admin_query_service, get_credit_service, get_machine_service, get_usage_service, get_user_service,
)
from ..guards import CurrentUser, ProviderUser

router = APIRouter(prefix="/provider", tags=["provider"])


# --- machines --------------------------------------------------------------------

@router.post("/enrollment-tokens", response_model=EnrollmentTokenResponse, status_code=201)
def create_enrollment_token(user: CurrentUser, req: Optional[EnrollmentTokenRequest] = None,
                            machines: MachineService = Depends(get_machine_service)):
    """One-time token for enrolling a new GPU machine to your account. The first time,
    send `sharing` (public or private) to choose who may use your machines."""
    token, expires_at = machines.create_enrollment_token(user, req.sharing if req else None)
    return EnrollmentTokenResponse(enrollment_token=token, expires_at=isoformat_utc(expires_at),
                                   expires_in_minutes=machines.enrollment_ttl_minutes)


@router.get("/machines", response_model=List[ProviderMachineView])
def my_machines(user: CurrentUser, machines: MachineService = Depends(get_machine_service),
                queries: AdminQueryService = Depends(get_admin_query_service)):
    return [presenters.provider_machine(m, queries.is_online(m)) for m in machines.list_for_owner(user)]


@router.put("/machines/{machine_id}/schedule", response_model=ProviderMachineView)
def set_schedule(machine_id: MachineIdPath, req: SetScheduleRequest, user: CurrentUser,
                 machines: MachineService = Depends(get_machine_service),
                 queries: AdminQueryService = Depends(get_admin_query_service)):
    """Set when your machine is shared (null = always). New sessions follow it right away;
    with on_end=stop, running sessions are stopped when a window ends."""
    schedule = req.schedule.model_dump() if req.schedule else None
    machine = machines.set_schedule(user, machine_id, schedule)
    return presenters.provider_machine(machine, queries.is_online(machine))


# --- sharing ---------------------------------------------------------------------

def _sharing(user, users: UserService) -> SharingResponse:
    return SharingResponse(sharing=user.sharing, is_provider=bool(user.is_provider),
                           people=len(users.list_with_active_sessions(created_by=user.id)))


@router.get("/sharing", response_model=SharingResponse)
def get_sharing(user: CurrentUser, users: UserService = Depends(get_user_service)):
    """Who may use your machines: public (anyone in the cluster) or private (only people you added)."""
    return _sharing(user, users)


@router.put("/sharing", response_model=SharingResponse)
def set_sharing(req: SharingRequest, user: CurrentUser, users: UserService = Depends(get_user_service)):
    """Choose public or private. Applies to new sessions at once; running sessions keep going.
    Choosing makes you a provider, so you can add people."""
    users.set_sharing(user, req.sharing)
    return _sharing(user, users)


# --- your people -----------------------------------------------------------------

@router.get("/users", response_model=List[AdminUserView])
def list_my_users(provider: ProviderUser, users: UserService = Depends(get_user_service),
                  queries: AdminQueryService = Depends(get_admin_query_service),
                  credits: CreditService = Depends(get_credit_service)):
    """The accounts you added, with their quota and active session."""
    rows = users.list_with_active_sessions(created_by=provider.id)
    balances = credits.balances(u.id for u, _ in rows) if credits.enabled else {}
    return [presenters.admin_user(u, job, queries.seconds_since(job.started_at) if job else None,
                                  balances.get(u.id), provider)
            for u, job in rows]


@router.post("/users", response_model=CreateUserResponse, status_code=201)
def create_my_user(req: CreateUserRequest, provider: ProviderUser,
                   users: UserService = Depends(get_user_service)):
    """Add someone. They sign in on the website with this email and password and can use
    your machines (even when you are Private) and other providers' Public machines, within
    the quota you give them."""
    user = users.create(req, provider)
    return CreateUserResponse(id=user.id, email=user.email)


@router.patch("/users/{user_id}", response_model=MessageResponse)
def update_my_user(user_id: UserIdPath, req: UpdateUserRequest, provider: ProviderUser,
                   users: UserService = Depends(get_user_service)):
    """Change the quota, password or active state of someone you added."""
    users.update(user_id, req, provider)
    return MessageResponse(message="User updated successfully")


@router.delete("/users/{user_id}", response_model=MessageResponse)
def delete_my_user(user_id: UserIdPath, provider: ProviderUser,
                   users: UserService = Depends(get_user_service)):
    """Remove someone you added. Their running session is stopped."""
    users.delete(user_id, provider)
    return MessageResponse(message="User deleted successfully")


@router.get("/usage", response_model=AdminUsageResponse)
def my_users_usage(provider: ProviderUser, days: UsageDays = 30,
                   usage: UsageService = Depends(get_usage_service)):
    """Hours each person you added rented over the last `days` days, busiest first."""
    since, rows = usage.per_user(days, created_by=provider.id)
    return AdminUsageResponse(days=days, since=isoformat_utc(since),
                              users=[presenters.admin_user_usage(u, r, p) for u, r, p in rows])
