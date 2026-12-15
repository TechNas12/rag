from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import Session, User
from app.auth.ratelimit import begin_attempt, clear_attempts
from app.auth.schemas import LoginIn, SignupIn
from app.auth.secrets import hash_password, hash_token, hasher, new_token, verify_password
from app.errors import AppError

SIGNUP_LOCK = 7_240_001  # arbitrary, but must stay unique among our advisory locks

# Checked when the account doesn't exist, so response time doesn't reveal that.
DUMMY_HASH = hasher.hash("no account has this password")


async def signup_is_open(db: AsyncSession) -> bool:
    return not (await db.execute(select(exists(select(User.id))))).scalar_one()


async def sign_up(db: AsyncSession, details: SignupIn) -> User:
    # Sign-ups run one at a time, so two people can't both become the first account.
    await db.execute(select(func.pg_advisory_xact_lock(SIGNUP_LOCK)))
    if not await signup_is_open(db):
        raise AppError("invite_required", "You need an invite link to create an account.", 403)
    user = User(
        username=details.username,
        email=details.email,
        password_hash=await hash_password(details.password),
        is_admin=True,
    )
    db.add(user)
    await db.flush()
    return user


async def find_user(db: AsyncSession, identifier: str) -> User | None:
    query = select(User).where(or_(User.username == identifier, User.email == identifier))
    return (await db.execute(query)).scalar_one_or_none()


async def log_in(db: AsyncSession, details: LoginIn, address: str) -> User:
    user = await find_user(db, details.identifier)
    # One limit per account, whether the person types their username or email.
    key = user.username if user else details.identifier
    await begin_attempt(db, key, address)
    matches = await verify_password(details.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not matches:
        raise AppError("bad_credentials", "That username or password isn't right.", 401)
    await clear_attempts(db, key)
    return user


async def create_session(db: AsyncSession, user: User, days: int) -> str:
    raw, token_hash = new_token()
    now = datetime.now(UTC)
    await db.execute(delete(Session).where(Session.expires_at < now))
    db.add(Session(token_hash=token_hash, user_id=user.id, expires_at=now + timedelta(days=days)))
    await db.flush()
    return raw


async def find_session(db: AsyncSession, raw: str) -> Session | None:
    query = select(Session).where(
        Session.token_hash == hash_token(raw), Session.expires_at > datetime.now(UTC)
    )
    return (await db.execute(query)).scalar_one_or_none()


async def extend_session(db: AsyncSession, session: Session, days: int) -> bool:
    """Pushes the expiry out at most once a day, to avoid a disk write per request."""
    full = datetime.now(UTC) + timedelta(days=days)
    if full - session.expires_at < timedelta(days=1):
        return False
    session.expires_at = full
    await db.commit()
    return True


async def end_session(db: AsyncSession, raw: str) -> None:
    await db.execute(delete(Session).where(Session.token_hash == hash_token(raw)))
