from fastapi import APIRouter, Depends

from ...dto.usage import UsageReportResponse
from ...pipes import UsageDays
from ...services.usage_service import UsageService
from .. import presenters
from ..deps import get_usage_service
from ..guards import CurrentUser

router = APIRouter(prefix="/usage", tags=["usage"])


@router.get("/me", response_model=UsageReportResponse)
def my_usage(user: CurrentUser, days: UsageDays = 30, usage: UsageService = Depends(get_usage_service)):
    """Hours you rented, and hours your machines served others, with a per-day breakdown (UTC)."""
    return presenters.usage_report(usage.report_for(user, days))
