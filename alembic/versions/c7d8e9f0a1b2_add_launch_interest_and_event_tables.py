"""add launch interest and event tables

Revision ID: c7d8e9f0a1b2
Revises: b6c1d2e3f4a5
Create Date: 2026-04-11 10:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c7d8e9f0a1b2"
down_revision: Union[str, Sequence[str], None] = "b6c1d2e3f4a5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "launch_interests",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("contact_email", sa.String(length=255), nullable=False),
        sa.Column("household_name", sa.String(length=255), nullable=True),
        sa.Column("interest_type", sa.String(length=40), nullable=False),
        sa.Column("source_page", sa.String(length=120), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("locale", sa.String(length=16), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "launch_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("event_name", sa.String(length=60), nullable=False),
        sa.Column("page_path", sa.String(length=255), nullable=True),
        sa.Column("cta_label", sa.String(length=120), nullable=True),
        sa.Column("interest_type", sa.String(length=40), nullable=True),
        sa.Column("locale", sa.String(length=16), nullable=True),
        sa.Column("referrer", sa.String(length=255), nullable=True),
        sa.Column("actor_person_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["actor_person_id"], ["persons.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("launch_events")
    op.drop_table("launch_interests")
