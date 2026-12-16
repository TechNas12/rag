from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.auth.admin import router as admin_router
from app.auth.routes import router as auth_router
from app.chat.routes import router as chat_router
from app.chat.runs import Runs
from app.config import Settings
from app.connections.routes import router as connections_router
from app.crypto import KeyBox
from app.db import make_engine
from app.documents.files import Files
from app.documents.routes import router as documents_router
from app.errors import install_error_handlers
from app.headers import ProtectiveHeaders
from app.origin import OriginCheck
from app.spaces.routes import router as spaces_router
from app.synopsis.routes import router as synopsis_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    yield
    await app.state.runs.stop_all()  # keeps what was written so far
    await app.state.engine.dispose()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    app = FastAPI(
        title="RAG workspace",
        lifespan=lifespan,
        openapi_url="/api/openapi.json" if settings.api_docs else None,
        docs_url="/api/docs",
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.keys = KeyBox(settings.master_key.get_secret_value())
    app.state.files = Files(settings.data_dir)
    app.state.runs = Runs()
    app.state.provider_transport = None  # tests put a fake provider here
    app.state.engine = make_engine(settings.database_url)
    app.state.sessions = async_sessionmaker(app.state.engine, expire_on_commit=False)
    install_error_handlers(app)
    app.add_middleware(OriginCheck, public_origin=settings.public_origin)
    app.add_middleware(ProtectiveHeaders)  # added last, so it also covers refusals above
    app.include_router(auth_router)
    app.include_router(admin_router)
    app.include_router(connections_router)
    app.include_router(spaces_router)
    app.include_router(documents_router)
    app.include_router(chat_router)
    app.include_router(synopsis_router)

    @app.get("/api/health")
    async def health(request: Request) -> JSONResponse:
        try:
            async with request.app.state.engine.connect() as connection:
                await connection.execute(text("select 1"))
        except (SQLAlchemyError, OSError):
            return JSONResponse({"status": "degraded", "database": "unreachable"}, 503)
        return JSONResponse({"status": "ok", "database": "ok"})

    return app
