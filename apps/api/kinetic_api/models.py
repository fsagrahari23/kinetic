"""
models.py — database tables.

Schema changes go through Alembic migrations (kinetic_api/migrations/versions).
After editing this file, add a migration: see CONTRIBUTING.md.
"""
import enum
import uuid

from sqlalchemy import JSON, Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, text
from sqlalchemy.orm import relationship

from .core.database import Base
from .utils.time import utcnow


class JobStatus(str, enum.Enum):
    """Lifecycle of a rented session. Allowed transitions live in services/jobs.py.

    pending       reserved on a machine, waiting for its agent to pick it up
    provisioning  agent received it and is starting the container + tunnel
    running       Jupyter is reachable at jupyter_url
    stopping      stop requested; agent tears it down on its next heartbeat
    stopped       ended normally (terminal)
    failed        could not start, or was killed by a safety guard (terminal)
    """
    PENDING = "pending"
    PROVISIONING = "provisioning"
    RUNNING = "running"
    STOPPING = "stopping"
    STOPPED = "stopped"
    FAILED = "failed"


# A user may have at most one session in these states (enforced by a unique index).
ACTIVE_STATUSES = (JobStatus.PENDING, JobStatus.PROVISIONING, JobStatus.RUNNING)
# Sessions in these states still occupy capacity on their machine.
HOLDING_STATUSES = ACTIVE_STATUSES + (JobStatus.STOPPING,)
TERMINAL_STATUSES = (JobStatus.STOPPED, JobStatus.FAILED)

_ACTIVE_SQL = "status IN ('pending', 'provisioning', 'running')"


class User(Base):
    __tablename__ = "users"

    id            = Column(String, primary_key=True, index=True, default=lambda: uuid.uuid4().hex)
    email         = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    is_admin      = Column(Boolean, default=False)
    is_active     = Column(Boolean, default=True)
    # Per-user resource quota set by admin
    max_vram_gb   = Column(Float, default=2.0)
    max_cpu_cores = Column(Integer, default=2)
    max_ram_gb    = Column(Integer, default=4)
    created_at    = Column(DateTime, default=utcnow)
    # Who added this account: a provider (or admin) in the desktop app. NULL = signed up
    # on the website, or created before providers could add people.
    created_by    = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    # Shares machines. Set by provider sign-up in the desktop app or by enrolling a machine.
    is_provider   = Column(Boolean, default=False, nullable=False, server_default=text("false"))
    # Who may use this provider's machines (services/access.py): "public" = anyone in the
    # cluster, "private" = only people this provider added. NULL until they choose.
    sharing       = Column(String, nullable=True)

    jobs = relationship("Job", back_populates="user")


class Sharing(str, enum.Enum):
    PUBLIC = "public"
    PRIVATE = "private"


class Machine(Base):
    __tablename__ = "machines"

    id                      = Column(String, primary_key=True, index=True)
    tailscale_ip            = Column(String, index=True)
    # Capacity the provider shares (from host_config.json, reported every heartbeat)
    vram_total_mb           = Column(Float)
    cpus                    = Column(Integer)          # shared CPU cores
    shared_ram_gb           = Column(Float, default=8.0)
    # Derived: capacity minus active allocations. Recomputed by services/capacity.py,
    # never adjusted by hand.
    vram_free_mb            = Column(Float)
    status                  = Column(String, default="offline")
    last_heartbeat          = Column(DateTime, default=utcnow)
    gpu_utilization_percent = Column(Float, default=0.0)
    # Provider who enrolled this machine, and SHA-256 of its machine key (never the key itself)
    owner_id                = Column(String, ForeignKey("users.id"), nullable=True, index=True)
    api_key_hash            = Column(String, unique=True, index=True, nullable=True)
    created_at              = Column(DateTime, default=utcnow)
    # When the machine is shared (services/availability.py). NULL = always.
    schedule                = Column(JSON, nullable=True)


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (
        # At most one active session per user, enforced by the database so two
        # simultaneous /rent calls can't both succeed.
        Index(
            "uq_jobs_one_active_per_user", "user_id", unique=True,
            postgresql_where=text(_ACTIVE_SQL), sqlite_where=text(_ACTIVE_SQL),
        ),
    )

    id                = Column(Integer, primary_key=True, index=True)
    machine_id        = Column(String, ForeignKey("machines.id"), index=True)
    user_id           = Column(String, ForeignKey("users.id"), nullable=True, index=True)  # nullable for legacy rows
    vram_required     = Column(Float)   # MB
    cpus_required     = Column(Integer)
    cpu_cores         = Column(Integer, default=2)
    ram_gb            = Column(Integer, default=8)
    status            = Column(String, default=JobStatus.PENDING.value, index=True)
    token             = Column(String, index=True, nullable=True)
    jupyter_url       = Column(String, nullable=True)
    error_message     = Column(String, nullable=True)
    started_at        = Column(DateTime, default=utcnow)   # when the session was reserved
    status_changed_at = Column(DateTime, default=utcnow)
    # Usage accounting: a session is billed from running_at until ended_at. Sessions that
    # never reached "running" have no running_at and count as zero usage.
    running_at        = Column(DateTime, nullable=True)
    ended_at          = Column(DateTime, nullable=True, index=True)
    # When credits for this session were settled (see services/credit_service.py).
    settled_at        = Column(DateTime, nullable=True)

    machine = relationship("Machine")
    user    = relationship("User", back_populates="jobs")


class EnrollmentToken(Base):
    """One-time token a provider uses to enroll a new machine. Only the hash is stored."""
    __tablename__ = "enrollment_tokens"

    id          = Column(Integer, primary_key=True, index=True)
    token_hash  = Column(String, unique=True, index=True, nullable=False)
    user_id     = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    created_at  = Column(DateTime, default=utcnow)
    expires_at  = Column(DateTime, nullable=False)
    used_at     = Column(DateTime, nullable=True)
    machine_id  = Column(String, nullable=True)


class CreditKind(str, enum.Enum):
    WELCOME = "welcome"   # starting balance, recorded once per user
    EARN = "earn"         # a session ran on a machine this user owns
    SPEND = "spend"       # this user ran a session
    GRANT = "grant"       # an admin added or removed credits


class CreditEntry(Base):
    """Append-only credit ledger. A balance is the sum of a user's entries."""
    __tablename__ = "credit_entries"
    __table_args__ = (
        # Each session is charged once and paid out once, even if settlement runs twice.
        Index("uq_credit_entries_job_kind", "job_id", "kind", unique=True,
              postgresql_where=text("job_id IS NOT NULL"), sqlite_where=text("job_id IS NOT NULL")),
        Index("uq_credit_entries_welcome", "user_id", unique=True,
              postgresql_where=text("kind = 'welcome'"), sqlite_where=text("kind = 'welcome'")),
    )

    id         = Column(Integer, primary_key=True, index=True)
    user_id    = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    amount     = Column(Float, nullable=False)
    kind       = Column(String, nullable=False)
    job_id     = Column(Integer, ForeignKey("jobs.id"), nullable=True)
    note       = Column(String, nullable=True)
    created_by = Column(String, nullable=True)   # admin id for grants
    created_at = Column(DateTime, default=utcnow, nullable=False)
