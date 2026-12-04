"""
Security primitives: password hashing, JWTs and random credentials.
Pure functions, no database or web-framework access.
"""
import datetime
import hashlib
import secrets

import bcrypt
import jwt

from ..utils.time import utcnow
from . import config
from .exceptions import AuthenticationError

MACHINE_KEY_PREFIX = "kmk_"
ENROLLMENT_TOKEN_PREFIX = "ket_"


# --- passwords (bcrypt; inputs truncated to bcrypt's 72-byte limit) -------------

def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8")[:72], bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8")[:72], hashed.encode("utf-8"))
    except (ValueError, TypeError):
        return False


# --- user access tokens ----------------------------------------------------------

def create_access_token(user_id: str, is_admin: bool) -> str:
    expire = utcnow() + datetime.timedelta(hours=config.JWT_TTL_HOURS)
    payload = {"sub": user_id, "is_admin": is_admin, "exp": expire}
    return jwt.encode(payload, config.JWT_SECRET_KEY, algorithm=config.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, config.JWT_SECRET_KEY, algorithms=[config.JWT_ALGORITHM],
                             options={"require": ["exp", "sub"]})
    except jwt.PyJWTError:
        raise AuthenticationError("Invalid or expired token")
    if payload.get("sub") is None:
        raise AuthenticationError("Invalid token")
    return payload


# --- high-entropy secrets (machine keys, enrollment tokens, session tokens) -------

def hash_secret(value: str) -> str:
    """SHA-256 for 256-bit random secrets. A fast hash is fine here (unlike
    passwords) because the input can't be guessed."""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def new_machine_key() -> str:
    return MACHINE_KEY_PREFIX + secrets.token_urlsafe(32)


def new_enrollment_token() -> str:
    return ENROLLMENT_TOKEN_PREFIX + secrets.token_urlsafe(24)


def new_session_token() -> str:
    return secrets.token_hex(16)


def is_machine_key(value: str) -> bool:
    return bool(value) and value.startswith(MACHINE_KEY_PREFIX)
