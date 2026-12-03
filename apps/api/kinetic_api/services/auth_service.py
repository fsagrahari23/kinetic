import uuid
from typing import Optional, Tuple

from ..core import security
from ..core.exceptions import AuthenticationError, ConflictError, PermissionDeniedError, ValidationFailedError
from ..models import Machine, User
from ..uow import UnitOfWork


class AuthService:
    def __init__(self, uow: UnitOfWork):
        self.uow = uow

    def login(self, email: str, password: str) -> Tuple[str, User]:
        user = self.uow.users.get_by_email(email)
        if user is None or not security.verify_password(password, user.password_hash):
            raise AuthenticationError("Invalid email or password")
        if not user.is_active:
            raise PermissionDeniedError("Account is deactivated")
        return security.create_access_token(user.id, user.is_admin), user

    def register(self, email: str, password: str, quota_vram_gb: float, quota_cpu_cores: int,
                 quota_ram_gb: int, provider: bool = False, sharing: Optional[str] = None) -> Tuple[str, User]:
        """Self-service sign-up with the cluster's default quota. Signs the user in.
        Providers (desktop app) must say who may use their machines."""
        if provider and sharing is None:
            raise ValidationFailedError("Choose who can use your machines: public or private",
                                        code="sharing_required")
        if self.uow.users.get_by_email(email):
            raise ConflictError("An account with this email already exists. Try signing in.")
        user = self.uow.users.add(User(
            id=uuid.uuid4().hex, email=email, password_hash=security.hash_password(password),
            is_admin=False, is_active=True,
            max_vram_gb=quota_vram_gb, max_cpu_cores=quota_cpu_cores, max_ram_gb=quota_ram_gb,
            is_provider=provider, sharing=sharing if provider else None,
        ))
        self.uow.commit()
        return security.create_access_token(user.id, user.is_admin), user

    def added_by(self, user: User) -> Optional[User]:
        """The provider or admin who added `user`, if any."""
        return self.uow.users.get(user.created_by) if user.created_by else None

    def change_password(self, user: User, current_password: str, new_password: str) -> None:
        """Self-service password change; the current password must match."""
        if not security.verify_password(current_password, user.password_hash):
            raise AuthenticationError("Current password is incorrect", code="wrong_password")
        if current_password == new_password:
            raise ValidationFailedError("Choose a password you haven't used here before")
        user.password_hash = security.hash_password(new_password)
        self.uow.commit()

    def user_from_token(self, token: str) -> User:
        payload = security.decode_access_token(token)
        user = self.uow.users.get(payload["sub"])
        if user is None or not user.is_active:
            raise AuthenticationError("User not found or deactivated")
        return user

    def machine_from_key(self, key: str) -> Machine:
        if not security.is_machine_key(key):
            raise AuthenticationError("Machine key required. Enroll this machine first (see /host).")
        machine = self.uow.machines.get_by_key_hash(security.hash_secret(key))
        if machine is None:
            raise AuthenticationError("Invalid machine key")
        if machine.owner_id:
            owner = self.uow.users.get(machine.owner_id)
            if owner is None or not owner.is_active:
                raise PermissionDeniedError("Machine owner is deactivated")
        return machine
