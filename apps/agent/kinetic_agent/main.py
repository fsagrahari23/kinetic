"""Agent entry point: `python agent.py [--enroll TOKEN] [--reconfigure] [--yes]`."""
import sys
import threading

from . import credentials, log, provider_config, sessions, settings
from .api import create_app
from .heartbeat import Heartbeat
from .watchdog import Watchdog

logger = log.get("main")


def main() -> None:
    log.configure()
    provider_config.load_or_prompt(
        reconfigure="--reconfigure" in sys.argv or "-r" in sys.argv,
        non_interactive=settings.HEADLESS or "--yes" in sys.argv or "-y" in sys.argv,
    )
    identity = credentials.Identity()
    backend = credentials.BackendClient(identity)
    secret = credentials.load_or_create_agent_secret()

    if not identity.enrolled:
        token = credentials.enrollment_token_from_args()
        if token:
            try:
                backend.enroll(token)
            except Exception as err:
                logger.error("%s", err)
        if not identity.enrolled:
            logger.warning("This machine is not enrolled. Create an enrollment token on the 'Host a Node' "
                           "page, then restart with KINETIC_ENROLL_TOKEN=<token> or enroll from the desktop app.")

    threading.Thread(target=sessions.prefetch_image, daemon=True, name="prefetch").start()
    threading.Thread(target=Watchdog(backend).run_forever, daemon=True, name="watchdog").start()
    threading.Thread(target=Heartbeat(identity, backend).run_forever, daemon=True, name="heartbeat").start()

    logger.info("Local control API on http://%s:%s (secret in %s)",
                settings.AGENT_BIND_HOST, settings.AGENT_PORT, settings.AGENT_SECRET_FILE)
    create_app(identity, backend, secret).run(host=settings.AGENT_BIND_HOST, port=settings.AGENT_PORT)


if __name__ == "__main__":
    main()
