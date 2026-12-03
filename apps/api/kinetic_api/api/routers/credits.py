from typing import Optional

from fastapi import APIRouter, Depends, Query

from ...dto.credits import CreditsResponse
from ...pipes import HistoryLimit
from ...services.credit_service import CreditService
from .. import presenters
from ..deps import get_credit_service
from ..guards import CurrentUser

router = APIRouter(prefix="/credits", tags=["credits"])


@router.get("/me", response_model=CreditsResponse)
def my_credits(user: CurrentUser, limit: HistoryLimit = 20,
               before: Optional[int] = Query(None, ge=1, description="Only entries with a smaller id"),
               credits: CreditService = Depends(get_credit_service)):
    """Your balance, the rates, and your latest ledger entries (newest first)."""
    return presenters.credits(credits.enabled, credits.recorded_balance(user.id), credits.running_cost(user.id),
                              credits.policy, credits.entries(user.id, limit, before))
