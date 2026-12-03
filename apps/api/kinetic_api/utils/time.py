import datetime


def utcnow() -> datetime.datetime:
    """Current UTC time as a naive datetime (the database stores naive UTC)."""
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)


def isoformat_utc(value):
    """ISO-8601 with a trailing Z, or None."""
    return value.isoformat() + "Z" if value else None
