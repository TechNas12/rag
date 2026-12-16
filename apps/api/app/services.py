"""What the API and the worker both need to do their work."""

from dataclasses import dataclass

import httpx
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.crypto import KeyBox
from app.documents.files import Files


@dataclass
class Services:
    sessions: async_sessionmaker[AsyncSession]
    files: Files
    keys: KeyBox
    provider_transport: httpx.AsyncBaseTransport | None = None  # tests put a fake provider here
