"""
config.py — central settings for the Kinetic backend.

Every other backend module imports from here, so .env is loaded before any
setting is read.

KINETIC_ENV=production  → missing or insecure secrets stop the server at startup.
KINETIC_ENV=development → (default) missing secrets are generated locally and a
                          warning is printed, so contributors can run the stack
                          with zero configuration.
"""
import os
import pathlib
import secrets
import time

# apps/api/ (the folder that contains this package)
_BACKEND_DIR = pathlib.Path(__file__).resolve().parents[2]

try:
    from dotenv import load_dotenv
    # Only apps/api/.env. The repo-root .env belongs to docker compose and must not leak
    # into an API started by hand (load_dotenv() alone would search parent folders).
    load_dotenv(_BACKEND_DIR / ".env")
except ImportError:
    pass

ENV = os.environ.get("KINETIC_ENV", "development").strip().lower()
IS_PRODUCTION = ENV == "production"

# Values that shipped as defaults in earlier versions. Never accept them.
_KNOWN_INSECURE = {
    "",
    "change-me-in-production-please",
    "changeme123",
    "changeme",
    "password",
    "secret",
}


class InsecureConfigError(RuntimeError):
    pass


def _dev_secret_file() -> pathlib.Path:
    return _BACKEND_DIR / ".kinetic_dev_secret"


def _load_jwt_secret() -> str:
    value = os.environ.get("JWT_SECRET_KEY", "")
    if value and value not in _KNOWN_INSECURE and len(value) >= 32:
        return value
    if IS_PRODUCTION:
        raise InsecureConfigError(
            "JWT_SECRET_KEY must be set to a random value of at least 32 characters "
            "(e.g. `python -c \"import secrets; print(secrets.token_urlsafe(48))\"`)."
        )
    # Development: persist a generated secret so logins survive auto-reload. Several
    # processes (uvicorn workers) may start together: the first to create the file wins
    # and the others read its secret, so they all sign and accept the same tokens.
    path = _dev_secret_file()
    try:
        for _ in range(50):
            if path.exists():
                stored = path.read_text().strip()
                if len(stored) >= 32:
                    return stored
                time.sleep(0.02)      # another process is writing it
                continue
            generated = secrets.token_urlsafe(48)
            try:
                fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            except FileExistsError:
                continue
            with os.fdopen(fd, "w") as handle:
                handle.write(generated)
            print(f"[Config] JWT_SECRET_KEY not set — generated a development secret in {path.name}")
            return generated
        raise OSError("development secret file is empty")
    except OSError:
        print("[Config] JWT_SECRET_KEY not set — using an in-memory development secret")
        return secrets.token_urlsafe(48)


def _load_admin_password() -> str:
    value = os.environ.get("ADMIN_PASSWORD", "")
    if value and value not in _KNOWN_INSECURE and len(value) >= 12:
        return value
    if IS_PRODUCTION:
        raise InsecureConfigError(
            "ADMIN_PASSWORD must be set to a strong password (12+ characters) "
            "before the first start in production."
        )
    return ""  # empty → generated at bootstrap and printed once


def _split_csv(value: str) -> list:
    return [item.strip().rstrip("/") for item in value.split(",") if item.strip()]


JWT_SECRET_KEY = _load_jwt_secret()
JWT_ALGORITHM = "HS256"
JWT_TTL_HOURS = int(os.environ.get("JWT_TTL_HOURS", str(24 * 7)))

ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@kinetic.local")
ADMIN_PASSWORD = _load_admin_password()

BACKEND_PUBLIC_URL = os.environ.get("BACKEND_PUBLIC_URL", "http://localhost:8000").rstrip("/")

# Browser origins allowed to call the API (the web frontend, the desktop app in dev).
CORS_ORIGINS = _split_csv(
    os.environ.get(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173",
    )
)
if IS_PRODUCTION and any(o == "*" for o in CORS_ORIGINS):
    raise InsecureConfigError("CORS_ORIGINS must list explicit origins in production, not '*'.")

# How long a provider enrollment token stays valid.
ENROLLMENT_TOKEN_TTL_MINUTES = int(os.environ.get("ENROLLMENT_TOKEN_TTL_MINUTES", "60"))

# ---------------------------------------------------------------------------
# Session lifecycle (enforced by the background scheduler, services/scheduler.py)
# ---------------------------------------------------------------------------
def _int_env(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, str(default)))
    except ValueError:
        return default


