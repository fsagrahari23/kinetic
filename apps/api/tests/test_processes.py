"""Running as several processes: Redis rate limits, cluster-wide locks, the worker and migrate commands."""
import threading

import fakeredis
import pytest

from kinetic_api import cli, maintenance, worker
from kinetic_api.api import guards
from kinetic_api.core import locks
from kinetic_api.core.database import IS_POSTGRES, engine
from kinetic_api.core.rate_limit import RedisSlidingWindowLimiter


@pytest.fixture
def redis_client():
    return fakeredis.FakeRedis(decode_responses=True)


def test_redis_limiter_allows_up_to_the_limit_then_reports_retry(redis_client):
    clock = {"now": 1000.0}
    limiter = RedisSlidingWindowLimiter(redis_client, "login", 3, 60, clock=lambda: clock["now"])
    assert [limiter.hit("1.2.3.4") for _ in range(3)] == [0, 0, 0]
    retry = limiter.hit("1.2.3.4")
    assert 1 <= retry <= 61
    assert limiter.hit("5.6.7.8") == 0            # other clients are counted separately

    clock["now"] += 61                            # the window slides past the first hits
    assert limiter.hit("1.2.3.4") == 0


def test_rejected_requests_do_not_extend_the_lockout(redis_client):
    clock = {"now": 0.0}
    limiter = RedisSlidingWindowLimiter(redis_client, "signup", 1, 10, clock=lambda: clock["now"])
    assert limiter.hit("ip") == 0
    for t in (1, 2, 3, 9):
        clock["now"] = t
        assert limiter.hit("ip") > 0
    clock["now"] = 10.5
    assert limiter.hit("ip") == 0


def test_two_api_processes_share_one_redis_count(redis_client):
    a = RedisSlidingWindowLimiter(redis_client, "enroll", 2, 60)
    b = RedisSlidingWindowLimiter(redis_client, "enroll", 2, 60)
    assert a.hit("ip") == 0 and b.hit("ip") == 0
    assert a.hit("ip") > 0 and b.hit("ip") > 0


def test_redis_outage_fails_open():
    class Down:
        def pipeline(self, **_):
            raise ConnectionError("redis is down")

    assert RedisSlidingWindowLimiter(Down(), "login", 1, 60).hit("ip") == 0


def test_limiter_uses_redis_only_when_configured(monkeypatch, redis_client):
    monkeypatch.setattr(guards.config, "REDIS_URL", "redis://example:6379/0")
    monkeypatch.setattr(guards, "get_redis", lambda: redis_client)
    assert isinstance(guards.make_limiter("x", 1, 1), RedisSlidingWindowLimiter)
    monkeypatch.setattr(guards.config, "REDIS_URL", "")
    assert not isinstance(guards.make_limiter("x", 1, 1), RedisSlidingWindowLimiter)


def test_scheduler_pass_runs_and_returns_counts(client):
    counts = maintenance.run_scheduler_once()
    assert counts is not None and "credits_settled" in counts


@pytest.mark.skipif(not IS_POSTGRES, reason="advisory locks need PostgreSQL")
def test_only_one_scheduler_pass_runs_at_a_time(client):
    with locks.try_lock(engine, locks.SCHEDULER) as got:
        assert got
        result = {}
        t = threading.Thread(target=lambda: result.update(r=maintenance.run_scheduler_once()))
        t.start()
        t.join(10)
        assert result["r"] is None                # another process held the lock: skipped
    assert maintenance.run_scheduler_once() is not None


@pytest.mark.skipif(not IS_POSTGRES, reason="advisory locks need PostgreSQL")
def test_concurrent_bootstraps_take_turns(client):
    errors = []

    def boot():
        try:
            maintenance.bootstrap()
        except Exception as exc:  # pragma: no cover - reported below
            errors.append(exc)

    threads = [threading.Thread(target=boot) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(30)
    assert errors == []


def test_worker_once_and_healthcheck(client, tmp_path, monkeypatch, capsys):
    beat = tmp_path / "beat"
    monkeypatch.setattr(worker.config, "WORKER_HEARTBEAT_FILE", str(beat))
    monkeypatch.setattr(worker.config, "RUN_MIGRATIONS_ON_STARTUP", False)
    assert worker.main(["--healthcheck"]) == 1     # no pass yet

    stop = threading.Event()
    t = threading.Thread(target=worker.run_forever, args=(3600, stop, beat))
    t.start()
    for _ in range(100):
        if beat.exists():
            break
        threading.Event().wait(0.05)
    stop.set()
    t.join(10)
    assert not t.is_alive()
    assert worker.main(["--healthcheck"]) == 0

    assert worker.main(["--once"]) == 0
    assert "credits_settled" in capsys.readouterr().out


def test_migrate_command_is_idempotent(client):
    assert cli.main(["migrate"]) == 0
    assert cli.main(["migrate"]) == 0


def test_processes_starting_together_agree_on_one_dev_secret(tmp_path, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor

    from kinetic_api.core import config

    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    monkeypatch.setattr(config, "_dev_secret_file", lambda: tmp_path / ".kinetic_dev_secret")
    with ThreadPoolExecutor(8) as pool:
        secrets_seen = set(pool.map(lambda _: config._load_jwt_secret(), range(16)))
    assert len(secrets_seen) == 1 and len(secrets_seen.pop()) >= 32


@pytest.mark.parametrize("url,expected", [
    ("postgres://u:p@h:5432/d", "postgresql+psycopg://u:p@h:5432/d"),
    ("postgresql://u:p@h/d", "postgresql+psycopg://u:p@h/d"),
    ("postgresql+psycopg2://u:p@h/d", "postgresql+psycopg2://u:p@h/d"),
    ("sqlite:///x.db", "sqlite:///x.db"),
])
def test_database_urls_use_the_installed_driver(url, expected):
    from kinetic_api.core.database import normalize_url
    assert normalize_url(url) == expected
