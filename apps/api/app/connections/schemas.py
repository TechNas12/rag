import re
import uuid
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, SecretStr

from app.providers.checks import Check
from app.text import Name, OptionalModelName, blank_is_none

Preset = Literal["openrouter", "openai", "anthropic", "gemini", "custom"]

PRESET_URLS = {
    "openrouter": "https://openrouter.ai/api/v1",
    "openai": "https://api.openai.com/v1",
    "anthropic": "https://api.anthropic.com/v1",
    "gemini": "https://generativelanguage.googleapis.com/v1beta/openai",
}


def check_key(value: SecretStr) -> SecretStr:
    """Keys go into a request header, where spaces and line breaks would do harm."""
    if not re.fullmatch(r"[\x21-\x7e]{8,1000}", value.get_secret_value()):
        raise ValueError("This doesn't look like a whole key. Copy it again from the provider.")
    return value


def check_base_url(value: str) -> str:
    url = value.strip().rstrip("/")
    try:
        parts = urlsplit(url)
        usable = parts.scheme in ("http", "https") and parts.hostname and parts.port != 0
    except ValueError:
        usable = False
    if not usable or not url.isprintable() or " " in url:
        raise ValueError("This must look like https://provider.example/v1")
    if parts.username or parts.password or parts.query or parts.fragment:
        raise ValueError("Leave out sign-in details, and anything after a ? or #.")
    return url


Key = Annotated[
    Annotated[SecretStr, AfterValidator(check_key)] | None, BeforeValidator(blank_is_none)
]
BaseUrl = Annotated[str, Field(max_length=500), AfterValidator(check_base_url)]


class ModelNames(BaseModel):
    chat_model: OptionalModelName = None
    embedding_model: OptionalModelName = None
    transcription_model: OptionalModelName = None
    vision_model: OptionalModelName = None


class ConnectionIn(ModelNames):
    name: Name
    preset: Preset
    base_url: Annotated[BaseUrl | None, BeforeValidator(blank_is_none)] = None
    api_key: Key = None


class ConnectionPatch(ModelNames):
    """Only what is sent is changed. Leaving the key out keeps the saved one."""

    name: Name = ""
    base_url: BaseUrl = ""
    api_key: Key = None


class CheckResult(BaseModel):
    ok: bool
    message: str
    at: datetime


class ConnectionOut(ModelNames):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    preset: Preset
    base_url: str
    key_hint: str | None
    checks: dict[Check, CheckResult]


class ModelsOut(BaseModel):
    models: list[str]
