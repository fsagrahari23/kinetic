"""
Background worker: runs the scheduler (timeouts, idle and session limits, credits)
in its own process, so API processes only serve requests.

    python -m kinetic_api.worker                # run until stopped (SIGTERM / Ctrl-C)
    python -m kinetic_api.worker --once         # one pass, then exit
    python -m kinetic_api.worker --healthcheck  # exit 0 if a pass finished recently

Run one or more; an advisory lock lets only one pass run at a time. Give the API
RUN_SCHEDULER_IN_API=false when a worker is running (docker compose does).
"""
import argparse
import pathlib
import signal
import sys
import threading
import time

from .core import config
from .core.logging import configure_logging, get_logger
from .maintenance import bootstrap, run_scheduler_once

log = get_logger("worker")


def _beat(path: pathlib.Path) -> None:
    try:
        path.touch()
    except OSError:
        log.warning("Could not write the worker heartbeat file %s", path)


def run_forever(interval: int, stop: threading.Event, heartbeat: pathlib.Path) -> None:
    log.info("Worker started; scheduler pass every %ss", interval)
    while not stop.is_set():
        try:
            counts = run_scheduler_once()
            if counts is None:
                log.debug("Another worker holds the scheduler lock; skipping this pass")
            _beat(heartbeat)
        except Exception:
            log.exception("Scheduler pass failed")
        stop.wait(interval)
    log.info("Worker stopped")


def healthcheck(heartbeat: pathlib.Path, interval: int) -> int:
    try:
        age = time.time() - heartbeat.stat().st_mtime
    except OSError:
        print("no heartbeat yet", file=sys.stderr)
        return 1
    limit = max(3 * interval, 60)
    if age > limit:
        print(f"last pass {age:.0f}s ago (limit {limit}s)", file=sys.stderr)
        return 1
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="python -m kinetic_api.worker", description=__doc__.split("\n\n")[0])
    parser.add_argument("--once", action="store_true", help="run one scheduler pass and exit")
    parser.add_argument("--healthcheck", action="store_true", help="exit 0 if a pass finished recently")
    args = parser.parse_args(argv)

    heartbeat = pathlib.Path(config.WORKER_HEARTBEAT_FILE)
    interval = config.SCHEDULER_INTERVAL_SECONDS if config.SCHEDULER_INTERVAL_SECONDS > 0 else 30
    if args.healthcheck:
        return healthcheck(heartbeat, interval)

    configure_logging()
    if config.RUN_MIGRATIONS_ON_STARTUP:
        bootstrap()
    if args.once:
        print(run_scheduler_once())
        return 0

    stop = threading.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stop.set())
    run_forever(interval, stop, heartbeat)
    return 0


if __name__ == "__main__":
    sys.exit(main())
