import pytest
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings


def settings(origin: str = "https://nas.example", master_key: str = "5a" * 32) -> Settings:
    return Settings(
        database_url="postgresql+psycopg://x/y", public_origin=origin, master_key=master_key
    )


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


@pytest.mark.parametrize("key", ["", "short", "zz" * 32, "5a" * 16])
def test_the_master_key_must_be_whole_and_is_never_repeated(key):
    with pytest.raises(ValidationError, match="MASTER_KEY") as caught:
        settings(master_key=key)
    assert not key or key not in str(caught.value)


def test_the_master_key_is_hidden_when_settings_are_printed():
    assert "5a5a" not in repr(settings())


async def test_database_errors_hide_their_values(db):
    with pytest.raises(SQLAlchemyError) as caught:
        await db.execute(text("select cast(:value as integer)"), {"value": "private words"})
    assert "[SQL parameters hidden" in str(caught.value)
