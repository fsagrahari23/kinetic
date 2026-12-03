"""Logging to stdout (the desktop app streams it into its log panel)."""
import logging
import os
import sys

_configured = False


def configure() -> None:
    global _configured
    if _configured:
        return
    _configured = True
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)-7s %(name)s: %(message)s", "%H:%M:%S"))
    root = logging.getLogger("kinetic_agent")
    root.setLevel(os.environ.get("LOG_LEVEL", "INFO").upper())
    root.addHandler(handler)
    root.propagate = False
    logging.getLogger("werkzeug").setLevel(logging.ERROR)


def get(name: str) -> logging.Logger:
    return logging.getLogger(f"kinetic_agent.{name}")
