import re
import uuid
from typing import Annotated

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, EmailStr, Field


def normalise(value: object) -> object:
    """Phone keyboards capitalise names and add trailing spaces."""
    return value.strip().lower() if isinstance(value, str) else value


def check_username(value: str) -> str:
    # No "@" allowed, so a username can never be mistaken for an email address.
    if not re.fullmatch(r"[a-z0-9_-]{3,32}", value):
        raise ValueError("Use 3 to 32 letters, numbers, hyphens or underscores.")
    return value


Username = Annotated[str, BeforeValidator(normalise), AfterValidator(check_username)]
Email = Annotated[EmailStr, BeforeValidator(normalise)]
NewPassword = Annotated[str, Field(min_length=10, max_length=128)]


class SignupIn(BaseModel):
    username: Username
    email: Email
    password: NewPassword


class LoginIn(BaseModel):
    identifier: Annotated[str, BeforeValidator(normalise), Field(max_length=320)]
    password: Annotated[str, Field(max_length=1024)]


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    username: str
    email: str
    is_admin: bool


class SignupStatus(BaseModel):
    open: bool
