"""
Installer scripts served to GPU providers.

They are public and must never contain secrets: the provider supplies their own
one-time enrollment token (and, optionally, their own Tailscale key) via
environment variables when running them.
"""
import functools
import io
import pathlib
import tarfile

_REPO_ROOT = pathlib.Path(__file__).resolve().parents[4]   # apps/api/kinetic_api/services -> repo
AGENT_DIR = _REPO_ROOT / "apps" / "agent"

STATIC_FILES = {
    "sitecustomize.py": AGENT_DIR / "gpushare_mount" / "sitecustomize.py",
    "Dockerfile": _REPO_ROOT / "images" / "jupyter" / "Dockerfile",
}

# What a provider needs to run the agent (no tests, configs or secrets).
_BUNDLE_GLOBS = ["agent.py", "requirements.txt", "kinetic_agent/*.py", "gpushare_mount/sitecustomize.py"]


@functools.lru_cache(maxsize=1)
def agent_bundle() -> bytes:
    """The host agent as a .tar.gz (built once per process)."""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        for pattern in _BUNDLE_GLOBS:
            for path in sorted(AGENT_DIR.glob(pattern)):
                info = tar.gettarinfo(str(path), arcname=str(path.relative_to(AGENT_DIR)))
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                info.mtime = 0
                with open(path, "rb") as fh:
                    tar.addfile(info, fh)
    return buffer.getvalue()


def linux_script(BACKEND_PUBLIC_URL: str) -> str:
    return f"""#!/bin/bash
# Kinetic GPU Cluster — Host Agent Installer (Linux)
set -euo pipefail

if [ -z "${{KINETIC_ENROLL_TOKEN:-}}" ] && [ ! -f "$HOME/kinetic-agent/machine_key.txt" ]; then
    echo "KINETIC_ENROLL_TOKEN is not set."
    echo "Create one at the Kinetic web app (Host a Node page), then run:"
    echo "  curl -sSL {BACKEND_PUBLIC_URL}/install-script | KINETIC_ENROLL_TOKEN=<token> bash"
    exit 1
fi

if [ -n "${{TAILSCALE_AUTHKEY:-}}" ]; then
    echo "[optional] Joining Tailscale with your own auth key..."
    if ! command -v tailscale &> /dev/null; then
        curl -fsSL https://tailscale.com/install.sh | sh
    fi
    sudo tailscale up --auth-key="$TAILSCALE_AUTHKEY"
fi

echo "[1/3] Downloading agent..."
mkdir -p "$HOME/kinetic-agent"
curl -fsSL {BACKEND_PUBLIC_URL}/static/agent.tar.gz | tar -xz -C "$HOME/kinetic-agent"

echo "[2/3] Installing Python dependencies..."
python3 -m pip install --user --quiet -r "$HOME/kinetic-agent/requirements.txt"

echo "[3/3] Starting agent..."
cd "$HOME/kinetic-agent"
BACKEND_URL="{BACKEND_PUBLIC_URL}/heartbeat" KINETIC_ENROLL_TOKEN="${{KINETIC_ENROLL_TOKEN:-}}" exec python3 agent.py
"""


def windows_script(BACKEND_PUBLIC_URL: str) -> str:
    return f"""# Kinetic GPU Cluster — Host Agent Installer (Windows)
# Usage:  $env:KINETIC_ENROLL_TOKEN='ket_...'; irm {BACKEND_PUBLIC_URL}/install-script-windows | iex
$ErrorActionPreference = "Stop"
Write-Host "Kinetic GPU Cluster - Windows Setup" -ForegroundColor Cyan
$AgentDir = Join-Path $env:USERPROFILE "kinetic-agent"

if (-not $env:KINETIC_ENROLL_TOKEN -and -not (Test-Path (Join-Path $AgentDir "machine_key.txt"))) {{
    Write-Host "KINETIC_ENROLL_TOKEN is not set. Create one on the 'Host a Node' page, then run:" -ForegroundColor Yellow
    Write-Host "  `$env:KINETIC_ENROLL_TOKEN='<token>'; irm {BACKEND_PUBLIC_URL}/install-script-windows | iex"
    return
}}

if ($env:TAILSCALE_AUTHKEY) {{
    $tsExe = "C:\\Program Files\\Tailscale\\tailscale.exe"
    if (-not (Get-Command tailscale -ErrorAction SilentlyContinue) -and -not (Test-Path $tsExe)) {{
        winget install tailscale.tailscale -e --silent --accept-source-agreements --accept-package-agreements
        Start-Sleep -Seconds 10
    }}
    if (Get-Command tailscale -ErrorAction SilentlyContinue) {{ $TS_PATH = "tailscale" }} else {{ $TS_PATH = $tsExe }}
    & $TS_PATH up --auth-key=$env:TAILSCALE_AUTHKEY
}}

New-Item -ItemType Directory -Force -Path $AgentDir | Out-Null
$Bundle = Join-Path $env:TEMP "kinetic-agent.tar.gz"
Invoke-WebRequest -Uri "{BACKEND_PUBLIC_URL}/static/agent.tar.gz" -OutFile $Bundle
tar -xzf $Bundle -C $AgentDir
python -m pip install --user --quiet -r (Join-Path $AgentDir "requirements.txt")
$env:BACKEND_URL = "{BACKEND_PUBLIC_URL}/heartbeat"
Set-Location $AgentDir
python agent.py
"""


def read_static(name: str) -> str:
    path = STATIC_FILES.get(name)
    if path is None or not path.exists():
        raise FileNotFoundError(name)
    return path.read_text()
