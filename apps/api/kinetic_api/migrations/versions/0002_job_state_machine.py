"""Explicit job state machine and one-active-session-per-user constraint.

- statuses: assigned -> provisioning, done -> running, error -> failed
- error text that old versions stored in jupyter_url moves to error_message
- adds jobs.status_changed_at (backfilled from started_at) and an index on status
- closes duplicate active sessions (keeps each user's newest), then adds a
  partial unique index so the database itself enforces one active session

Revision ID: 0002_job_state_machine
Revises: 0001_baseline
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_job_state_machine"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None

ACTIVE = "('pending', 'provisioning', 'running')"


def upgrade():
    with op.batch_alter_table("jobs") as batch:
        batch.add_column(sa.Column("status_changed_at", sa.DateTime(), nullable=True))

    op.execute("UPDATE jobs SET error_message = jupyter_url, jupyter_url = NULL "
               "WHERE status = 'error' AND error_message IS NULL")
    op.execute("UPDATE jobs SET status = 'provisioning' WHERE status = 'assigned'")
    op.execute("UPDATE jobs SET status = 'running' WHERE status = 'done'")
    op.execute("UPDATE jobs SET status = 'failed' WHERE status = 'error'")
    op.execute("UPDATE jobs SET status = 'pending' WHERE status IS NULL")
    op.execute("UPDATE jobs SET status_changed_at = started_at WHERE status_changed_at IS NULL")

    op.execute(
        "UPDATE jobs SET status = 'failed', "
        "error_message = 'Closed during upgrade: user had more than one active session' "
        f"WHERE status IN {ACTIVE} AND user_id IS NOT NULL AND id NOT IN ("
        f"  SELECT keep_id FROM (SELECT MAX(id) AS keep_id FROM jobs "
        f"  WHERE status IN {ACTIVE} AND user_id IS NOT NULL GROUP BY user_id) AS newest)"
    )

    op.create_index("ix_jobs_status", "jobs", ["status"])
    op.create_index(
        "uq_jobs_one_active_per_user", "jobs", ["user_id"], unique=True,
        postgresql_where=sa.text(f"status IN {ACTIVE}"),
        sqlite_where=sa.text(f"status IN {ACTIVE}"),
    )


def downgrade():
    op.drop_index("uq_jobs_one_active_per_user", table_name="jobs")
    op.drop_index("ix_jobs_status", table_name="jobs")
    op.execute("UPDATE jobs SET status = 'done' WHERE status = 'running'")
    op.execute("UPDATE jobs SET status = 'assigned' WHERE status = 'provisioning'")
    op.execute("UPDATE jobs SET status = 'error' WHERE status = 'failed'")
    with op.batch_alter_table("jobs") as batch:
        batch.drop_column("status_changed_at")
