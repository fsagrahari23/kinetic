"""Endpoints called by host agents (authenticated with a machine key)."""
from fastapi import APIRouter, Depends

from ...core import config
from ...dto.machines import (
    AgentMeResponse, AgentRegisterRequest, AgentRegisterResponse, CompleteJobRequest, CompleteJobResponse,
    DispatchedJob, HeartbeatRequest, HeartbeatResponse, StopInstruction,
)
from ...pipes import is_valid_origin
from ...services.admin_service import AdminQueryService
from ...services.machine_service import MachineService
from .. import presenters
from ..deps import get_admin_query_service, get_machine_service
from ..guards import CurrentMachine, rate_limit

router = APIRouter(tags=["agent"])


@router.post("/agent/register", response_model=AgentRegisterResponse,
             dependencies=[Depends(rate_limit("enroll", config.RATE_LIMIT_ENROLL))])
def register(req: AgentRegisterRequest, machines: MachineService = Depends(get_machine_service)):
    """Exchange a one-time enrollment token for a machine key (returned once)."""
    machine, key = machines.register(req.enrollment_token, req.machine_id)
    return AgentRegisterResponse(machine_id=machine.id, machine_key=key)


@router.get("/agent/me", response_model=AgentMeResponse)
def agent_me(machine: CurrentMachine, machines: MachineService = Depends(get_machine_service),
             queries: AdminQueryService = Depends(get_admin_query_service)):
    """The calling machine's status and its sessions (used by the desktop app)."""
    return AgentMeResponse(
        machine=presenters.agent_machine(machine, queries.is_online(machine)),
        jobs=[presenters.agent_job(j) for j in machines.agent_overview(machine)],
    )


@router.post("/heartbeat", response_model=HeartbeatResponse)
def heartbeat(report: HeartbeatRequest, machine: CurrentMachine,
              machines: MachineService = Depends(get_machine_service)):
    """Agent check-in: update telemetry, receive sessions to start and stop."""
    result = machines.heartbeat(machine, report)
    return HeartbeatResponse(
        jobs=[DispatchedJob(job_id=j.id, token=j.token, cpu_cores=j.cpu_cores or 2, ram_gb=j.ram_gb or 8,
                            vram_gb=(j.vram_required or 2048.0) / 1024.0) for j in result.dispatch],
        stop_jobs=[StopInstruction(job_id=j.id, token=j.token) for j in result.stop],
        # Origins allowed to embed sessions in an iframe (agent sets Jupyter's CSP from this)
        frame_ancestors=[o for o in config.CORS_ORIGINS if is_valid_origin(o)],
    )


@router.post("/complete-job", response_model=CompleteJobResponse)
def complete_job(report: CompleteJobRequest, machine: CurrentMachine,
                 machines: MachineService = Depends(get_machine_service)):
    """Agent reports a session state change. Only the session's own machine may."""
    status, reason = machines.report_job(machine, report.job_id, report.status, report.jupyter_url, report.detail)
    return CompleteJobResponse(status=status, reason=reason)
