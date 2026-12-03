"""
Agent settings, read once from the environment (and an optional .env file
next to agent.py). Everything else imports from here.
"""
import os

# Folder containing agent.py, kinetic_agent/ and gpushare_mount/
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _load_env_file(path: str) -> None:
    if not os.path.exists(path):
        return
    try:
        with open(path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                key, value = key.strip(), value.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = value
    except OSError:
        pass


_load_env_file(os.path.join(BASE_DIR, ".env"))

# Writable folder for this machine's config and credentials. The desktop app
# points it at the OS user-data folder.
DATA_DIR = os.path.abspath(os.environ.get("KINETIC_AGENT_DATA_DIR") or BASE_DIR)
os.makedirs(DATA_DIR, exist_ok=True)

MACHINE_ID_FILE = os.path.join(DATA_DIR, "machine_id.txt")
CONFIG_FILE = os.path.join(DATA_DIR, "host_config.json")
MACHINE_KEY_FILE = os.path.join(DATA_DIR, "machine_key.txt")
AGENT_SECRET_FILE = os.path.join(DATA_DIR, "agent_secret.txt")
SITECUSTOMIZE_DIR = os.path.join(BASE_DIR, "gpushare_mount")

_backend_url = os.environ.get("BACKEND_URL", "http://localhost:8000").rstrip("/")
if _backend_url.endswith("/heartbeat"):
    _backend_url = _backend_url[: -len("/heartbeat")]
BACKEND_BASE = _backend_url

_backend_host = BACKEND_BASE.split("://", 1)[-1].split("/", 1)[0].split(":", 1)[0]
# Local mode: the backend runs on this machine, so sessions are served on
# http://localhost:<port> instead of through a Cloudflare tunnel.
LOCAL_MODE = (os.environ.get("KINETIC_LOCAL_MODE", "").lower() in ("1", "true", "yes")
              or _backend_host in ("localhost", "127.0.0.1"))

# Local control API for the desktop app. Loopback only unless overridden.
AGENT_BIND_HOST = os.environ.get("AGENT_BIND_HOST", "127.0.0.1")
AGENT_PORT = int(os.environ.get("AGENT_PORT", "9000"))

DOCKER_IMAGE = os.environ.get("DOCKER_IMAGE", "quay.io/jupyter/pytorch-notebook:cuda12-python-3.11.8")
# Which NVIDIA GPU this agent shares (index as listed by nvidia-smi).
GPU_INDEX = int(os.environ.get("KINETIC_GPU_INDEX", "0"))

HEARTBEAT_SECONDS = float(os.environ.get("HEARTBEAT_SECONDS", "3"))
WATCHDOG_SECONDS = float(os.environ.get("WATCHDOG_SECONDS", "3"))
MAX_GPU_TEMP_C = float(os.environ.get("MAX_GPU_TEMP_C", "88"))
MAX_HOST_RAM_PCT = float(os.environ.get("MAX_HOST_RAM_PCT", "96"))

HEADLESS = os.environ.get("HEADLESS") == "1"
