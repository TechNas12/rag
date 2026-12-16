import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import DateTime, ForeignKey, Index, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import ARRAY, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.providers.embedding import DIMENSIONS


class IndexVersion(Base):
    """One complete set of a document's passages. Searches use only the live one."""

    __tablename__ = "index_versions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    live: Mapped[bool] = mapped_column(default=False)
    # What it was made with. When the space's settings differ, the document needs rebuilding.
    embedding_url: Mapped[str]
    embedding_model: Mapped[str]
    chunk_tokens: Mapped[int]
    chunk_overlap: Mapped[int]
    keyword_language: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


Index(
    "uq_index_versions_live",
    IndexVersion.document_id,
    unique=True,
    postgresql_where=text("live"),
)


class Chunk(Base):
    """A passage. Meaning is compared exactly, with no approximate index: at this size it is
    fast enough, and nothing is missed."""

    __tablename__ = "chunks"
    __table_args__ = (UniqueConstraint("index_id", "position"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    index_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("index_versions.id", ondelete="CASCADE"))
    position: Mapped[int]
    text: Mapped[str]
    heading: Mapped[list[str]] = mapped_column(ARRAY(String))
    page_from: Mapped[int | None]
    page_to: Mapped[int | None]
    embedding: Mapped[list[float]] = mapped_column(Vector(DIMENSIONS), deferred=True)
    words: Mapped[str] = mapped_column(TSVECTOR, deferred=True)


Index("ix_chunks_words", Chunk.words, postgresql_using="gin")
