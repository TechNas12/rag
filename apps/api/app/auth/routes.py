from fastapi import APIRouter, Request, Response

from app.auth import service
from app.auth.deps import COOKIE, CurrentUser, set_session_cookie
from app.auth.models import User
from app.auth.ratelimit import client_address
from app.auth.schemas import ChangePasswordIn, LoginIn, ResetIn, SignupIn, SignupStatus, UserOut
from app.db import Db

router = APIRouter(prefix="/api/auth", tags=["auth"])


async def sign_in_as(db: Db, request: Request, response: Response, user: User) -> None:
    days = request.app.state.settings.session_days
    raw = await service.create_session(db, user, days)
    await db.commit()
    set_session_cookie(response, raw, days)


@router.get("/signup-status")
async def signup_status(db: Db) -> SignupStatus:
    return SignupStatus(open=await service.signup_is_open(db))


@router.post("/signup", status_code=201)
async def signup(details: SignupIn, request: Request, response: Response, db: Db) -> UserOut:
    user = await service.sign_up(db, details)
    await sign_in_as(db, request, response, user)
    return UserOut.model_validate(user)


@router.post("/login")
async def login(details: LoginIn, request: Request, response: Response, db: Db) -> UserOut:
    user = await service.log_in(db, details, client_address(request))
    await sign_in_as(db, request, response, user)
    return UserOut.model_validate(user)


@router.post("/reset", status_code=204)
async def reset(details: ResetIn, db: Db) -> None:
    await service.reset_password(db, details.token, details.password)
    await db.commit()


@router.post("/password", status_code=204)
async def change_password(
    details: ChangePasswordIn, request: Request, user: CurrentUser, db: Db
) -> None:
    await service.change_password(
        db,
        user,
        details.current_password,
        details.new_password,
        request.cookies[COOKIE],
        client_address(request),
    )
    await db.commit()


@router.get("/me")
async def me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response, db: Db) -> None:
    if raw := request.cookies.get(COOKIE):
        await service.end_session(db, raw)
        await db.commit()
    response.delete_cookie(COOKIE, path="/", secure=True, httponly=True, samesite="lax")
