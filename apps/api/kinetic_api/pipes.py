"""
Pipes: reusable validated / normalised types.

Annotated types that validate (and where useful, transform) input once, at the
edge, so services can trust their arguments. Used by DTOs and route params.
"""
import re
from typing import Annotated

from fastapi import Path, Query
from pydantic import AfterValidator, Field

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_ORIGIN_RE = re.compile(r"^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$")


def normalize_email(value: str) -> str:
    value = value.strip().lower()
    if len(value) > 254 or not _EMAIL_RE.match(value):
        raise ValueError("must be a valid email address")
    return value


def validate_session_url(value: str) -> str:
    """Session URLs come from host agents, which aren't trusted: only https URLs,
    or localhost in local-development mode, are allowed (no javascript:, data:, ...)."""
    value = value.strip()
    if value.startswith("https://") or value.startswith(("http://localhost:", "http://127.0.0.1:")):
        if len(value) <= 2048 and not any(c.isspace() for c in value):
            return value
    raise ValueError("must be an https:// URL")


# --- body field types ----------------------------------------------------------

Email = Annotated[str, AfterValidator(normalize_email)]
Password = Annotated[str, Field(min_length=8, max_length=128)]
LoginPassword = Annotated[str, Field(min_length=1, max_length=128)]

VramGb = Annotated[float, Field(gt=0, le=1024, description="GPU memory in GB")]
CpuCores = Annotated[int, Field(ge=1, le=512)]
RamGb = Annotated[int, Field(ge=1, le=4096, description="System RAM in GB")]

MachineId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_.-]{1,64}$")]
SessionUrl = Annotated[str, AfterValidator(validate_session_url)]

# --- path parameter types --------------------------------------------------------

JobIdPath = Annotated[int, Path(ge=1, description="Session (job) id")]
UserIdPath = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$", description="User id")]
MachineIdPath = Annotated[str, Path(pattern=r"^[A-Za-z0-9_.-]{1,64}$", description="Machine id")]

# --- query parameter types -------------------------------------------------------

UsageDays = Annotated[int, Query(ge=1, le=365, description="How many days back, including today")]
HistoryLimit = Annotated[int, Query(ge=1, le=200, description="Maximum number of sessions")]


def is_valid_origin(value: str) -> bool:
    return bool(_ORIGIN_RE.match(value))


_MACHINE_ID_RE = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")


def is_valid_machine_id(value) -> bool:
    return isinstance(value, str) and bool(_MACHINE_ID_RE.match(value))
