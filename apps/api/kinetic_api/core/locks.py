"""
Cluster-wide locks on PostgreSQL advisory locks, so work that must happen once
(migrations, admin bootstrap, a scheduler pass) stays correct when several API
processes, replicas or workers run at the same time.

On SQLite (tests, single-process use) there is only one process, so the locks
are no-ops that always succeed.
"""
import contextlib
import zlib
from typing import Iterator

from sqlalchemy import text
from sqlalchemy.engine import Connection, Engine

# Fixed lock names. The key is a stable 32-bit number derived from the name.
MIGRATIONS = "kinetic:migrations"
SCHEDULER = "kinetic:scheduler"


def lock_key(name: str) -> int:
    return zlib.crc32(name.encode())


def _is_postgres(bind) -> bool:
    return bind.dialect.name == "postgresql"


def lock_in_transaction(connection: Connection, name: str) -> None:
    """Block until the lock is free; it is released when the connection's transaction ends."""
    if _is_postgres(connection):
        connection.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": lock_key(name)})


@contextlib.contextmanager
def try_lock(engine: Engine, name: str) -> Iterator[bool]:
    """Yield True if this process got the lock (held for the block), False if another has it.

    Uses its own connection, so the work inside can commit as often as it likes.
    """
    if not _is_postgres(engine):
        yield True
        return
    with engine.connect() as connection:
        got = bool(connection.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": lock_key(name)}).scalar())
        connection.commit()
        try:
            yield got
        finally:
            if got:
                connection.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": lock_key(name)})
                connection.commit()
