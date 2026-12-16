from pathlib import Path
from urllib.parse import urlsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

SECRETS_DIR = Path("/run/secrets")


class Settings(BaseSettings):
    """Read from environment variables, or from files of the same name in /run/secrets."""

    model_config = SettingsConfigDict(
        secrets_dir=SECRETS_DIR if SECRETS_DIR.is_dir() else None, extra="ignore"
    )

    database_url: str
    public_origin: str
    session_days: int = 30
    # For development only: the page at /api/docs runs scripts from another site.
    api_docs: bool = False

    @field_validator("public_origin")
    @classmethod
    def tidy_origin(cls, value: str) -> str:
        """Compared exactly with what browsers send: lowercase, and no slash at the end."""
        origin = value.strip().rstrip("/").lower()
        parts = urlsplit(origin)
        if parts.scheme not in ("http", "https") or origin != f"{parts.scheme}://{parts.netloc}":
            raise ValueError("PUBLIC_ORIGIN must look like https://host or https://host:8444")
        if not parts.hostname:
            raise ValueError("PUBLIC_ORIGIN needs a host name")
        return origin
