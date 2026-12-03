"""Provider-managed users and public/private sharing.

users.created_by  who added the account (provider or admin)
users.is_provider the account shares machines
users.sharing     "public" | "private" | NULL (not chosen yet)

Existing machine owners and admins become public providers, so clusters keep
today's behaviour (every machine open to everyone) after upgrading.

Revision ID: 0006_provider_users
Revises: 0005_machine_schedules
"""
from alembic import op
import sqlalchemy as sa

revision = "0006_provider_users"
down_revision = "0005_machine_schedules"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("created_by", sa.String(), nullable=True))
        batch.add_column(sa.Column("is_provider", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch.add_column(sa.Column("sharing", sa.String(), nullable=True))
        batch.create_index("ix_users_created_by", ["created_by"])
        batch.create_foreign_key("fk_users_created_by", "users", ["created_by"], ["id"], ondelete="SET NULL")

    op.execute(
        "UPDATE users SET is_provider = true, sharing = 'public' "
        "WHERE is_admin = true OR id IN (SELECT owner_id FROM machines WHERE owner_id IS NOT NULL)"
    )


def downgrade():
    with op.batch_alter_table("users") as batch:
        batch.drop_constraint("fk_users_created_by", type_="foreignkey")
        batch.drop_index("ix_users_created_by")
        batch.drop_column("sharing")
        batch.drop_column("is_provider")
        batch.drop_column("created_by")
