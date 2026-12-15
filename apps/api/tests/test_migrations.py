import asyncio

from alembic import command
from alembic.config import Config

from tests.conftest import TEST_URL, url_string


async def test_migrations_match_the_models(test_database):
    config = Config("alembic.ini")
    config.attributes["database_url"] = url_string(TEST_URL)
    await asyncio.to_thread(command.check, config)  # raises if a migration is missing
