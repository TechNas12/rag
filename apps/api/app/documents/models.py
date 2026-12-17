import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Document(Base):
    """A file in a space. The row is also its job: the worker takes the ones that are waiting."""

    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    space_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("spaces.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str]
    kind: Mapped[str]
    size: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str | None]  # known once the whole file has arrived
    # The document this one takes the place of, which stays until this one is ready.
    replaces_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("documents.id", ondelete="SET NULL")
    )
    # uploading, waiting, working, ready or failed
    status: Mapped[str] = mapped_column(default="uploading")
    problem: Mapped[str | None]  # why it failed, or why it is being tried again
    attempts: Mapped[int] = mapped_column(default=0)
    next_try_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    passages_done: Mapped[int] = mapped_column(default=0)
    passages_total: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


Index("uq_documents_space_id_sha256", Document.space_id, Document.sha256, unique=True)
Index("ix_documents_waiting", Document.next_try_at, postgresql_where=text("status = 'waiting'"))
