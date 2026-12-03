"""Credits: an append-only ledger and per-session settlement.

- credit_entries table with unique indexes so a session is charged/paid once
  and each user gets one welcome grant
- jobs.settled_at; sessions that already ended are marked settled so turning
  credits on later never charges past usage

Revision ID: 0004_credits
Revises: 0003_usage_accounting
"""
from alembic import op
import sqlalchemy as sa

revision = "0004_credits"
down_revision = "0003_usage_accounting"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "credit_entries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.String(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("amount", sa.Float(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("job_id", sa.Integer(), sa.ForeignKey("jobs.id"), nullable=True),
        sa.Column("note", sa.String(), nullable=True),
        sa.Column("created_by", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_credit_entries_id", "credit_entries", ["id"])
    op.create_index("ix_credit_entries_user_id", "credit_entries", ["user_id"])
    op.create_index("uq_credit_entries_job_kind", "credit_entries", ["job_id", "kind"], unique=True,
                    postgresql_where=sa.text("job_id IS NOT NULL"), sqlite_where=sa.text("job_id IS NOT NULL"))
    op.create_index("uq_credit_entries_welcome", "credit_entries", ["user_id"], unique=True,
                    postgresql_where=sa.text("kind = 'welcome'"), sqlite_where=sa.text("kind = 'welcome'"))

    with op.batch_alter_table("jobs") as batch:
        batch.add_column(sa.Column("settled_at", sa.DateTime(), nullable=True))
    op.execute("UPDATE jobs SET settled_at = ended_at WHERE ended_at IS NOT NULL")


def downgrade():
    with op.batch_alter_table("jobs") as batch:
        batch.drop_column("settled_at")
    op.drop_index("uq_credit_entries_welcome", table_name="credit_entries")
    op.drop_index("uq_credit_entries_job_kind", table_name="credit_entries")
    op.drop_index("ix_credit_entries_user_id", table_name="credit_entries")
    op.drop_index("ix_credit_entries_id", table_name="credit_entries")
    op.drop_table("credit_entries")
