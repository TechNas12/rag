"""Takes a waiting document and makes it searchable.

Finished passages are saved as they come. If the worker stops, the next run skips those, so
nothing is embedded, or paid for, twice. The old index works until the new one is complete.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

from sqlalchemy import cast, delete, func, select, update
from sqlalchemy.dialects.postgresql import REGCONFIG, insert
from sqlalchemy.exc import IntegrityError, InterfaceError, OperationalError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.documents.index_models import Chunk, IndexVersion
from app.documents.models import Document
from app.errors import AppError
from app.ingestion.chunk import Passage, chunk
from app.ingestion.extract import CannotRead
from app.ingestion.reader import read_safely
from app.providers.client import ProviderClient, ProviderError
from app.providers.embedding import embed_texts
from app.services import Services
from app.spaces.models import Space
from app.spaces.schemas import SpaceSettings
from app.spaces.service import model_for

log = logging.getLogger(__name__)

BATCH = 64
WAITS = [10, 30, 120, 600]  # seconds before each new try
MAX_ATTEMPTS = len(WAITS) + 1
STUCK = "This document stopped the reader several times. Try a simpler copy of it."


class Gone(Exception):
    """The document was deleted, or put back in the queue, while we worked on it."""


@dataclass
class Job:
    document_id: uuid.UUID
    name: str
    kind: str
    client: ProviderClient
    signature: dict[str, Any]  # what the index is made with


def signature_of(url: str, model: str, settings: SpaceSettings) -> dict[str, Any]:
    return {
        "embedding_url": url,
        "embedding_model": model,
        "chunk_tokens": settings.documents.chunk_tokens,
        "chunk_overlap": settings.documents.chunk_overlap,
        "keyword_language": settings.documents.keyword_language,
    }


async def claim(sessions: async_sessionmaker[AsyncSession]) -> uuid.UUID | None:
    """The next waiting document, now marked as being worked on."""
    next_one = (
        select(Document.id)
        .where(Document.status == "waiting", Document.next_try_at <= func.now())
        .order_by(Document.next_try_at)
        .limit(1)
        .with_for_update(skip_locked=True)
        .scalar_subquery()
    )
    async with sessions.begin() as db:
        return await db.scalar(
            update(Document)
            .where(Document.id == next_one)
            .values(status="working", attempts=Document.attempts + 1)
            .returning(Document.id)
        )


async def recover(sessions: async_sessionmaker[AsyncSession]) -> None:
    """Puts back what was being worked on when the worker stopped. There is only one worker."""
    working = update(Document).where(Document.status == "working")
    async with sessions.begin() as db:
        await db.execute(
            working.where(Document.attempts >= MAX_ATTEMPTS).values(status="failed", problem=STUCK)
        )
        await db.execute(working.values(status="waiting", next_try_at=func.now()))


async def process_document(services: Services, document_id: uuid.UUID) -> None:
    try:
        await make_searchable(services, document_id)
    except Gone:
        return
    except (CannotRead, AppError) as error:
        await give_up(services, document_id, str(error))
    except ProviderError as error:
        if error.temporary:
            await try_later(services, document_id, str(error))
        else:
            await give_up(services, document_id, str(error))
    except (OperationalError, InterfaceError):
        raise  # the database is away, so nothing can be written down now
    except Exception:
        log.exception("Document %s failed", document_id)
        await try_later(services, document_id, "Something went wrong on the server.")


def ours(document_id: uuid.UUID) -> Any:
    return update(Document).where(Document.id == document_id, Document.status == "working")


async def give_up(services: Services, document_id: uuid.UUID, problem: str) -> None:
    async with services.sessions.begin() as db:
        await db.execute(ours(document_id).values(status="failed", problem=problem))


async def try_later(services: Services, document_id: uuid.UUID, problem: str) -> None:
    async with services.sessions.begin() as db:
        attempts = await db.scalar(select(Document.attempts).where(Document.id == document_id))
        if attempts is None:
            return
        if attempts >= MAX_ATTEMPTS:
            await db.execute(ours(document_id).values(status="failed", problem=problem))
            return
        wait = timedelta(seconds=WAITS[max(attempts, 1) - 1])
        later = func.now() + wait
        await db.execute(
            ours(document_id).values(status="waiting", problem=problem, next_try_at=later)
        )


async def load(services: Services, document_id: uuid.UUID) -> Job:
    async with services.sessions() as db:
        document = await db.get(Document, document_id)
        if document is None:
            raise Gone
        space = await db.get_one(Space, document.space_id)
        client, model = await model_for(
            db, space, "embedding", services.keys, services.provider_transport
        )
        settings = SpaceSettings.model_validate(space.settings)
        signature = signature_of(client.base_url, model, settings)
        return Job(document.id, document.name, document.kind, client, signature)


async def make_searchable(services: Services, document_id: uuid.UUID) -> None:
    job = await load(services, document_id)
    path = services.files.path(document_id)
    if not path.exists():
        raise CannotRead("This file is no longer on the server. Add it again.")
    passages = chunk(
        await read_safely(path, job.kind),
        tokens=job.signature["chunk_tokens"],
        overlap=job.signature["chunk_overlap"],
    )
    index_id, done = await open_index(services, job)
    missing = [passage for passage in passages if passage.position not in done]
    await progress(services, job, len(done), len(passages))
    for start in range(0, len(missing), BATCH):
        batch = missing[start : start + BATCH]
        texts = [with_place(job.name, passage) for passage in batch]
        embeddings = await embed_texts(job.client, job.signature["embedding_model"], texts)
        await keep(services, job, index_id, batch, embeddings)
        await progress(services, job, len(done) + start + len(batch), len(passages))
    await go_live(services, job, index_id)


def with_place(name: str, passage: Passage) -> str:
    """Where a passage comes from often says what it is about."""
    return f"{' › '.join((name, *passage.heading))}\n\n{passage.text}"


async def open_index(services: Services, job: Job) -> tuple[uuid.UUID, set[int]]:
    """The unfinished index of an earlier run with the same settings, or a new one."""
    unfinished = select(IndexVersion).where(
        IndexVersion.document_id == job.document_id, IndexVersion.live.is_(False)
    )
    try:
        async with services.sessions.begin() as db:
            index = await db.scalar(unfinished.filter_by(**job.signature).limit(1))
            if index is None:
                index = IndexVersion(id=uuid.uuid4(), document_id=job.document_id, **job.signature)
                db.add(index)
                await db.flush()
            await db.execute(
                delete(IndexVersion).where(
                    IndexVersion.document_id == job.document_id,
                    IndexVersion.live.is_(False),
                    IndexVersion.id != index.id,
                )
            )
            done = await db.scalars(select(Chunk.position).where(Chunk.index_id == index.id))
            return index.id, set(done)
    except IntegrityError as error:
        raise Gone from error


async def progress(services: Services, job: Job, done: int, total: int) -> None:
    values: dict[str, Any] = {"passages_done": done, "passages_total": total, "problem": None}
    if done:  # getting further starts the count of failed tries again
        values["attempts"] = 1
    async with services.sessions.begin() as db:
        changed = await db.execute(ours(job.document_id).values(**values))
        if changed.rowcount == 0:
            raise Gone


async def keep(
    services: Services,
    job: Job,
    index_id: uuid.UUID,
    passages: list[Passage],
    embeddings: list[list[float]],
) -> None:
    language = cast(job.signature["keyword_language"], REGCONFIG)
    rows = [
        {
            "id": uuid.uuid4(),
            "index_id": index_id,
            "position": passage.position,
            "text": passage.text,
            "heading": list(passage.heading),
            "page_from": passage.page_from,
            "page_to": passage.page_to,
            "embedding": embedding,
            "words": func.to_tsvector(language, with_place(job.name, passage)),
        }
        for passage, embedding in zip(passages, embeddings, strict=True)
    ]
    try:
        async with services.sessions.begin() as db:
            await db.execute(insert(Chunk).values(rows))
    except IntegrityError as error:
        raise Gone from error


async def go_live(services: Services, job: Job, index_id: uuid.UUID) -> None:
    """Switches to the new index in one transaction, so there is never half of one."""
    async with services.sessions.begin() as db:
        finished = ours(job.document_id).values(status="ready", problem=None, attempts=0)
        if (await db.execute(finished)).rowcount == 0:
            raise Gone
        mine = IndexVersion.document_id == job.document_id
        await db.execute(delete(IndexVersion).where(mine, IndexVersion.id != index_id))
        await db.execute(update(IndexVersion).where(IndexVersion.id == index_id).values(live=True))
        replaced = await replaced_by(db, job.document_id)
        await db.execute(delete(Document).where(Document.id.in_(replaced)))
    for document_id in replaced:
        services.files.remove(document_id)


async def replaced_by(db: AsyncSession, document_id: uuid.UUID) -> list[uuid.UUID]:
    """The document this one replaces, then the one that was meant to replace, and so on."""
    found: list[uuid.UUID] = []
    place = document_id
    while old := await db.scalar(select(Document.replaces_id).where(Document.id == place)):
        found.append(old)
        place = old
    return found
