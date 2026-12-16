"""Let a document replace another once it is ready."""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("documents", sa.Column("replaces_id", sa.Uuid()))
    op.create_foreign_key(
        "fk_documents_replaces_id_documents",
        "documents",
        "documents",
        ["replaces_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_column("documents", "replaces_id")
