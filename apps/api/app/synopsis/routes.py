import uuid

from fastapi import APIRouter

from app.auth.deps import CurrentUser
from app.chat.routes import ServicesDep
from app.db import Db
from app.synopsis import service
from app.synopsis.service import SynopsisOut

router = APIRouter(prefix="/api/spaces/{space_id}/synopsis", tags=["synopsis"])


@router.get("")
async def read_synopsis(space_id: uuid.UUID, user: CurrentUser, db: Db) -> SynopsisOut:
    return await service.read(db, user.id, space_id)


@router.post("")
async def write_synopsis(
    space_id: uuid.UUID, user: CurrentUser, db: Db, services: ServicesDep, again: bool = False
) -> SynopsisOut:
    """Asks the model only when the documents changed, or when told to write it `again`."""
    return await service.write(db, user.id, space_id, services, again)
