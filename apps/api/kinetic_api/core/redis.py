"""Shared Redis client (optional). None when REDIS_URL is empty."""
import functools
from typing import Optional

from . import config


@functools.lru_cache(maxsize=1)
def get_redis() -> Optional["redis.Redis"]:  # noqa: F821
    if not config.REDIS_URL:
        return None
    import redis  # imported lazily: only needed when Redis is configured

    return redis.Redis.from_url(config.REDIS_URL, socket_timeout=2, socket_connect_timeout=2,
                                health_check_interval=30, decode_responses=True)
