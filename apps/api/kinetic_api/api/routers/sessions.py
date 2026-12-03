from typing import List

from fastapi import APIRouter, Depends

from typing import Optional

from fastapi import Query

from ...dto.usage import SessionHistoryItem
from ...dto.sessions import (
    MachineCapacityView, RentRequest, RentResponse, SessionStatusResponse, StartJupyterRequest,
    StopSessionRequest, StopSessionResponse,
)
from ...pipes import HistoryLimit, JobIdPath
from ...services.capacity import ResourceRequest
from ...services.session_service import SessionService
from ...services.usage_service import UsageService
from .. import presenters
from ..deps import get_session_service, get_usage_service
from ..guards import CurrentUser

router = APIRouter(tags=["sessions"])


@router.get("/machines", response_model=List[MachineCapacityView])
def list_machines(user: CurrentUser, sessions: SessionService = Depends(get_session_service)):
    """Online machines you may use, inside their sharing hours, with free capacity.
    Private machines are listed only for people their provider added. Network addresses are not exposed."""
    return [presenters.machine_capacity(m, c, a) for m, c, a in sessions.online_capacity(user)]


@router.post("/rent", response_model=RentResponse)
def rent(req: RentRequest, user: CurrentUser, sessions: SessionService = Depends(get_session_service)):
    """Reserve GPU capacity. One active session per user; quotas apply."""
    job = sessions.rent(user, ResourceRequest(vram_mb=req.vram_required * 1024,
                                              cpu_cores=req.cpu_cores, ram_gb=req.ram_gb))
    return RentResponse(message="GPU reserved! Click 'Launch Jupyter' to start your session.",
                        access_token=job.token, job_id=job.id)


@router.post("/stop-session", response_model=StopSessionResponse)
def stop_session(req: StopSessionRequest, user: CurrentUser,
                 sessions: SessionService = Depends(get_session_service)):
    job = sessions.stop(user, req.token, req.job_id)
    if job is None:
        return StopSessionResponse(status="no_active_session", message="No active session found")
    return StopSessionResponse(status="success", message="Session termination initiated", job_id=job.id)


@router.post("/start-jupyter", response_model=SessionStatusResponse)
def start_jupyter(req: StartJupyterRequest, user: CurrentUser,
                  sessions: SessionService = Depends(get_session_service)):
    """Look up a session by its access token (returned by /rent)."""
    return presenters.session_status(sessions.get_owned_by_token(user, req.token))


@router.get("/session-status/{job_id}", response_model=SessionStatusResponse)
def session_status(job_id: JobIdPath, user: CurrentUser,
                   sessions: SessionService = Depends(get_session_service)):
    return presenters.session_status(sessions.get_owned(user, job_id))


@router.get("/sessions/history", response_model=List[SessionHistoryItem])
def session_history(user: CurrentUser, limit: HistoryLimit = 50,
                    before: Optional[int] = Query(None, ge=1, description="Only sessions with a smaller id"),
                    usage: UsageService = Depends(get_usage_service)):
    """Your sessions, newest first. Page with ?before=<last job_id>."""
    return [presenters.session_history_item(j, usage.duration_seconds(j))
            for j in usage.history(user, limit, before)]
