"""Kinds of text that people type, checked the same way everywhere."""

from typing import Annotated

from pydantic import AfterValidator, BeforeValidator, StringConstraints

BAD_CHARACTER = "This contains a character that can't be used. Type it again."


def tidy(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


def blank_is_none(value: object) -> object:
    return tidy(value) or None


def one_line(value: str) -> str:
    if not value.isprintable():
        raise ValueError(BAD_CHARACTER)
    return value


def no_nul(value: str) -> str:
    """Postgres can't store this one character."""
    if "\x00" in value:
        raise ValueError(BAD_CHARACTER)
    return value


Name = Annotated[
    str,
    BeforeValidator(tidy),
    StringConstraints(min_length=1, max_length=60),
    AfterValidator(one_line),
]
ModelName = Annotated[str, StringConstraints(max_length=200), AfterValidator(one_line)]
OptionalModelName = Annotated[ModelName | None, BeforeValidator(blank_is_none)]
