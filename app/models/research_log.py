"""ResearchLogEntry: one search of one register, including the ones that found nothing."""

from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, generate_uuid, utcnow


class ResearchLogEntry(Base):
    __tablename__ = "research_log_entries"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    person_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    archive: Mapped[str] = mapped_column(String(200))
    place: Mapped[str] = mapped_column(String(200))
    record_type: Mapped[str] = mapped_column(String(20))
    year_from: Mapped[int]
    year_to: Mapped[int]
    outcome: Mapped[str] = mapped_column(String(20))
    seen_as: Mapped[str | None] = mapped_column(String(20), default=None)
    father_read: Mapped[str | None] = mapped_column(String(200), default=None)
    mother_read: Mapped[str | None] = mapped_column(String(200), default=None)
    url: Mapped[str | None] = mapped_column(String(2000), default=None)
    notes: Mapped[str | None] = mapped_column(Text, default=None)
    searched_by: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("persons.id", ondelete="SET NULL"), default=None
    )
    source: Mapped[str] = mapped_column(String(30), default="manual")
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    __table_args__ = (
        CheckConstraint("year_from <= year_to", name="ck_research_log_years"),
        CheckConstraint(
            "outcome IN ('found', 'not_found', 'blocked')", name="ck_research_log_outcome"
        ),
    )
