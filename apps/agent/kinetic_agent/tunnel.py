"""Cloudflare quick tunnels: a public HTTPS URL per session, no port forwarding."""
import io
import os
import platform
import queue
import re
import shutil
import subprocess
import tarfile
import threading
import time

import requests

from . import log, settings
from .state import state

logger = log.get("tunnel")
_URL_RE = re.compile(r"https://[a-zA-Z0-9\-]+\.trycloudflare\.com")


def resolve_cloudflared() -> str:
    """cloudflared from PATH, else the official release binary in ~/.kinetic/bin."""
    on_path = shutil.which("cloudflared")
    if on_path:
        return on_path
    system = platform.system().lower()
    arch = "arm64" if platform.machine().lower() in ("arm64", "aarch64") else "amd64"
    bin_dir = os.path.join(os.path.expanduser("~"), ".kinetic", "bin")
    os.makedirs(bin_dir, exist_ok=True)
    binary = os.path.join(bin_dir, "cloudflared.exe" if system == "windows" else "cloudflared")
    if os.path.exists(binary):
        return binary

    base = "https://github.com/cloudflare/cloudflared/releases/latest/download"
    url = {"linux": f"{base}/cloudflared-linux-{arch}",
           "darwin": f"{base}/cloudflared-darwin-{arch}.tgz"}.get(system, f"{base}/cloudflared-windows-{arch}.exe")
    logger.info("cloudflared not on PATH; downloading %s (install it via your package manager to skip this)", url)
    resp = requests.get(url, timeout=120)
    resp.raise_for_status()
    data = resp.content
    if url.endswith(".tgz"):
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tf:
            member = next(m for m in tf.getmembers() if os.path.basename(m.name) == "cloudflared" and m.isfile())
            data = tf.extractfile(member).read()
    tmp = binary + ".part"
    with open(tmp, "wb") as fh:
        fh.write(data)
    if system != "windows":
        os.chmod(tmp, 0o755)
    os.replace(tmp, binary)
    return binary


def _open(port: int, token: str) -> str:
    old = state.pop_tunnel(token)
    if old is not None:
        stop_process(old)
    if settings.LOCAL_MODE:
        logger.info("Local mode: serving http://localhost:%s directly (no tunnel)", port)
        return f"http://localhost:{port}"

    proc = subprocess.Popen([resolve_cloudflared(), "tunnel", "--url", f"http://127.0.0.1:{port}"],
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                            encoding="utf-8", errors="replace")
    state.set_tunnel(token, proc)
    found: "queue.Queue[str]" = queue.Queue()

    def reader(stream):
        for line in stream:
            match = _URL_RE.search(line)
            if match:
                found.put(match.group(0))
                return

    for stream in (proc.stdout, proc.stderr):
        threading.Thread(target=reader, args=(stream,), daemon=True).start()
    try:
        url = found.get(timeout=30)
    except queue.Empty:
        state.pop_tunnel(token)
        stop_process(proc)
        raise RuntimeError("Cloudflare tunnel did not produce a URL within 30s")
    logger.info("Tunnel for port %s is up: %s", port, url)
    return url


def open_tunnel(port: int, token: str, attempts: int = 3) -> str:
    last = None
    for attempt in range(1, attempts + 1):
        try:
            return _open(port, token)
        except Exception as err:
            last = err
            logger.warning("Tunnel attempt %s/%s failed: %s", attempt, attempts, err)
            if attempt < attempts:
                time.sleep(5)
    raise RuntimeError(f"Cloudflare tunnel failed after {attempts} attempts: {last}")


def stop_process(proc) -> None:
    try:
        proc.terminate()
        proc.wait(timeout=5)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def close_tunnel(token: str) -> None:
    proc = state.pop_tunnel(token)
    if proc is not None:
        stop_process(proc)


def close_all() -> None:
    for proc in state.pop_all_tunnels():
        stop_process(proc)
