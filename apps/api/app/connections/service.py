import uuid
from datetime import UTC, datetime
from urllib.parse import urlsplit

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.connections.models import Connection
from app.connections.schemas import PRESET_URLS, CheckResult, ConnectionIn, ConnectionPatch
from app.crypto import CannotOpen, KeyBox
from app.errors import AppError
from app.providers.client import is_public
from app.spaces.models import Space, SpaceModel

MODEL_FOR = {
    "chat": "chat_model",
    "tools": "chat_model",
    "embedding": "embedding_model",
    "transcription": "transcription_model",
    "vision": "vision_model",
}


def invalid(field: str, message: str) -> AppError:
    return AppError("invalid_input", f"{field}: {message}", 422)


def check_allowed(user: User, base_url: str) -> None:
    """A quick answer for obvious cases. The client checks the real address when it connects."""
    if user.is_admin:
        return
    parts = urlsplit(base_url)
    host = parts.hostname or ""
    try:
        private = not is_public(host)
    except ValueError:  # a name, not a number
        private = host == "localhost" or host.endswith(".localhost")
    if private or parts.scheme != "https":
        raise AppError(
            "address_not_allowed",
            "Only an admin can use an address without https, or one on the home network.",
            422,
        )


def put_key(connection: Connection, key: str | None, keys: KeyBox) -> None:
    connection.sealed_key = keys.seal(key, connection.id.bytes) if key else None
    connection.key_hint = key[-4:] if key else None


def open_key(connection: Connection, keys: KeyBox) -> str | None:
    if connection.sealed_key is None:
        return None
    try:
        return keys.open(connection.sealed_key, connection.id.bytes)
    except CannotOpen as error:
        raise AppError(
            "key_unreadable",
            "The saved key can't be read, because the server's master key changed. Enter it again.",
            409,
        ) from error


async def save(db: AsyncSession) -> None:
    try:
        await db.commit()
    except IntegrityError as error:
        await db.rollback()
        if "uq_connections_user_id_name" not in str(error.orig):
            raise
        raise AppError(
            "name_taken", "You already have a connection with this name.", 409
        ) from error


async def all_connections(db: AsyncSession, user_id: uuid.UUID) -> list[Connection]:
    query = select(Connection).where(Connection.user_id == user_id)
    return list(await db.scalars(query.order_by(func.lower(Connection.name))))


async def get_connection(
    db: AsyncSession, user_id: uuid.UUID, connection_id: uuid.UUID, *, lock: bool = False
) -> Connection:
    query = select(Connection).where(Connection.id == connection_id, Connection.user_id == user_id)
    if lock:
        query = query.with_for_update()
    connection = await db.scalar(query)
    if connection is None:
        raise AppError("not_found", "This connection doesn't exist.", 404)
    return connection


async def create(db: AsyncSession, user: User, body: ConnectionIn, keys: KeyBox) -> Connection:
    key = body.api_key.get_secret_value() if body.api_key else None
    if body.preset == "custom":
        if body.base_url is None:
            raise invalid("base_url", "Enter the provider's address.")
        base_url = body.base_url
    else:
        if body.base_url is not None:
            raise invalid("base_url", "Only a custom connection has its own address.")
        if key is None:
            raise invalid("api_key", "Enter the key from this provider.")
        base_url = PRESET_URLS[body.preset]
    check_allowed(user, base_url)
    connection = Connection(
        id=uuid.uuid4(),
        user_id=user.id,
        base_url=base_url,
        checks={},
        **body.model_dump(exclude={"api_key", "base_url"}),
    )
    put_key(connection, key, keys)
    db.add(connection)
    await save(db)
    return connection


async def change(
    db: AsyncSession, user: User, connection_id: uuid.UUID, body: ConnectionPatch, keys: KeyBox
) -> Connection:
    connection = await get_connection(db, user.id, connection_id, lock=True)
    sent = body.model_fields_set
    outdated = {
        check
        for check, field in MODEL_FOR.items()
        if field in sent and getattr(body, field) != getattr(connection, field)
    }

    if "base_url" in sent and body.base_url != connection.base_url:
        if connection.preset != "custom":
            raise invalid("base_url", "Only a custom connection has its own address.")
        if connection.sealed_key and "api_key" not in sent:
            # Otherwise a stolen session could send the saved key to another server.
            raise AppError("key_needed", "Enter the key again, as the address is changing.", 422)
        check_allowed(user, body.base_url)
        connection.base_url = body.base_url
        outdated = set(MODEL_FOR)
    if "api_key" in sent:
        if body.api_key is None and connection.preset != "custom":
            raise invalid("api_key", "Enter the key from this provider.")
        put_key(connection, body.api_key.get_secret_value() if body.api_key else None, keys)
        outdated = set(MODEL_FOR)

    for field in sent - {"base_url", "api_key"}:
        setattr(connection, field, getattr(body, field))
    connection.checks = {
        check: result for check, result in connection.checks.items() if check not in outdated
    }
    await save(db)
    return connection


async def delete(db: AsyncSession, user_id: uuid.UUID, connection_id: uuid.UUID) -> None:
    # Locked, so no space can start using it between the question and the deletion.
    connection = await get_connection(db, user_id, connection_id, lock=True)
    uses = select(SpaceModel.space_id).where(SpaceModel.connection_id == connection.id)
    names = list(
        await db.scalars(select(Space.name).where(Space.id.in_(uses)).order_by(Space.name))
    )
    if names:
        raise AppError("in_use", f"Choose other models first in: {', '.join(names)}.", 409)
    await db.delete(connection)
    await db.commit()


async def keep_result(
    db: AsyncSession, tested: Connection, check: str, ok: bool, message: str
) -> CheckResult:
    """Remembers the result, unless the connection was changed or deleted during the check."""
    result = CheckResult(ok=ok, message=message, at=datetime.now(UTC))
    query = select(Connection).where(
        Connection.id == tested.id,
        Connection.base_url == tested.base_url,
        Connection.sealed_key.is_not_distinct_from(tested.sealed_key),
        getattr(Connection, MODEL_FOR[check]) == getattr(tested, MODEL_FOR[check]),
    )
    unchanged = await db.scalar(query.with_for_update())
    if unchanged:
        unchanged.checks = unchanged.checks | {check: result.model_dump(mode="json")}
        await db.commit()
    return result
