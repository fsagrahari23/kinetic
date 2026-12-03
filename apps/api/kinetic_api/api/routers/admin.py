from typing import List

from fastapi import APIRouter, Depends

from ...dto.admin import AdminJobView, AdminMachineView, DashboardResponse, DashboardStats
from ...dto.common import MessageResponse
from ...dto.credits import CreditBalanceResponse, GrantCreditsRequest
from ...dto.usage import AdminUsageResponse
from ...dto.users import AdminUserView, CreateUserRequest, CreateUserResponse, UpdateUserRequest
from ...pipes import JobIdPath, UsageDays, UserIdPath
from ...services.admin_service import AdminQueryService
from ...services.credit_service import CreditService
from ...services.session_service import SessionService
from ...services.usage_service import UsageService
from ...services.user_service import UserService
from ...utils.time import isoformat_utc
from .. import presenters
from ..deps import (
    get_admin_query_service, get_credit_service, get_session_service, get_usage_service, get_user_service,
)
from ..guards import AdminUser

router = APIRouter(prefix="/admin", tags=["admin"])


# --- users -----------------------------------------------------------------------

@router.post("/users", response_model=CreateUserResponse, status_code=201)
def create_user(req: CreateUserRequest, admin: AdminUser, users: UserService = Depends(get_user_service)):
    user = users.create(req, admin)
    return CreateUserResponse(id=user.id, email=user.email)


@router.get("/users", response_model=List[AdminUserView])
def list_users(_admin: AdminUser, users: UserService = Depends(get_user_service),
               queries: AdminQueryService = Depends(get_admin_query_service),
               credits: CreditService = Depends(get_credit_service)):
    rows = users.list_with_active_sessions()
    balances = credits.balances(u.id for u, _ in rows) if credits.enabled else {}
    by_id = {u.id: u for u, _ in rows}
    return [presenters.admin_user(u, job, queries.seconds_since(job.started_at) if job else None,
                                  balances.get(u.id), by_id.get(u.created_by))
            for u, job in rows]


@router.post("/users/{user_id}/credits", response_model=CreditBalanceResponse)
def grant_credits(user_id: UserIdPath, req: GrantCreditsRequest, admin: AdminUser,
                  credits: CreditService = Depends(get_credit_service)):
    """Add credits to an account (a negative amount removes them). Recorded in the ledger with your id."""
    balance = credits.grant(user_id, req.amount, req.note, admin)
    return CreditBalanceResponse(user_id=user_id, balance=round(balance, 2))


@router.put("/users/{user_id}", response_model=MessageResponse)
@router.patch("/users/{user_id}", response_model=MessageResponse)
def update_user(user_id: UserIdPath, req: UpdateUserRequest, admin: AdminUser,
                users: UserService = Depends(get_user_service)):
    users.update(user_id, req, admin)
    return MessageResponse(message="User updated successfully")


@router.delete("/users/{user_id}", response_model=MessageResponse)
def delete_user(user_id: UserIdPath, admin: AdminUser, users: UserService = Depends(get_user_service)):
    users.delete(user_id, admin)
    return MessageResponse(message="User deleted successfully")


# --- sessions & cluster ----------------------------------------------------------

@router.post("/sessions/{job_id}/terminate", response_model=MessageResponse)
def terminate_session(job_id: JobIdPath, _admin: AdminUser,
                      sessions: SessionService = Depends(get_session_service)):
    sessions.admin_terminate(job_id)
    return MessageResponse(message="Session terminated")


@router.get("/dashboard", response_model=DashboardResponse)
def dashboard(_admin: AdminUser, queries: AdminQueryService = Depends(get_admin_query_service)):
    machines = queries.machines()
    online = {m.id for m in machines if queries.is_online(m)}
    machine_map = {m.id: m for m in machines}
    jobs = queries.active_jobs()
    users = queries.users_by_id(j.user_id for j in jobs)

    total_vram = sum(m.vram_total_mb or 0 for m in machines if m.id in online)
    free_vram = sum(m.vram_free_mb or 0 for m in machines if m.id in online)
    return DashboardResponse(
        stats=DashboardStats(
            total_machines=len(machines), online_machines=len(online),
            offline_machines=len(machines) - len(online), active_sessions=len(jobs),
            total_users=queries.active_user_count(),
            total_vram_mb=total_vram, free_vram_mb=free_vram, used_vram_mb=total_vram - free_vram,
        ),
        machines=[presenters.admin_machine(m, m.id in online, queries.seconds_since(m.last_heartbeat))
                  for m in machines],
        active_sessions=[presenters.admin_session(j, users.get(j.user_id), machine_map.get(j.machine_id),
                                                  queries.seconds_since(j.started_at)) for j in jobs],
    )


@router.get("/machines", response_model=List[AdminMachineView])
def machines(_admin: AdminUser, queries: AdminQueryService = Depends(get_admin_query_service)):
    return [presenters.admin_machine(m, queries.is_online(m), queries.seconds_since(m.last_heartbeat))
            for m in queries.machines()]


@router.get("/jobs", response_model=List[AdminJobView])
def jobs(_admin: AdminUser, queries: AdminQueryService = Depends(get_admin_query_service)):
    return [presenters.admin_job(j, queries.seconds_since(j.started_at)) for j in queries.recent_jobs()]


@router.get("/usage", response_model=AdminUsageResponse)
def usage(_admin: AdminUser, days: UsageDays = 30, usage: UsageService = Depends(get_usage_service)):
    """Hours each account rented and served over the last `days` days, busiest first."""
    since, rows = usage.per_user(days)
    return AdminUsageResponse(days=days, since=isoformat_utc(since),
                              users=[presenters.admin_user_usage(u, r, p) for u, r, p in rows])
