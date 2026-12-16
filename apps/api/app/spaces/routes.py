import uuid

from fastapi import APIRouter, Request
from sqlalchemy import select

from app.auth.deps import CurrentUser
from app.db import Db
from app.documents.models import Document
from app.spaces import service
from app.spaces.schemas import SpaceIn, SpaceOut, SpacePatch

router = APIRouter(prefix="/api/spaces", tags=["spaces"])


@router.get("")
async def list_spaces(user: CurrentUser, db: Db) -> list[SpaceOut]:
    return [service.to_out(space) for space in await service.all_spaces(db, user.id)]


@router.post("", status_code=201)
async def create_space(body: SpaceIn, user: CurrentUser, db: Db) -> SpaceOut:
    return service.to_out(await service.create(db, user.id, body))


@router.get("/{space_id}")
async def get_space(space_id: uuid.UUID, user: CurrentUser, db: Db) -> SpaceOut:
    return service.to_out(await service.get_space(db, user.id, space_id))


@router.patch("/{space_id}")
async def change_space(
    space_id: uuid.UUID, body: SpacePatch, user: CurrentUser, db: Db
) -> SpaceOut:
    return service.to_out(await service.change(db, user.id, space_id, body))


@router.delete("/{space_id}", status_code=204)
async def delete_space(space_id: uuid.UUID, user: CurrentUser, request: Request, db: Db) -> None:
    space = await service.get_space(db, user.id, space_id)
    documents = list(await db.scalars(select(Document.id).where(Document.space_id == space_id)))
    await db.delete(space)
    await db.commit()
    for document_id in documents:
        request.app.state.files.remove(document_id)
