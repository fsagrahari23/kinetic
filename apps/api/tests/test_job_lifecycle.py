"""Unit tests for the job state machine (no database, no HTTP)."""
import datetime

import pytest

from kinetic_api.core.exceptions import InvalidTransitionError
from kinetic_api.models import Job, JobStatus as S
from kinetic_api.services.job_lifecycle import TRANSITIONS, JobLifecycle, can_transition, parse_status

NOW = datetime.datetime(2026, 1, 1, 12, 0, 0)


def make_job(status):
    return Job(id=1, status=status.value if isinstance(status, S) else status)


@pytest.fixture
def lifecycle():
    return JobLifecycle(clock=lambda: NOW)


def test_every_status_has_a_transition_row():
    assert set(TRANSITIONS) == set(S)


def test_terminal_states_are_final():
    for terminal in (S.STOPPED, S.FAILED):
        assert all(not can_transition(terminal, target) for target in S)


@pytest.mark.parametrize("legacy,expected", [("assigned", S.PROVISIONING), ("done", S.RUNNING), ("error", S.FAILED)])
def test_legacy_statuses_are_understood(legacy, expected):
    assert parse_status(legacy) == expected


def test_happy_path(lifecycle):
    job = make_job(S.PENDING)
    for target in (S.PROVISIONING, S.RUNNING, S.STOPPING, S.STOPPED):
        assert lifecycle.transition(job, target) is True
    assert job.status == "stopped" and job.status_changed_at == NOW


def test_same_state_is_a_no_op(lifecycle):
    job = make_job(S.RUNNING)
    assert lifecycle.transition(job, S.RUNNING) is False


def test_illegal_transition_raises(lifecycle):
    job = make_job(S.STOPPING)
    with pytest.raises(InvalidTransitionError):
        lifecycle.transition(job, S.RUNNING)
    assert job.status == "stopping"


def test_failure_records_reason(lifecycle):
    job = make_job(S.PROVISIONING)
    lifecycle.transition(job, S.FAILED, error="Docker not running")
    assert job.error_message == "Docker not running"


@pytest.mark.parametrize("start,expected", [
    (S.PENDING, S.STOPPED),        # never reached a machine: nothing to tear down
    (S.PROVISIONING, S.STOPPING),  # agent must stop it
    (S.RUNNING, S.STOPPING),
    (S.STOPPED, S.STOPPED),        # already over: unchanged
])
def test_request_stop(lifecycle, start, expected):
    job = make_job(start)
    lifecycle.request_stop(job)
    assert job.status == expected.value


def test_running_and_end_times_are_recorded(lifecycle):
    job = make_job(S.PROVISIONING)
    lifecycle.transition(job, S.RUNNING)
    assert job.running_at == NOW and job.ended_at is None
    lifecycle.transition(job, S.STOPPING)
    assert job.ended_at is None            # still holding the GPU until the agent stops it
    lifecycle.transition(job, S.STOPPED)
    assert job.running_at == NOW and job.ended_at == NOW


def test_session_that_never_ran_has_no_running_time(lifecycle):
    job = make_job(S.PROVISIONING)
    lifecycle.transition(job, S.FAILED, error="no GPU")
    assert job.running_at is None and job.ended_at == NOW
