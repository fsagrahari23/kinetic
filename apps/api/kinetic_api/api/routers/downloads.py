"""Public downloads of the desktop app (no sign-in needed)."""
import datetime
import urllib.parse

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse

from ...core import config
from ...core.exceptions import NotFoundError
from ...dto.downloads import DownloadsResponse, InstallerView
from ...services.downloads import DownloadCatalog
from ..deps import get_download_catalog

router = APIRouter(prefix="/downloads", tags=["downloads"])


@router.get("", response_model=DownloadsResponse)
def list_downloads(catalog: DownloadCatalog = Depends(get_download_catalog)):
    """Desktop app installers for Windows and Linux (and macOS, manage-only), with SHA-256 checksums."""
    return DownloadsResponse(installers=[
        InstallerView(
            name=i.name, platform=i.platform, label=i.label, version=i.version, size_bytes=i.size_bytes,
            sha256=i.sha256, url=f"{config.BACKEND_PUBLIC_URL}/downloads/{urllib.parse.quote(i.name)}",
            updated_at=datetime.datetime.fromtimestamp(i.modified, datetime.timezone.utc)
            .replace(tzinfo=None).isoformat() + "Z",
        )
        for i in catalog.installers()
    ])


@router.get("/{name}", response_class=FileResponse,
            responses={200: {"content": {"application/octet-stream": {}}}})
def download(name: str, catalog: DownloadCatalog = Depends(get_download_catalog)):
    """One installer file (or an auto-update manifest next to it)."""
    path = catalog.path_for(name)
    if path is None:
        raise NotFoundError("No such download")
    media = "text/yaml" if name.endswith(".yml") else "application/octet-stream"
    return FileResponse(path, media_type=media, filename=name,
                        headers={"Cache-Control": "public, max-age=300"})
