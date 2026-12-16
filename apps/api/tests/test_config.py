import pytest
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings


def settings(origin: str) -> Settings:
    return Settings(database_url="postgresql+psycopg://x/y", public_origin=origin)


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        ("https://nas.example:8444/", "https://nas.example:8444"),
        ("https://NAS.example", "https://nas.example"),
        ("http://localhost:3010", "http://localhost:3010"),
    ],
)
def test_public_origin_is_tidied(given, expected):
    assert settings(given).public_origin == expected


@pytest.mark.parametrize("origin", ["nas.example", "https://nas.example/app", "ftp://x", ""])
def test_public_origin_must_be_an_origin(origin):
    with pytest.raises(ValidationError, match="PUBLIC_ORIGIN"):
        settings(origin)


async def test_database_errors_hide_their_values(db):
    with pytest.raises(SQLAlchemyError) as caught:
        await db.execute(text("select cast(:value as integer)"), {"value": "private words"})
    assert "[SQL parameters hidden" in str(caught.value)
