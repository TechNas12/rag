import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Synopsis(Base):
    """What a space's documents are about, kept so that the model is asked only once."""

    __tablename__ = "synopses"

    space_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("spaces.id", ondelete="CASCADE"), primary_key=True
    )
    text: Mapped[str]
    fingerprint: Mapped[str]  # of the documents it was written from
    written_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
