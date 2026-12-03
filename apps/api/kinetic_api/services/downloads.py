"""
Desktop app installers offered for download.

Lists electron-builder's output folder and serves files from it. Only known
installer types are listed, and only plain file names directly inside the folder
can be fetched, so nothing else on the server is reachable through this.
"""
import hashlib
import pathlib
import re
import threading
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

# (suffix, platform, label). Order is the display order.
INSTALLER_TYPES: List[Tuple[str, str, str]] = [
    (".exe", "windows", "Windows installer (.exe)"),
    (".AppImage", "linux", "Linux AppImage (any distribution)"),
    (".deb", "linux", "Debian / Ubuntu package (.deb)"),
    (".tar.gz", "linux", "Linux archive (.tar.gz)"),
    (".dmg", "macos", "macOS disk image (.dmg), manage-only"),
]
# Served (for electron-updater) but not listed.
SUPPORT_SUFFIXES = (".blockmap", ".yml")

_SAFE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._ +-]{0,199}$")
_VERSION = re.compile(r"(\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)(?:\.?\d+)?)?)")


@dataclass(frozen=True)
class Installer:
    name: str
    platform: str
    label: str
    version: Optional[str]
    size_bytes: int
    sha256: str
    modified: float


class DownloadCatalog:
    def __init__(self, directory: str):
        self.directory = pathlib.Path(directory)
        self._hashes: Dict[Tuple[str, int, float], str] = {}
        self._lock = threading.Lock()

    def installers(self) -> List[Installer]:
        if not self.directory.is_dir():
            return []
        found = []
        for path in self.directory.iterdir():
            kind = _kind(path.name)
            if kind is None or not path.is_file() or not _SAFE_NAME.match(path.name):
                continue
            stat = path.stat()
            platform, label, order = kind
            found.append((order, -stat.st_mtime, Installer(
                name=path.name, platform=platform, label=label, version=_version(path.name),
                size_bytes=stat.st_size, sha256=self._sha256(path, stat.st_size, stat.st_mtime),
                modified=stat.st_mtime,
            )))
        return [item for _, _, item in sorted(found, key=lambda t: (t[0], t[1]))]

    def path_for(self, name: str) -> Optional[pathlib.Path]:
        """The file to serve for `name`, or None if it isn't an offered file."""
        if not _SAFE_NAME.match(name) or (_kind(name) is None and not name.endswith(SUPPORT_SUFFIXES)):
            return None
        path = (self.directory / name)
        try:
            resolved = path.resolve(strict=True)
        except (OSError, RuntimeError):
            return None
        if resolved.parent != self.directory.resolve() or not resolved.is_file():
            return None
        return resolved

    def _sha256(self, path: pathlib.Path, size: int, mtime: float) -> str:
        key = (path.name, size, mtime)
        with self._lock:
            cached = self._hashes.get(key)
        if cached:
            return cached
        digest = hashlib.sha256()
        with path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(1 << 20), b""):
                digest.update(chunk)
        value = digest.hexdigest()
        with self._lock:
            self._hashes[key] = value
        return value


def _kind(name: str) -> Optional[Tuple[str, str, int]]:
    for order, (suffix, platform, label) in enumerate(INSTALLER_TYPES):
        if name.endswith(suffix):
            return platform, label, order
    return None


def _version(name: str) -> Optional[str]:
    match = _VERSION.search(name)
    return match.group(1) if match else None
