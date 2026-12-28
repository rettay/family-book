"""add research log

Revision ID: d2e4f6a8b0c1
Revises: c7d8e9f0a1b2
Create Date: 2026-12-28 11:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d2e4f6a8b0c1"
down_revision: Union[str, Sequence[str], None] = "c7d8e9f0a1b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "research_log_entries",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("person_id", sa.String(length=36), nullable=False),
        sa.Column("archive", sa.String(length=200), nullable=False),
        sa.Column("place", sa.String(length=200), nullable=False),
        sa.Column("record_type", sa.String(length=20), nullable=False),
        sa.Column("year_from", sa.Integer(), nullable=False),
        sa.Column("year_to", sa.Integer(), nullable=False),
        sa.Column("outcome", sa.String(length=20), nullable=False),
        sa.Column("seen_as", sa.String(length=20), nullable=True),
        sa.Column("father_read", sa.String(length=200), nullable=True),
        sa.Column("mother_read", sa.String(length=200), nullable=True),
        sa.Column("url", sa.String(length=2000), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("searched_by", sa.String(length=36), nullable=True),
        sa.Column("source", sa.String(length=30), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("year_from <= year_to", name="ck_research_log_years"),
        sa.CheckConstraint(
            "outcome IN ('found', 'not_found', 'blocked')", name="ck_research_log_outcome"
        ),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["searched_by"], ["persons.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_research_log_entries_person_id", "research_log_entries", ["person_id"])


def downgrade() -> None:
    op.drop_index("ix_research_log_entries_person_id", table_name="research_log_entries")
    op.drop_table("research_log_entries")
