from typing import Literal, Optional

from ..pipes import Email, LoginPassword, Password
from .common import DTO


class LoginRequest(DTO):
    email: str
    password: LoginPassword


SharingChoice = Literal["public", "private"]


class UserPublic(DTO):
    id: str
    email: str
    is_admin: bool
    max_vram_gb: float
    max_cpu_cores: int
    max_ram_gb: int
    is_provider: bool = False
    # Providers: who may use their machines. null until they choose.
    sharing: Optional[SharingChoice] = None


class LoginResponse(DTO):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class ActiveSessionSummary(DTO):
    job_id: int
    status: str
    jupyter_url: Optional[str] = None
    machine_id: Optional[str] = None
    started_at: Optional[str] = None
    vram_required_mb: Optional[int] = None
    cpu_cores: Optional[int] = None
    ram_gb: Optional[int] = None


class MeResponse(UserPublic):
    active_session: Optional[ActiveSessionSummary] = None
    # The provider who added this account, if any. Their private machines are open to you.
    added_by_email: Optional[str] = None


class RegisterRequest(DTO):
    email: Email
    password: Password
    # "provider" is used by the desktop app; providers choose who may use their machines.
    account_type: Literal["renter", "provider"] = "renter"
    sharing: Optional[SharingChoice] = None


class PublicConfigResponse(DTO):
    """Settings the web app needs before sign-in."""
    signup_enabled: bool
    provider_signup_enabled: bool = True
    credits_enabled: bool = False


class ChangePasswordRequest(DTO):
    current_password: LoginPassword
    new_password: Password