# How often the scheduler runs, in seconds (API loop or worker). 0 disables the API loop
# (tests call it directly).
SCHEDULER_INTERVAL_SECONDS = _int_env("SCHEDULER_INTERVAL_SECONDS", 30)
# A machine is "online" if it sent a heartbeat this recently.
MACHINE_ONLINE_SECONDS = _int_env("MACHINE_ONLINE_SECONDS", 60)
# Fail sessions whose machine has been silent this long.
MACHINE_LOST_MINUTES = _int_env("MACHINE_LOST_MINUTES", 5)
# Fail sessions that haven't come up within this long of being dispatched.
PROVISIONING_TIMEOUT_MINUTES = _int_env("PROVISIONING_TIMEOUT_MINUTES", 30)
# After this long, idle sessions (GPU < IDLE_GPU_PERCENT) are stopped...
IDLE_CHECK_AFTER_HOURS = _int_env("IDLE_CHECK_AFTER_HOURS", 8)
IDLE_GPU_PERCENT = float(os.environ.get("IDLE_GPU_PERCENT", "5"))
# ...and every session is stopped after this hard cap.
MAX_SESSION_HOURS = _int_env("MAX_SESSION_HOURS", 48)

# ---------------------------------------------------------------------------
# Accounts
# ---------------------------------------------------------------------------
def _bool_env(name: str, default: bool) -> bool:
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "on")


# Let anyone create a renter account on the website. Those accounts can use Public
# providers' machines only. Turn off for invite-only clusters, where providers and admins
# add people in the desktop app instead.
ALLOW_SIGNUP = _bool_env("ALLOW_SIGNUP", True)
# Let anyone register as a provider in the desktop app (and then add their own people).
ALLOW_PROVIDER_SIGNUP = _bool_env("ALLOW_PROVIDER_SIGNUP", True)
# Quota new self-registered users start with (admins can raise it).
DEFAULT_QUOTA_VRAM_GB = float(os.environ.get("DEFAULT_QUOTA_VRAM_GB", "2"))
DEFAULT_QUOTA_CPU_CORES = _int_env("DEFAULT_QUOTA_CPU_CORES", 2)
DEFAULT_QUOTA_RAM_GB = _int_env("DEFAULT_QUOTA_RAM_GB", 4)

# Credits: renters spend credits per GB of GPU memory per hour; providers earn them when
# sessions run on their machines. Off by default (sessions are free and unlimited).
CREDITS_ENABLED = _bool_env("CREDITS_ENABLED", False)
CREDITS_STARTING_BALANCE = float(os.environ.get("CREDITS_STARTING_BALANCE", "20"))
CREDITS_SPEND_PER_VRAM_GB_HOUR = float(os.environ.get("CREDITS_SPEND_PER_VRAM_GB_HOUR", "1"))
CREDITS_EARN_PER_VRAM_GB_HOUR = float(os.environ.get("CREDITS_EARN_PER_VRAM_GB_HOUR", "1"))

# Rate limits ("<requests>/<seconds>"). Keyed by client IP; behind a reverse proxy
# set FORWARDED_ALLOW_IPS (read by uvicorn) so the real client IP is used.
RATE_LIMIT_LOGIN = os.environ.get("RATE_LIMIT_LOGIN", "10/300")
RATE_LIMIT_SIGNUP = os.environ.get("RATE_LIMIT_SIGNUP", "5/3600")
RATE_LIMIT_ENROLL = os.environ.get("RATE_LIMIT_ENROLL", "20/3600")

# ---------------------------------------------------------------------------
# Processes (see docs/ARCHITECTURE.md, "Processes")
# ---------------------------------------------------------------------------
# A single `uvicorn main:app` runs migrations and the scheduler itself, so one process is
# a complete server. docker compose splits them: a one-shot `migrate` job, the API
# (several uvicorn workers) and one `worker` running the scheduler. Both checks are
# guarded by PostgreSQL advisory locks, so running them in more than one place is safe.
RUN_MIGRATIONS_ON_STARTUP = _bool_env("RUN_MIGRATIONS_ON_STARTUP", True)
RUN_SCHEDULER_IN_API = _bool_env("RUN_SCHEDULER_IN_API", True)
# The worker touches this file after every pass; its healthcheck reads the age.
WORKER_HEARTBEAT_FILE = os.environ.get("WORKER_HEARTBEAT_FILE", "/tmp/kinetic-worker-heartbeat")

# Redis, for state shared by every API process (rate-limit counters). Empty → in-memory,
# which is only correct with a single API process.
REDIS_URL = os.environ.get("REDIS_URL", "").strip()

# ---------------------------------------------------------------------------
# Desktop app downloads
# ---------------------------------------------------------------------------
# Folder with built installers (electron-builder's output). Served publicly at /downloads
# so the website can offer them without an external releases page. docker compose mounts
# apps/desktop/release here; by hand it defaults to that folder in the repository.
DOWNLOADS_DIR = os.environ.get("DOWNLOADS_DIR", "").strip() or str(_BACKEND_DIR.parent / "desktop" / "release")
