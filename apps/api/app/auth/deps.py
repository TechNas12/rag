from typing import Annotated

from fastapi import Depends, Request, Response

from app.auth.models import User
from app.auth.service import extend_session, find_session
from app.db import Db
from app.errors import AppError

COOKIE = "__Host-rag_session"


def set_session_cookie(response: Response, raw: str, days: int) -> None:
    response.set_cookie(
        COOKIE, raw, max_age=days * 86400, path="/", secure=True, httponly=True, samesite="lax"
    )


async def current_user(request: Request, response: Response, db: Db) -> User:
    raw = request.cookies.get(COOKIE)
    session = await find_session(db, raw) if raw else None
    if raw is None or session is None:
        raise AppError("not_signed_in", "Sign in to continue.", 401)
    days = request.app.state.settings.session_days
    if await extend_session(db, session, days):
        set_session_cookie(response, raw, days)
    return session.user


CurrentUser = Annotated[User, Depends(current_user)]


async def require_admin(user: CurrentUser) -> User:
    if not user.is_admin:
        raise AppError("admin_only", "Only an admin can do this.", 403)
    return user
