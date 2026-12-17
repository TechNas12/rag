"""Prepares documents, one at a time. Run one of these: python -m app.worker"""

import asyncio
import logging
import time
import uuid
from datetime import timedelta

from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.config import Settings
from app.crypto import KeyBox
from app.db import make_engine
from app.documents.files import Files
from app.documents.models import Document
from app.ingestion.pipeline import claim, process_document, recover
from app.services import Services

log = logging.getLogger("app.worker")

LOOK_EVERY = 2  # seconds
TIDY_EVERY = 3600
ONLY_ONE = 7_264_001  # any number, the same in every worker


async def tidy(services: Services) -> None:
    """Removes uploads that were never finished, and files whose document is gone."""
    async with services.sessions.begin() as db:
        old = func.now() - timedelta(days=1)
        await db.execute(
            delete(Document).where(Document.status == "uploading", Document.created_at < old)
        )
    # Files first: every one of these had its document before we ask for the documents.
    names = [file.name for file in services.files.folder.iterdir()]
    async with services.sessions() as db:
        known = {str(document_id) for document_id in await db.scalars(select(Document.id))}
    for name in names:
        if name not in known:
            services.files.remove(uuid.UUID(name))


async def work(services: Services) -> None:
    tidied: float | None = None
    await recover(services.sessions)
    while True:
        if tidied is None or time.monotonic() - tidied > TIDY_EVERY:
            await tidy(services)
            tidied = time.monotonic()
        document_id = await claim(services.sessions)
        if document_id is None:
            await asyncio.sleep(LOOK_EVERY)
            continue
        log.info("Working on document %s", document_id)
        await process_document(services, document_id)


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    settings = Settings()
    engine = make_engine(settings.database_url)
    services = Services(
        async_sessionmaker(engine, expire_on_commit=False),
        Files(settings.data_dir),
        KeyBox(settings.master_key.get_secret_value()),
    )
    while True:
        try:
            async with engine.connect() as connection:
                # Held for as long as we run, so a second worker waits instead of interfering.
                await connection.execute(text("select pg_advisory_lock(:key)"), {"key": ONLY_ONE})
                await connection.commit()
                log.info("Ready")
                await work(services)
        except (OperationalError, InterfaceError):
            log.warning("The database isn't ready. Trying again.")
            await asyncio.sleep(5)


if __name__ == "__main__":
    asyncio.run(main())
