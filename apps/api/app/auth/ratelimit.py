import hashlib
import math
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import Request
from sqlalchemy import ColumnElement, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import LoginAttempt
from app.errors import AppError

WINDOW = timedelta(minutes=15)
KEEP = timedelta(days=1)
PER_IDENTIFIER = 5
PER_ADDRESS = 20
# New at every start, so a stored name can't be worked out later by trying guesses.
NAME_KEY = secrets.token_bytes(32)


def unknown_name_key(name: str) -> str:
    """People sometimes type a password in the name box, so we never store what they typed."""
    digest = hashlib.blake2b(name.encode(), key=NAME_KEY, digest_size=16)
    return f"unknown:{digest.hexdigest()}"


def password_change_key(user_id: uuid.UUID) -> str:
    """Separate from signing in, so wrong guesses here can't lock the owner out."""
    return f"password:{user_id}"


def client_address(request: Request) -> str:
    """The address added by `tailscale serve`, the proxy right in front of us.

    Trusting this header is safe only because the API port listens on loopback. We take
    the last entry, because anything before it was supplied by the caller.
    """
    forwarded = request.headers.get("x-forwarded-for", "")
    last = forwarded.rsplit(",", 1)[-1].strip()
    return last or (request.client.host if request.client else "unknown")


async def begin_attempt(db: AsyncSession, identifier: str, address: str) -> None:
    """Counts this attempt before the password is checked, so parallel guesses can't slip by."""
    now = datetime.now(UTC)
    await db.execute(delete(LoginAttempt).where(LoginAttempt.at < now - KEEP))
    attempt = LoginAttempt(identifier=identifier, address=address, at=now)
    db.add(attempt)
    await db.commit()

    async def wait_for(match: ColumnElement[bool], limit: int) -> timedelta | None:
        query = select(func.count(), func.min(LoginAttempt.at)).where(
            match, LoginAttempt.at > now - WINDOW
        )
        count, oldest = (await db.execute(query)).one()
        return oldest + WINDOW - now if count > limit else None

    wait = await wait_for(LoginAttempt.identifier == identifier, PER_IDENTIFIER)
    wait = wait or await wait_for(LoginAttempt.address == address, PER_ADDRESS)
    if wait is None:
        return
    # A refused attempt isn't a guess, so it doesn't make the wait longer.
    await db.delete(attempt)
    await db.commit()
    seconds = max(1, math.ceil(wait.total_seconds()))
    raise AppError(
        "too_many_attempts",
        f"Too many attempts. Try again in {math.ceil(seconds / 60)} min.",
        429,
        {"Retry-After": str(seconds)},
    )


async def clear_attempts(db: AsyncSession, identifier: str) -> None:
    await db.execute(delete(LoginAttempt).where(LoginAttempt.identifier == identifier))
