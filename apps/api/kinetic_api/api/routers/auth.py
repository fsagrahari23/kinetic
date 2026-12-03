from fastapi import APIRouter, Depends

from ...core import config
from ...core.exceptions import PermissionDeniedError
from ...dto.common import MessageResponse
from ...dto.auth import ChangePasswordRequest, LoginRequest, LoginResponse, MeResponse, PublicConfigResponse, RegisterRequest
from ...services.auth_service import AuthService
from ...services.session_service import SessionService
from .. import presenters
from ..deps import get_auth_service, get_session_service
from ..guards import CurrentUser, rate_limit

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/config", response_model=PublicConfigResponse)
def public_config():
    return PublicConfigResponse(signup_enabled=config.ALLOW_SIGNUP,
                                provider_signup_enabled=config.ALLOW_PROVIDER_SIGNUP,
                                credits_enabled=config.CREDITS_ENABLED)


@router.post("/register", response_model=LoginResponse, status_code=201,
             dependencies=[Depends(rate_limit("signup", config.RATE_LIMIT_SIGNUP))])
def register(req: RegisterRequest, auth: AuthService = Depends(get_auth_service)):
    """Create an account and sign in.

    Renters (the website, when ALLOW_SIGNUP is on) can use Public providers' machines.
    Providers (the desktop app, when ALLOW_PROVIDER_SIGNUP is on) must choose `sharing`:
    public (anyone in the cluster) or private (only people they add).
    """
    provider = req.account_type == "provider"
    if provider and not config.ALLOW_PROVIDER_SIGNUP:
        raise PermissionDeniedError("Provider sign-up is disabled on this cluster. Ask an admin for an account.")
    if not provider and not config.ALLOW_SIGNUP:
        raise PermissionDeniedError(
            "Sign-up is disabled on this cluster. Ask a provider or an admin to add you.")
    token, user = auth.register(req.email, req.password, config.DEFAULT_QUOTA_VRAM_GB,
                                config.DEFAULT_QUOTA_CPU_CORES, config.DEFAULT_QUOTA_RAM_GB,
                                provider=provider, sharing=req.sharing)
    return LoginResponse(access_token=token, user=presenters.user_public(user))


@router.post("/login", response_model=LoginResponse,
             dependencies=[Depends(rate_limit("login", config.RATE_LIMIT_LOGIN))])
def login(req: LoginRequest, auth: AuthService = Depends(get_auth_service)):
    """Sign in with email and password. Returns a bearer token."""
    token, user = auth.login(req.email, req.password)
    return LoginResponse(access_token=token, user=presenters.user_public(user))


@router.get("/me", response_model=MeResponse)
def me(user: CurrentUser, sessions: SessionService = Depends(get_session_service),
       auth: AuthService = Depends(get_auth_service)):
    """The signed-in user, their quota, who added them and their active session (if any)."""
    return presenters.me(user, sessions.active_for(user), auth.added_by(user))


@router.post("/change-password", response_model=MessageResponse,
             dependencies=[Depends(rate_limit("login", config.RATE_LIMIT_LOGIN))])
def change_password(req: ChangePasswordRequest, user: CurrentUser, auth: AuthService = Depends(get_auth_service)):
    """Change your own password (needs the current one)."""
    auth.change_password(user, req.current_password, req.new_password)
    return MessageResponse(message="Password changed")
