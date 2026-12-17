import re
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

SECRETS_DIR = Path("/run/secrets")


class Settings(BaseSettings):
    """Read from environment variables, or from files of the same name in /run/secrets."""

    model_config = SettingsConfigDict(
        secrets_dir=SECRETS_DIR if SECRETS_DIR.is_dir() else None,
        extra="ignore",
        hide_input_in_errors=True,
    )

    database_url: str
    public_origin: str
    # Locks the provider keys in the database. Losing it means typing those keys again.
    master_key: SecretStr
    session_days: int = 30
    # Uploaded files are kept in a folder here.
    data_dir: Path = Path("/data")
    max_file_mb: int = 200
    # Uploads stop while less than this is free, so the disk never fills up.
    min_free_gb: int = 20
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

    @field_validator("master_key")
    @classmethod
    def check_master_key(cls, value: SecretStr) -> SecretStr:
        key = value.get_secret_value().strip()
        if not re.fullmatch(r"[0-9a-fA-F]{64}", key):
            raise ValueError("MASTER_KEY must be 64 hex characters. Make one: openssl rand -hex 32")
        return SecretStr(key)
