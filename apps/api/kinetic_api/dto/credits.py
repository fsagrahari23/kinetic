from typing import Annotated, List, Optional

from pydantic import Field

from .common import DTO


class CreditEntryView(DTO):
    """kind: welcome | earn | spend | grant. Negative amounts are spending."""
    id: int
    amount: float
    kind: str
    job_id: Optional[int] = None
    note: Optional[str] = None
    created_at: Optional[str] = None


class CreditsResponse(DTO):
    """balance: what the ledger says. available: balance minus what the running session has cost so far."""
    enabled: bool
    balance: float
    available: float
    running_cost: float
    starting_balance: float
    spend_per_vram_gb_hour: float
    earn_per_vram_gb_hour: float
    entries: List[CreditEntryView]


class GrantCreditsRequest(DTO):
    amount: Annotated[float, Field(ge=-1_000_000, le=1_000_000, description="Credits to add (negative removes)")]
    note: Annotated[Optional[str], Field(max_length=200)] = None


class CreditBalanceResponse(DTO):
    user_id: str
    balance: float
