import uuid

from fastapi import APIRouter, Request

from app.auth.deps import CurrentUser
from app.auth.models import User
from app.connections import service
from app.connections.models import Connection
from app.connections.schemas import (
    CheckResult,
    ConnectionIn,
    ConnectionOut,
    ConnectionPatch,
    ModelsOut,
)
from app.db import Db
from app.errors import AppError
from app.providers.checks import CHECKS, Check, list_models
from app.providers.client import ProviderClient, ProviderError

router = APIRouter(prefix="/api/connections", tags=["connections"])


def client_for(request: Request, user: User, connection: Connection) -> ProviderClient:
    return ProviderClient(
        connection.base_url,
        service.open_key(connection, request.app.state.keys),
        allow_private=user.is_admin,
        transport=request.app.state.provider_transport,
    )


@router.get("")
async def list_connections(user: CurrentUser, db: Db) -> list[ConnectionOut]:
    found = await service.all_connections(db, user.id)
    return [ConnectionOut.model_validate(connection) for connection in found]


@router.post("", status_code=201)
async def create_connection(
    body: ConnectionIn, user: CurrentUser, request: Request, db: Db
) -> ConnectionOut:
    made = await service.create(db, user, body, request.app.state.keys)
    return ConnectionOut.model_validate(made)


@router.patch("/{connection_id}")
async def change_connection(
    connection_id: uuid.UUID, body: ConnectionPatch, user: CurrentUser, request: Request, db: Db
) -> ConnectionOut:
    changed = await service.change(db, user, connection_id, body, request.app.state.keys)
    return ConnectionOut.model_validate(changed)


@router.delete("/{connection_id}", status_code=204)
async def delete_connection(connection_id: uuid.UUID, user: CurrentUser, db: Db) -> None:
    await db.delete(await service.get_connection(db, user.id, connection_id))
    await db.commit()


@router.get("/{connection_id}/models")
async def list_connection_models(
    connection_id: uuid.UUID, user: CurrentUser, request: Request, db: Db
) -> ModelsOut:
    client = client_for(request, user, await service.get_connection(db, user.id, connection_id))
    await db.commit()  # gives the database connection back while the provider answers
    try:
        return ModelsOut(models=await list_models(client))
    except ProviderError as error:
        raise AppError("provider_error", str(error), 502) from error


@router.post("/{connection_id}/checks/{check}")
async def check_connection(
    connection_id: uuid.UUID, check: Check, user: CurrentUser, request: Request, db: Db
) -> CheckResult:
    connection = await service.get_connection(db, user.id, connection_id)
    model = getattr(connection, service.MODEL_FOR[check])
    if model is None:
        raise AppError("no_model", "Choose a model for this first.", 409)
    client = client_for(request, user, connection)
    db.expunge(connection)  # stays as it was, to compare with afterwards
    await db.commit()  # gives the database connection back while the provider answers
    try:
        ok, message = True, await CHECKS[check](client, model)
    except ProviderError as error:
        ok, message = False, str(error)
    return await service.keep_result(db, connection, check, ok, message)
