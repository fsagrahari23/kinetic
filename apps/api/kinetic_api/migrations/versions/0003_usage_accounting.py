"""Usage accounting: when each session started running and when it ended.

- adds jobs.running_at and jobs.ended_at
- backfills ended_at for finished sessions from status_changed_at
- backfills running_at from started_at for sessions that got a Jupyter URL
  (they reached "running"); others never ran and count as zero usage
- indexes for the history and usage queries

Revision ID: 0003_usage_accounting
Revises: 0002_job_state_machine
"""
from alembic import op
import sqlalchemy as sa

revision = "0003_usage_accounting"
down_revision = "0002_job_state_machine"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("jobs") as batch:
        batch.add_column(sa.Column("running_at", sa.DateTime(), nullable=True))
        batch.add_column(sa.Column("ended_at", sa.DateTime(), nullable=True))

    op.execute("UPDATE jobs SET ended_at = status_changed_at "
               "WHERE status IN ('stopped', 'failed') AND ended_at IS NULL")
    op.execute("UPDATE jobs SET running_at = started_at "
               "WHERE jupyter_url IS NOT NULL AND running_at IS NULL")

    op.create_index("ix_jobs_user_id", "jobs", ["user_id"])
    op.create_index("ix_jobs_machine_id", "jobs", ["machine_id"])
    op.create_index("ix_jobs_ended_at", "jobs", ["ended_at"])


def downgrade():
    op.drop_index("ix_jobs_ended_at", table_name="jobs")
    op.drop_index("ix_jobs_machine_id", table_name="jobs")
    op.drop_index("ix_jobs_user_id", table_name="jobs")
    with op.batch_alter_table("jobs") as batch:
        batch.drop_column("ended_at")
        batch.drop_column("running_at")
