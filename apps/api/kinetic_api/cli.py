"""
Admin commands.

    python -m kinetic_api.cli migrate   # apply migrations and create the first admin, then exit

docker compose runs `migrate` once before the API and worker start. Its log shows
the generated admin password on the very first start (unless ADMIN_PASSWORD is set).
"""
import argparse
import sys

from .core.logging import configure_logging
from .maintenance import bootstrap


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="python -m kinetic_api.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("migrate", help="apply database migrations and create the first admin")
    args = parser.parse_args(argv)

    configure_logging()
    if args.command == "migrate":
        bootstrap()
    return 0


if __name__ == "__main__":
    sys.exit(main())
