import uuid

from fastapi import APIRouter, Depends, Request

from app.auth import service
from app.auth.deps import require_admin
from app.auth.schemas import InviteOut, LinkOut, NewInviteOut, UserOut
from app.db import Db

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])


@router.post("/invites", status_code=201)
async def create_invite(request: Request, db: Db) -> NewInviteOut:
    invite, raw = await service.create_invite(db)
    await db.commit()
    origin = request.app.state.settings.public_origin
    return NewInviteOut(
        id=invite.id, url=f"{origin}/signup#invite={raw}", expires_at=invite.expires_at
    )


@router.get("/invites")
async def list_invites(db: Db) -> list[InviteOut]:
    return [InviteOut.model_validate(invite) for invite in await service.open_invites(db)]


@router.delete("/invites/{invite_id}", status_code=204)
async def cancel_invite(invite_id: uuid.UUID, db: Db) -> None:
    await service.cancel_invite(db, invite_id)
    await db.commit()


@router.get("/users")
async def list_users(db: Db) -> list[UserOut]:
    return [UserOut.model_validate(user) for user in await service.all_users(db)]


@router.post("/users/{user_id}/reset-link", status_code=201)
async def create_reset_link(user_id: uuid.UUID, request: Request, db: Db) -> LinkOut:
    user = await service.get_user(db, user_id)
    raw, expires_at = await service.create_reset(db, user)
    await db.commit()
    origin = request.app.state.settings.public_origin
    return LinkOut(url=service.reset_url(origin, raw), expires_at=expires_at)
