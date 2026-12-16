import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Index, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class SpaceModel(Base):
    """Which connection and model a space uses for one kind of work."""

    __tablename__ = "space_models"

    space_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("spaces.id", ondelete="CASCADE"), primary_key=True
    )
    role: Mapped[str] = mapped_column(primary_key=True)
    # No "on delete": a connection that a space uses can't be deleted. Checked at the end of the
    # transaction, so that deleting a person can remove both.
    connection_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("connections.id", deferrable=True, initially="DEFERRED"), index=True
    )
    model: Mapped[str]


class Space(Base):
    __tablename__ = "spaces"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    name: Mapped[str]
    description: Mapped[str]
    settings: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    models: Mapped[list[SpaceModel]] = relationship(
        lazy="selectin", cascade="all, delete-orphan", passive_deletes=True
    )


Index("uq_spaces_user_id_name", Space.user_id, func.lower(Space.name), unique=True)
