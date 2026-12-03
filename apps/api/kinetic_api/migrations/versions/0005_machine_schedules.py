"""Provider availability schedules: machines.schedule (JSON, NULL = always shared).

Revision ID: 0005_machine_schedules
Revises: 0004_credits
"""
from alembic import op
import sqlalchemy as sa

revision = "0005_machine_schedules"
down_revision = "0004_credits"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("machines") as batch:
        batch.add_column(sa.Column("schedule", sa.JSON(), nullable=True))


def downgrade():
    with op.batch_alter_table("machines") as batch:
        batch.drop_column("schedule")
