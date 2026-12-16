import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import Invite, PasswordReset, Session, User
from app.auth.ratelimit import (
    begin_attempt,
    clear_attempts,
    password_change_key,
    unknown_name_key,
)
from app.auth.schemas import LoginIn, SignupIn
from app.auth.secrets import hash_password, hash_token, hasher, new_token, verify_password
from app.errors import AppError

INVITE_LIFETIME = timedelta(days=7)
RESET_LIFETIME = timedelta(hours=1)
SIGNUP_LOCK = 7_240_001  # arbitrary, but must stay unique among our advisory locks

# Checked when the account doesn't exist, so response time doesn't reveal that.
DUMMY_HASH = hasher.hash("no account has this password")


async def signup_is_open(db: AsyncSession) -> bool:
    return not (await db.execute(select(exists(select(User.id))))).scalar_one()


async def sign_up(db: AsyncSession, details: SignupIn) -> User:
    """Creates the account and uses up the invite in one transaction."""
    # Sign-ups run one at a time, so two people can't both become the first account,
    # share one invite, or take the same name.
    await db.execute(select(func.pg_advisory_xact_lock(SIGNUP_LOCK)))
    is_first = await signup_is_open(db)
    if not is_first:
        await use_invite(db, details.invite_token)
    if await find_user(db, details.username):
        raise AppError("username_taken", "That username is already taken.", 409)
    if await find_user(db, details.email):
        raise AppError("email_taken", "An account with that email already exists.", 409)
    user = User(
        username=details.username,
        email=details.email,
        password_hash=await hash_password(details.password),
        is_admin=is_first,
    )
    db.add(user)
    await db.flush()
    return user


async def use_invite(db: AsyncSession, raw: str | None) -> None:
    if raw is None:
        raise AppError("invite_required", "You need an invite link to create an account.", 403)
    query = (
        delete(Invite)
        .where(Invite.token_hash == hash_token(raw), Invite.expires_at > datetime.now(UTC))
        .returning(Invite.id)
    )
    if (await db.execute(query)).scalar_one_or_none() is None:
        raise AppError(
            "invite_invalid",
            "This invite link has expired or was already used. Ask for a new one.",
            410,
        )


async def create_invite(db: AsyncSession) -> tuple[Invite, str]:
    raw, token_hash = new_token()
    invite = Invite(token_hash=token_hash, expires_at=datetime.now(UTC) + INVITE_LIFETIME)
    db.add(invite)
    await db.flush()
    return invite, raw


async def open_invites(db: AsyncSession) -> Sequence[Invite]:
    query = select(Invite).where(Invite.expires_at > datetime.now(UTC)).order_by(Invite.created_at)
    return (await db.execute(query)).scalars().all()


async def cancel_invite(db: AsyncSession, invite_id: uuid.UUID) -> None:
    query = delete(Invite).where(Invite.id == invite_id).returning(Invite.id)
    if (await db.execute(query)).scalar_one_or_none() is None:
        raise AppError("not_found", "That invite no longer exists.", 404)


async def all_users(db: AsyncSession) -> Sequence[User]:
    return (await db.execute(select(User).order_by(User.created_at))).scalars().all()


async def get_user(db: AsyncSession, user_id: uuid.UUID) -> User:
    user = await db.get(User, user_id)
    if user is None:
        raise AppError("not_found", "That person doesn't have an account.", 404)
    return user


def reset_url(origin: str, raw: str) -> str:
    # Browsers don't send the part after "#", so the token stays out of server logs.
    return f"{origin}/reset#token={raw}"


async def create_reset(db: AsyncSession, user: User) -> tuple[str, datetime]:
    raw, token_hash = new_token()
    expires_at = datetime.now(UTC) + RESET_LIFETIME
    await db.merge(PasswordReset(user_id=user.id, token_hash=token_hash, expires_at=expires_at))
    return raw, expires_at


async def lock_password(db: AsyncSession, user: User) -> str:
    """The stored hash, which can't change until this transaction ends.

    Checking a password takes a while, and it can be replaced in the meantime. Everything that
    replaces a password or signs someone in with one takes this lock before touching sessions.
    """
    query = select(User.password_hash).where(User.id == user.id).with_for_update(key_share=True)
    return (await db.execute(query)).scalar_one()


async def reset_password(db: AsyncSession, raw: str, password: str) -> None:
    query = (
        delete(PasswordReset)
        .where(
            PasswordReset.token_hash == hash_token(raw),
            PasswordReset.expires_at > datetime.now(UTC),
        )
        .returning(PasswordReset.user_id)
    )
    user_id = (await db.execute(query)).scalar_one_or_none()
    if user_id is None:
        raise AppError(
            "reset_invalid",
            "This reset link has expired or was already used. Ask for a new one.",
            410,
        )
    user = await get_user(db, user_id)
    new_hash = await hash_password(password)
    await lock_password(db, user)
    user.password_hash = new_hash
    await db.execute(delete(Session).where(Session.user_id == user.id))
    await clear_attempts(db, user.username)


async def change_password(
    db: AsyncSession, user: User, current: str, new: str, session_raw: str, address: str
) -> None:
    key = password_change_key(user.id)
    await begin_attempt(db, key, address)
    wrong = AppError("wrong_password", "Your current password isn't right.", 403)
    checked = user.password_hash
    if not await verify_password(current, checked):
        raise wrong
    new_hash = await hash_password(new)
    # The reset link goes first, in the same order as reset_password, so the two can't deadlock.
    await db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
    if await lock_password(db, user) != checked:
        raise wrong
    user.password_hash = new_hash
    await clear_attempts(db, key)
    others = Session.token_hash != hash_token(session_raw)
    await db.execute(delete(Session).where(Session.user_id == user.id, others))


async def find_user(db: AsyncSession, identifier: str) -> User | None:
    query = select(User).where(or_(User.username == identifier, User.email == identifier))
    return (await db.execute(query)).scalar_one_or_none()


async def log_in(db: AsyncSession, details: LoginIn, address: str) -> User:
    user = await find_user(db, details.identifier)
    # One limit per account, whether the person types their username or email.
    key = user.username if user else unknown_name_key(details.identifier)
    await begin_attempt(db, key, address)
    checked = user.password_hash if user else DUMMY_HASH
    matches = await verify_password(details.password, checked)
    if user is None or not matches or await lock_password(db, user) != checked:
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
