"""Finds passages in a space by meaning and by keywords, and chooses which ones to use."""

import uuid
from dataclasses import dataclass
from typing import Literal

from sqlalchemy import Select, cast, func, literal, select
from sqlalchemy.dialects.postgresql import REGCONFIG, TSQUERY
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.documents.index_models import Chunk, IndexVersion
from app.documents.models import Document
from app.providers.client import ProviderClient
from app.providers.embedding import embed_texts
from app.retrieval.fusion import fuse
from app.spaces.schemas import SearchSettings

LOOK_AT = 40  # from each of the two searches

Outcome = Literal["chosen", "below_relevance", "below_cutoff"]


@dataclass
class Candidate:
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    document_name: str
    document_kind: str
    text: str
    heading: list[str]
    page_from: int | None
    page_to: int | None
    similarity: float | None  # None when the space searches by keyword only
    by_keyword: bool
    outcome: Outcome


@dataclass
class Found:
    candidates: list[Candidate]  # best first
    meaning_count: int
    keyword_count: int


def searchable(query: Select, space_id: uuid.UUID, url: str, model: str) -> Select:
    """Only finished passages of this space that were made with its embedding model."""
    return (
        query.join(IndexVersion, IndexVersion.id == Chunk.index_id)
        .join(Document, Document.id == IndexVersion.document_id)
        .where(
            Document.space_id == space_id,
            IndexVersion.live,
            IndexVersion.embedding_url == url,
            IndexVersion.embedding_model == model,
        )
    )


async def by_keyword(
    db: AsyncSession, space_id: uuid.UUID, url: str, model: str, question: str
) -> list[uuid.UUID]:
    """Passages with any of the question's words. Those with more, and rarer pairs, come first."""
    languages = searchable(
        select(IndexVersion.keyword_language).distinct().select_from(Chunk), space_id, url, model
    )
    ranked: list[tuple[float, uuid.UUID]] = []
    for language in await db.scalars(languages):
        # plainto_tsquery makes any text safe, but wants every word. This asks for any of them.
        every = func.plainto_tsquery(cast(language, REGCONFIG), question)
        words = cast(func.replace(cast(every, Chunk.text.type), "&", "|"), TSQUERY)
        rank = func.ts_rank(Chunk.words, words, 1)
        query = searchable(select(rank, Chunk.id), space_id, url, model)
        query = query.where(Chunk.words.op("@@")(words)).order_by(rank.desc(), Chunk.id)
        ranked += [(row[0], row[1]) for row in await db.execute(query.limit(LOOK_AT))]
    ranked.sort(key=lambda item: -item[0])
    return [chunk_id for _, chunk_id in ranked[:LOOK_AT]]


async def search(
    sessions: async_sessionmaker[AsyncSession],
    client: ProviderClient,
    model: str,
    space_id: uuid.UUID,
    settings: SearchSettings,
    question: str,
) -> Found:
    url, share = client.base_url, settings.keyword_share
    numbers = None
    if share < 100:
        numbers = (await embed_texts(client, model, [question]))[0]
    async with sessions() as db:
        meaning: list[uuid.UUID] = []
        distance = literal(None)
        if numbers is not None:
            distance = Chunk.embedding.cosine_distance(numbers)
            nearest = searchable(select(Chunk.id), space_id, url, model)
            meaning = list(await db.scalars(nearest.order_by(distance).limit(LOOK_AT)))
        keyword = await by_keyword(db, space_id, url, model, question) if share else []
        order = fuse(meaning, keyword, share)
        query = select(Chunk, Document.id, Document.name, Document.kind, distance)
        rows = await db.execute(searchable(query, space_id, url, model).where(Chunk.id.in_(order)))
        found = {row[0].id: row for row in rows}

    matched = set(keyword)
    candidates = []
    chosen = 0
    for chunk_id in order:
        if chunk_id not in found:  # replaced between the two questions
            continue
        chunk, document_id, name, kind, far = found[chunk_id]
        similarity = None if far is None else 1 - far
        near = similarity is None or similarity * 100 >= settings.min_relevance
        outcome: Outcome = "chosen"
        if not near and chunk_id not in matched:
            outcome = "below_relevance"
        elif chosen >= settings.passages:
            outcome = "below_cutoff"
        else:
            chosen += 1
        candidates.append(
            Candidate(
                chunk_id,
                document_id,
                name,
                kind,
                chunk.text,
                chunk.heading,
                chunk.page_from,
                chunk.page_to,
                similarity,
                chunk_id in matched,
                outcome,
            )
        )
    return Found(candidates, len(meaning), len(keyword))
