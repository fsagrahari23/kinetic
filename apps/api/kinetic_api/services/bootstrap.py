import secrets
import uuid
from typing import Optional

from ..core import security
from ..core.logging import get_logger
from ..models import User
from ..uow import UnitOfWork

log = get_logger("bootstrap")


def ensure_admin(uow: UnitOfWork, email: str, password: Optional[str]) -> None:
    """Create the first admin account if there is none. Without a configured
    password (development only — production config refuses this) a random one
    is generated and printed once."""
    existing = uow.users.get_first_admin()
    if existing:
        log.info("Admin account exists: %s", existing.email)
        return
    if not password:
        password = secrets.token_urlsafe(12)
        log.warning("=" * 60)
        log.warning("Generated admin password for %s: %s", email, password)
        log.warning("Set ADMIN_PASSWORD in .env to choose your own.")
        log.warning("=" * 60)
    uow.users.add(User(
        id=uuid.uuid4().hex, email=email.strip().lower(),
        password_hash=security.hash_password(password),
        is_admin=True, is_active=True, is_provider=True, sharing="public",
        max_vram_gb=999.0, max_cpu_cores=999, max_ram_gb=999,
    ))
    uow.commit()
    log.info("Admin account created: %s", email)
