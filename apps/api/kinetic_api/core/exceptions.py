"""
Domain exceptions.

Services raise these instead of fastapi.HTTPException so business logic stays
independent of the web framework. api/error_handlers.py maps each one to an
HTTP response of the form {"detail": ..., "code": ..., "request_id": ...}.
"""


class DomainError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str, *, code: str = None):
        super().__init__(message)
        self.message = message
        if code:
            self.code = code


class AuthenticationError(DomainError):
    status_code = 401
    code = "unauthenticated"


class PermissionDeniedError(DomainError):
    status_code = 403
    code = "forbidden"


class NotFoundError(DomainError):
    status_code = 404
    code = "not_found"


class ConflictError(DomainError):
    status_code = 409
    code = "conflict"


class ValidationFailedError(DomainError):
    status_code = 422
    code = "validation_failed"


class QuotaExceededError(DomainError):
    status_code = 400
    code = "quota_exceeded"


class InsufficientCreditsError(DomainError):
    status_code = 402
    code = "insufficient_credits"


class CapacityUnavailableError(DomainError):
    status_code = 404
    code = "no_capacity"


class InvalidTransitionError(DomainError):
    status_code = 409
    code = "invalid_transition"


class RateLimitedError(DomainError):
    status_code = 429
    code = "rate_limited"

    def __init__(self, message: str, retry_after: int):
        super().__init__(message)
        self.retry_after = retry_after
