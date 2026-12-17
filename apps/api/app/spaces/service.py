import uuid

import httpx
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User
from app.connections.models import Connection
from app.connections.service import all_connections, open_key
from app.crypto import KeyBox
from app.errors import AppError
from app.providers.client import ProviderClient
from app.spaces.models import Space, SpaceModel
from app.spaces.schemas import (
    ModelChoice,
    Role,
    SpaceIn,
    SpaceModels,
    SpaceOut,
    SpacePatch,
    SpaceSettings,
)

# What a new space takes from the person's connections.
FIELD_FOR: dict[Role, str] = {
    "chat": "chat_model",
    "helper": "chat_model",
    "embedding": "embedding_model",
    "transcription": "transcription_model",
    "vision": "vision_model",
}


def to_out(space: Space) -> SpaceOut:
    chosen = {
        use.role: ModelChoice(connection_id=use.connection_id, model=use.model)
        for use in space.models
    }
    return SpaceOut(
        id=space.id,
        name=space.name,
        description=space.description,
        settings=SpaceSettings.model_validate(space.settings),
        models=SpaceModels(**chosen),
    )


async def save(db: AsyncSession) -> None:
    try:
        await db.commit()
    except IntegrityError as error:
        await db.rollback()
        reason = str(error.orig)
        if "uq_spaces_user_id_name" in reason:
            raise AppError("name_taken", "You already have a space with this name.", 409) from error
        if "fk_space_models_connection_id" in reason:
            raise connection_gone() from error
        raise


def connection_gone() -> AppError:
    return AppError("not_found", "This connection doesn't exist any more. Choose another.", 404)


async def all_spaces(db: AsyncSession, user_id: uuid.UUID) -> list[Space]:
    query = select(Space).where(Space.user_id == user_id).order_by(func.lower(Space.name))
    return list(await db.scalars(query))


async def get_space(
    db: AsyncSession, user_id: uuid.UUID, space_id: uuid.UUID, *, lock: bool = False
) -> Space:
    query = select(Space).where(Space.id == space_id, Space.user_id == user_id)
    space = await db.scalar(query.with_for_update() if lock else query)
    if space is None:
        raise AppError("not_found", "This space doesn't exist.", 404)
    return space


def put_models(space: Space, models: SpaceModels) -> None:
    saved = {use.role: use for use in space.models}
    uses = []
    for role in SpaceModels.model_fields:
        choice = getattr(models, role)
        if choice is None:
            continue
        use = saved.get(role) or SpaceModel(role=role)
        use.connection_id, use.model = choice.connection_id, choice.model
        uses.append(use)
    space.models = uses


async def create(db: AsyncSession, user_id: uuid.UUID, body: SpaceIn) -> Space:
    connections = await all_connections(db, user_id)
    space = Space(
        user_id=user_id,
        name=body.name,
        description=body.description,
        settings=SpaceSettings().model_dump(),
        models=[],
    )
    models = SpaceModels()
    for role, field in FIELD_FOR.items():
        for connection in connections:
            if model := getattr(connection, field):
                setattr(models, role, ModelChoice(connection_id=connection.id, model=model))
                break
    put_models(space, models)
    db.add(space)
    await save(db)
    return space


async def model_for(
    db: AsyncSession,
    space: Space,
    role: Role,
    keys: KeyBox,
    transport: httpx.AsyncBaseTransport | None,
) -> tuple[ProviderClient, str]:
    """The model this space uses for one kind of work, and the way to call it."""
    use = next((use for use in space.models if use.role == role), None)
    if use is None:
        kind = {"chat": "an answering", "embedding": "an embedding"}.get(role, f"a {role}")
        raise AppError("no_model", f"Choose {kind} model in this space's settings first.", 409)
    connection = await db.get_one(Connection, use.connection_id)
    owner = await db.get_one(User, space.user_id)
    client = ProviderClient(
        connection.base_url,
        open_key(connection, keys),
        allow_private=owner.is_admin,
        transport=transport,
    )
    return client, use.model


async def change(
    db: AsyncSession, user_id: uuid.UUID, space_id: uuid.UUID, body: SpacePatch
) -> Space:
    space = await get_space(db, user_id, space_id, lock=True)
    sent = body.model_fields_set
    if "name" in sent:
        space.name = body.name
    if "description" in sent:
        space.description = body.description
    if "settings" in sent:
        space.settings = body.settings.model_dump()
    if "models" in sent:
        mine = {connection.id for connection in await all_connections(db, user_id)}
        for role in SpaceModels.model_fields:
            choice = getattr(body.models, role)
            if choice and choice.connection_id not in mine:
                raise connection_gone()
        put_models(space, body.models)
    await save(db)
    return space
