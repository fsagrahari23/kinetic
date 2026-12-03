"""
Sliding-window rate limiters, all with the same interface: hit(key) -> 0 if
allowed, else seconds until the client may retry.

SlidingWindowLimiter       in-memory; correct for a single API process only.
RedisSlidingWindowLimiter  shared by every API process and server (REDIS_URL set).
"""
import threading
import time
import uuid
from collections import defaultdict, deque
from typing import Deque, Dict, Tuple

from .logging import get_logger

log = get_logger("rate_limit")


def parse_rule(rule: str) -> Tuple[int, int]:
    """'10/300' -> (10 requests, 300 seconds)."""
    count, _, seconds = rule.partition("/")
    return max(1, int(count)), max(1, int(seconds or 60))


class SlidingWindowLimiter:
    def __init__(self, limit: int, window_seconds: int, clock=time.monotonic):
        self.limit = limit
        self.window = window_seconds
        self.clock = clock
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str) -> int:
        """Record a request. Returns 0 if allowed, else seconds until retry."""
        now = self.clock()
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                return max(1, int(hits[0] + self.window - now) + 1)
            hits.append(now)
            if len(self._hits) > 50_000:   # bound memory under abuse
                self._prune(now)
            return 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def _prune(self, now: float) -> None:
        for key in [k for k, v in self._hits.items() if not v or v[-1] <= now - self.window]:
            del self._hits[key]


class RedisSlidingWindowLimiter:
    """One sorted set per (limiter, client) holding request timestamps.

    Each hit trims old entries, adds itself and counts in one MULTI/EXEC, then
    takes itself back out if it went over the limit, so rejected requests don't
    extend the lockout. If Redis is unreachable, requests are allowed (and
    logged): a cache outage must not lock everyone out of signing in.
    """

    def __init__(self, client, name: str, limit: int, window_seconds: int, clock=time.time):
        self.client = client
        self.prefix = f"kinetic:ratelimit:{name}:"
        self.limit = limit
        self.window = window_seconds
        self.clock = clock

    def hit(self, key: str) -> int:
        now = self.clock()
        redis_key = self.prefix + key
        member = f"{now:.6f}:{uuid.uuid4().hex[:8]}"
        try:
            pipe = self.client.pipeline(transaction=True)
            pipe.zremrangebyscore(redis_key, 0, now - self.window)
            pipe.zadd(redis_key, {member: now})
            pipe.zcard(redis_key)
            pipe.zrange(redis_key, 0, 0, withscores=True)
            pipe.expire(redis_key, self.window + 1)
            _, _, count, oldest, _ = pipe.execute()
            if count <= self.limit:
                return 0
            self.client.zrem(redis_key, member)
            first = oldest[0][1] if oldest else now
            return max(1, int(first + self.window - now) + 1)
        except Exception as exc:  # redis.RedisError, connection errors
            log.warning("Rate limiter unavailable (%s); allowing the request", exc)
            return 0

    def reset(self) -> None:
        try:
            for redis_key in self.client.scan_iter(self.prefix + "*"):
                self.client.delete(redis_key)
        except Exception as exc:
            log.warning("Could not reset rate limiter: %s", exc)
