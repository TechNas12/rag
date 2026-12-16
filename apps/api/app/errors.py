import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from starlette.exceptions import HTTPException

from app.headers import PROTECTIVE_HEADERS

log = logging.getLogger(__name__)

HTTP_ERRORS = {
    404: ("not_found", "This address doesn't exist."),
    405: ("method_not_allowed", "This address doesn't support that action."),
}


class AppError(Exception):
    def __init__(
        self, code: str, message: str, status: int, headers: dict[str, str] | None = None
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.headers = headers


def error_response(
    code: str, message: str, status: int, headers: dict[str, str] | None = None
) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status, headers)


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error(_: Request, error: AppError) -> JSONResponse:
        return error_response(error.code, error.message, error.status, error.headers)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, error: HTTPException) -> JSONResponse:
        code, message = HTTP_ERRORS.get(error.status_code, ("http_error", str(error.detail)))
        return error_response(code, message, error.status_code, error.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
        first = error.errors()[0]
        field = str(first["loc"][-1]) if first["loc"] else "request"
        message = str(first["msg"]).removeprefix("Value error, ")
        return error_response("invalid_input", f"{field}: {message}", 422)

    @app.exception_handler(OperationalError)
    @app.exception_handler(InterfaceError)
    @app.exception_handler(PoolTimeoutError)
    async def database_unavailable(_: Request, error: Exception) -> JSONResponse:
        log.error("Database unavailable: %s", error)
        return error_response(
            "database_unavailable", "The database isn't ready. Try again in a minute.", 503
        )

    @app.exception_handler(Exception)
    async def unexpected_error(_: Request, error: Exception) -> JSONResponse:
        log.error("Unhandled error", exc_info=error)
        # Starlette sends this one from outside our middleware, so it needs the headers here.
        message = "Something went wrong on the server. Try again."
        return error_response("server_error", message, 500, PROTECTIVE_HEADERS)
