from fastapi import APIRouter
from fastapi.responses import PlainTextResponse, Response

from ...core import config
from ...core.exceptions import NotFoundError
from ...services import install_scripts

router = APIRouter(tags=["install"])


@router.get("/install-script", response_class=PlainTextResponse)
def install_script_linux():
    """Public Linux installer. Contains no secrets."""
    return install_scripts.linux_script(config.BACKEND_PUBLIC_URL)


@router.get("/install-script-windows", response_class=PlainTextResponse)
def install_script_windows():
    """Public Windows installer. Contains no secrets."""
    return install_scripts.windows_script(config.BACKEND_PUBLIC_URL)


@router.get("/static/agent.tar.gz", response_class=Response)
def agent_bundle():
    """The host agent package, unpacked by the install scripts."""
    return Response(install_scripts.agent_bundle(), media_type="application/gzip",
                    headers={"Content-Disposition": 'attachment; filename="kinetic-agent.tar.gz"'})


@router.get("/static/{name}", response_class=PlainTextResponse)
def static_file(name: str):
    try:
        return install_scripts.read_static(name)
    except FileNotFoundError:
        raise NotFoundError(f"{name} not found on server")
