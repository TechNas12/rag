import asyncio
import uuid

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.documents.files import Files, check_content
from app.documents.models import Document
from app.documents.schemas import KINDS, DocumentIn
from app.errors import AppError
from app.spaces.models import Space
from app.spaces.service import get_space


async def get_document(
    db: AsyncSession, user_id: uuid.UUID, document_id: uuid.UUID, *, lock: bool = False
) -> Document:
    query = (
        select(Document)
        .join(Space, Space.id == Document.space_id)
        .where(Document.id == document_id, Space.user_id == user_id)
    )
    if lock:
        query = query.with_for_update(of=Document)
    document = await db.scalar(query)
    if document is None:
        raise AppError("not_found", "This document doesn't exist.", 404)
    return document


async def all_documents(db: AsyncSession, space_id: uuid.UUID) -> list[Document]:
    """The caller has already checked whose space this is."""
    query = select(Document).where(Document.space_id == space_id, Document.status != "uploading")
    return list(await db.scalars(query.order_by(func.lower(Document.name), Document.id)))


async def start(
    db: AsyncSession,
    user_id: uuid.UUID,
    space_id: uuid.UUID,
    body: DocumentIn,
    files: Files,
    settings: Settings,
) -> Document:
    await get_space(db, user_id, space_id)
    kind = KINDS.get(body.name.rpartition(".")[2].lower()) if "." in body.name else None
    if kind is None:
        raise AppError(
            "wrong_type",
            "This kind of file can't be added yet. Use PDF, DOCX, MD, TXT or HTML.",
            415,
        )
    if body.size > settings.max_file_mb * 1024 * 1024:
        raise AppError("too_large", f"Files can be up to {settings.max_file_mb} MB.", 413)
    if files.free_bytes() - body.size < settings.min_free_gb * 1024**3:
        raise AppError("disk_full", "The server is running out of disk space.", 507)
    document = Document(space_id=space_id, name=body.name, kind=kind, size=body.size)
    db.add(document)
    await db.commit()
    return document


def uploading(document: Document) -> Document:
    if document.status != "uploading":
        raise AppError("already_finished", "This upload is already finished.", 409)
    return document


async def add_part(
    db: AsyncSession,
    user_id: uuid.UUID,
    document_id: uuid.UUID,
    offset: int,
    part: bytes,
    files: Files,
) -> int:
    # Locked, so the same part sent twice at once is added only once.
    document = uploading(await get_document(db, user_id, document_id, lock=True))
    received = files.received(document_id)
    if offset != received:
        raise AppError("wrong_offset", f"Continue from byte {received}.", 409)
    if received + len(part) > document.size:
        raise AppError("too_much", "This is more than the file's size. Add the file again.", 422)
    await asyncio.to_thread(files.append, document_id, part)
    await db.commit()
    return received + len(part)


async def discard(db: AsyncSession, document: Document, files: Files) -> None:
    document_id = document.id
    await db.delete(document)
    await db.commit()
    files.remove(document_id)


async def finish(
    db: AsyncSession, user_id: uuid.UUID, document_id: uuid.UUID, files: Files
) -> tuple[Document, bool]:
    """The document, and whether the space already had it."""
    document = uploading(await get_document(db, user_id, document_id, lock=True))
    space_id = document.space_id
    if files.received(document_id) != document.size:
        raise AppError("incomplete", "Part of this file is still missing.", 409)
    try:
        await asyncio.to_thread(check_content, files.path(document_id), document.kind)
    except AppError:
        await discard(db, document, files)
        raise
    sha256 = await asyncio.to_thread(files.sha256, document_id)
    document.sha256, document.status, document.next_try_at = sha256, "waiting", func.now()
    try:
        await db.commit()
    except IntegrityError as error:
        await db.rollback()
        if "uq_documents_space_id_sha256" not in str(error.orig):
            raise
        await discard(db, await get_document(db, user_id, document_id), files)
        query = select(Document).where(Document.space_id == space_id, Document.sha256 == sha256)
        existing = await db.scalar(query)
        if existing is None:  # deleted a moment ago
            raise AppError("changed", "Something changed meanwhile. Add it again.", 409) from error
        return existing, True
    await db.refresh(document)
    return document, False


async def wait_again(db: AsyncSession, document: Document) -> None:
    """Puts it back in the queue from the start. Passages already embedded are kept."""
    document.status, document.problem, document.attempts = "waiting", None, 0
    document.next_try_at = func.now()
    await db.commit()
    await db.refresh(document)


async def retry(db: AsyncSession, user_id: uuid.UUID, document_id: uuid.UUID) -> Document:
    document = await get_document(db, user_id, document_id, lock=True)
    if document.status not in ("failed", "waiting"):
        raise AppError("nothing_to_retry", "This document doesn't need another try.", 409)
    await wait_again(db, document)
    return document
