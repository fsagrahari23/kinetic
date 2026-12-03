import uuid
from typing import List, Optional, Tuple

from ..core import security
from ..core.exceptions import ConflictError, DomainError, NotFoundError, PermissionDeniedError
from ..dto.users import CreateUserRequest, UpdateUserRequest
from ..models import HOLDING_STATUSES, Job, User
from ..uow import UnitOfWork
from .capacity import CapacityService
from .job_lifecycle import JobLifecycle


class UserService:
    """Accounts, managed by admins (everyone) or providers (the people they added).

    `actor` is the admin or provider making the change. Providers only see and change
    accounts whose created_by is their own id; anyone else is "not found".
    """

    def __init__(self, uow: UnitOfWork, lifecycle: JobLifecycle, capacity: CapacityService):
        self.uow = uow
        self.lifecycle = lifecycle
        self.capacity = capacity

    def create(self, req: CreateUserRequest, actor: User) -> User:
        if req.is_admin and not actor.is_admin:
            raise PermissionDeniedError("Only admins can create admin accounts")
        if self.uow.users.get_by_email(req.email):
            raise ConflictError("A user with this email already exists")
        user = self.uow.users.add(User(
            id=uuid.uuid4().hex,
            email=req.email,
            password_hash=security.hash_password(req.password),
            is_admin=req.is_admin,
            is_active=True,
            created_by=actor.id,
            max_vram_gb=req.max_vram_gb,
            max_cpu_cores=req.max_cpu_cores,
            max_ram_gb=req.max_ram_gb,
        ))
        self.uow.commit()
        return user

    def list_with_active_sessions(self, created_by: Optional[str] = None) -> List[Tuple[User, Optional[Job]]]:
        """Every account, or only those added by `created_by`."""
        users = self.uow.users.list_created_by(created_by) if created_by else self.uow.users.list_all()
        active = self.uow.jobs.active_by_user(u.id for u in users)
        return [(u, active.get(u.id)) for u in users]

    def update(self, user_id: str, req: UpdateUserRequest, actor: User) -> User:
        user = self._get_scoped(user_id, actor)
        if req.max_vram_gb is not None:
            user.max_vram_gb = req.max_vram_gb
        if req.max_cpu_cores is not None:
            user.max_cpu_cores = req.max_cpu_cores
        if req.max_ram_gb is not None:
            user.max_ram_gb = req.max_ram_gb
        if req.password is not None:
            user.password_hash = security.hash_password(req.password)
        if req.is_active is not None:
            if not req.is_active and user.id == actor.id:
                raise DomainError("You cannot deactivate your own account")
            if user.is_active and not req.is_active:
                self._stop_sessions_of(user)
            user.is_active = req.is_active
        self.uow.commit()
        return user

    def delete(self, user_id: str, actor: User) -> None:
        if user_id == actor.id:
            raise DomainError("Cannot delete your own account here")
        user = self._get_scoped(user_id, actor)
        self._stop_sessions_of(user)
        # Revoke the user's machines and end sessions running on them.
        for machine in self.uow.machines.list_by_owner(user.id):
            for job in self.uow.jobs.list_for_machine(machine.id, HOLDING_STATUSES):
                self.lifecycle.request_stop(job)
            machine.owner_id = None
            machine.api_key_hash = None
            machine.status = "offline"
        self.uow.enrollment_tokens.delete_for_user(user.id)
        self.uow.credits.delete_for_user(user.id)
        self.uow.jobs.detach_user(user.id)
        self.uow.users.orphan_created_by(user.id)
        self.uow.users.delete(user)
        self.uow.commit()

    def _stop_sessions_of(self, user: User) -> None:
        for job in self.uow.jobs.list_active_for_user(user.id):
            self.lifecycle.request_stop(job)

    def _get_scoped(self, user_id: str, actor: User) -> User:
        user = self.uow.users.get(user_id)
        # Same answer for "doesn't exist" and "not yours", so ids can't be probed.
        if user is None or (not actor.is_admin and user.created_by != actor.id):
            raise NotFoundError("User not found")
        return user

    def set_sharing(self, user: User, sharing: str) -> User:
        """Choose who may use this provider's machines. Takes effect for new rentals at once;
        running sessions are left alone."""
        user.sharing = sharing
        user.is_provider = True
        self.uow.commit()
        return user
