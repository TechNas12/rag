import re
import uuid
from datetime import datetime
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


def check_printable(value: str) -> str:
    if not value.isprintable():
        raise ValueError("This contains a character that can't be used. Type it again.")
    return value


Username = Annotated[str, BeforeValidator(normalise), AfterValidator(check_username)]
Email = Annotated[EmailStr, BeforeValidator(normalise)]
NewPassword = Annotated[str, Field(min_length=10, max_length=128)]


class SignupIn(BaseModel):
    username: Username
    email: Email
    password: NewPassword
    invite_token: Annotated[str | None, Field(max_length=200)] = None


class ResetIn(BaseModel):
    token: Annotated[str, Field(max_length=200)]
    password: NewPassword


class ChangePasswordIn(BaseModel):
    current_password: Annotated[str, Field(max_length=1024)]
    new_password: NewPassword


class LoginIn(BaseModel):
    identifier: Annotated[
        str, BeforeValidator(normalise), Field(max_length=320), AfterValidator(check_printable)
    ]
    password: Annotated[str, Field(max_length=1024)]


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    username: str
    email: str
    is_admin: bool


class InviteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    created_at: datetime
    expires_at: datetime


class LinkOut(BaseModel):
    """Contains a secret link, shown once."""

    url: str
    expires_at: datetime


class NewInviteOut(LinkOut):
    id: uuid.UUID


class SignupStatus(BaseModel):
    open: bool
