import asyncio
import hashlib
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
# One at a time, so a burst of sign-ins can't use up the API's memory.
hashing = asyncio.Semaphore(1)


async def hash_password(password: str) -> str:
    async with hashing:
        return await asyncio.to_thread(hasher.hash, password)


async def verify_password(password: str, hashed: str) -> bool:
    async with hashing:
        try:
            return await asyncio.to_thread(hasher.verify, hashed, password)
        except (VerificationError, InvalidHashError):
            return False


def hash_token(raw: str) -> bytes:
    return hashlib.sha256(raw.encode()).digest()


def new_token() -> tuple[str, bytes]:
    """The raw token for the person, and the hash we store."""
    raw = secrets.token_urlsafe(32)
    return raw, hash_token(raw)
