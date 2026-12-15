from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

from app.errors import error_response

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


class OriginCheck:
    """Refuses changes that don't come from our own pages.

    Scheme, host and port must all match. The port matters because other apps on the
    same hostname receive, and could reuse, the browser's cookies for that hostname.
    """

    def __init__(self, app: ASGIApp, public_origin: str) -> None:
        self.app = app
        self.public_origin = public_origin

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] not in SAFE_METHODS:
            if Headers(scope=scope).get("origin") != self.public_origin:
                response = error_response(
                    "bad_origin",
                    "This request didn't come from the app. Reload and try again.",
                    403,
                )
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
