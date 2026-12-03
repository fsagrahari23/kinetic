from typing import List, Optional

from .common import DTO


class InstallerView(DTO):
    name: str
    platform: str            # windows | linux | macos
    label: str
    version: Optional[str] = None
    size_bytes: int
    sha256: str
    url: str                 # absolute download URL
    updated_at: str


class DownloadsResponse(DTO):
    """Desktop app installers this server offers. Empty when none have been built."""
    installers: List[InstallerView]
