"""Baseline: schema as of the security release (before Alembic).

Existing databases created by the old create_all + ALTER code are patched and
stamped at this revision by kinetic_api.db_migrate instead of running it.

Revision ID: 0001_baseline
Revises:
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_baseline"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("password_hash", sa.String(), nullable=False),
        sa.Column("is_admin", sa.Boolean(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=True),
        sa.Column("max_vram_gb", sa.Float(), nullable=True),
        sa.Column("max_cpu_cores", sa.Integer(), nullable=True),
        sa.Column("max_ram_gb", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_users_id", "users", ["id"])
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "machines",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("tailscale_ip", sa.String(), nullable=True),
        sa.Column("vram_total_mb", sa.Float(), nullable=True),
        sa.Column("vram_free_mb", sa.Float(), nullable=True),
        sa.Column("cpus", sa.Integer(), nullable=True),
        sa.Column("shared_ram_gb", sa.Float(), nullable=True),
        sa.Column("status", sa.String(), nullable=True),
        sa.Column("last_heartbeat", sa.DateTime(), nullable=True),
        sa.Column("gpu_utilization_percent", sa.Float(), nullable=True),
        sa.Column("owner_id", sa.String(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("api_key_hash", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_machines_id", "machines", ["id"])
    op.create_index("ix_machines_tailscale_ip", "machines", ["tailscale_ip"])
    op.create_index("ix_machines_owner_id", "machines", ["owner_id"])
    op.create_index("ix_machines_api_key_hash", "machines", ["api_key_hash"], unique=True)

    op.create_table(
        "jobs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("machine_id", sa.String(), sa.ForeignKey("machines.id"), nullable=True),
        sa.Column("user_id", sa.String(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("vram_required", sa.Float(), nullable=True),
        sa.Column("cpus_required", sa.Integer(), nullable=True),
        sa.Column("cpu_cores", sa.Integer(), nullable=True),
        sa.Column("ram_gb", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(), nullable=True),
        sa.Column("token", sa.String(), nullable=True),
        sa.Column("jupyter_url", sa.String(), nullable=True),
        sa.Column("started_at", sa.DateTime(), nullable=True),
        sa.Column("error_message", sa.String(), nullable=True),
    )
    op.create_index("ix_jobs_id", "jobs", ["id"])
    op.create_index("ix_jobs_token", "jobs", ["token"])

    op.create_table(
        "enrollment_tokens",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("token_hash", sa.String(), nullable=False),
        sa.Column("user_id", sa.String(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("used_at", sa.DateTime(), nullable=True),
        sa.Column("machine_id", sa.String(), nullable=True),
    )
    op.create_index("ix_enrollment_tokens_id", "enrollment_tokens", ["id"])
    op.create_index("ix_enrollment_tokens_token_hash", "enrollment_tokens", ["token_hash"], unique=True)
    op.create_index("ix_enrollment_tokens_user_id", "enrollment_tokens", ["user_id"])


def downgrade():
    op.drop_table("enrollment_tokens")
    op.drop_table("jobs")
    op.drop_table("machines")
    op.drop_table("users")
