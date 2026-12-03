"""
Guards: who may call a route.

    CurrentUser    any signed-in, active user          (Authorization: Bearer <JWT>)
    AdminUser      a signed-in admin
    ProviderUser   a signed-in provider (shares machines) or admin
    CurrentMachine an enrolled host agent               (Authorization: Bearer kmk_...)

Resource-level rules (e.g. "only the owner may see this session") are enforced
in the services, where the data is.
"""
from typing import Annotated, Optional

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ..core.exceptions import AuthenticationError, PermissionDeniedError, RateLimitedError
from ..core import config
from ..core.rate_limit import RedisSlidingWindowLimiter, SlidingWindowLimiter, parse_rule
from ..core.redis import get_redis
from ..models import Machine, User
from ..services.auth_service import AuthService
from .deps import get_auth_service

_bearer = HTTPBearer(auto_error=False)


def _bearer_token(credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer)) -> str:
    if credentials is None or not credentials.credentials:
        raise AuthenticationError("Not authenticated")
    return credentials.credentials


def require_user(token: str = Depends(_bearer_token), auth: AuthService = Depends(get_auth_service)) -> User:
    return auth.user_from_token(token)


def require_admin(user: User = Depends(require_user)) -> User:
    if not user.is_admin:
        raise PermissionDeniedError("Admin access required")
    return user


def require_provider(user: User = Depends(require_user)) -> User:
    if not (user.is_provider or user.is_admin):
        raise PermissionDeniedError("Provider account required. Register as a provider in the desktop app.")
    return user


def require_machine(token: str = Depends(_bearer_token), auth: AuthService = Depends(get_auth_service)) -> Machine:
    return auth.machine_from_key(token)


CurrentUser = Annotated[User, Depends(require_user)]
AdminUser = Annotated[User, Depends(require_admin)]
ProviderUser = Annotated[User, Depends(require_provider)]
CurrentMachine = Annotated[Machine, Depends(require_machine)]


# --- rate limiting -------------------------------------------------------------------

LIMITERS = {}


def make_limiter(name: str, limit: int, window: int):
    """Shared counters in Redis when REDIS_URL is set, else per-process memory."""
    client = get_redis() if config.REDIS_URL else None
    if client is not None:
        return RedisSlidingWindowLimiter(client, name, limit, window)
    return SlidingWindowLimiter(limit, window)


def rate_limit(name: str, rule: str):
    """Guard factory: at most N requests per window per client IP for this route."""
    limit, window = parse_rule(rule)
    if name not in LIMITERS:
        LIMITERS[name] = make_limiter(name, limit, window)

    def guard(request: Request) -> None:
        client = request.client.host if request.client else "unknown"
        retry_after = LIMITERS[name].hit(client)   # looked up per call so it can be swapped
        if retry_after:
            raise RateLimitedError(f"Too many attempts. Try again in {retry_after} seconds.", retry_after)

    return guard
