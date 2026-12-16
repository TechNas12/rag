import asyncio
import json
import os
from collections.abc import AsyncIterator
from dataclasses import asdict, dataclass

import httpx
import psycopg
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.config import Settings
from app.ingestion.pipeline import claim, process_document
from app.main import create_app
from app.services import Services

ORIGIN = "https://testserver"
ADMIN_URL = make_url(os.environ["DATABASE_URL"])
TEST_URL = ADMIN_URL.set(database="rag_test")


def url_string(url) -> str:
    return url.render_as_string(hide_password=False)


def settings_for(url, data_dir="/tmp/rag-tests") -> Settings:  # noqa: S108
    return Settings(
        database_url=url_string(url),
        public_origin=ORIGIN,
        master_key="5a" * 32,
        data_dir=data_dir,
        min_free_gb=0,
    )


def make_client(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url=ORIGIN, headers={"Origin": ORIGIN}
    )


@pytest.fixture(scope="session")
def test_database() -> None:
    admin = url_string(ADMIN_URL.set(drivername="postgresql"))
    with psycopg.connect(admin, autocommit=True) as connection:
        connection.execute("DROP DATABASE IF EXISTS rag_test WITH (FORCE)")
        connection.execute("CREATE DATABASE rag_test")
    config = Config("alembic.ini")
    config.attributes["database_url"] = url_string(TEST_URL)
    command.upgrade(config, "head")


@pytest.fixture
async def app(test_database, tmp_path):
    app = create_app(settings_for(TEST_URL, tmp_path))
    async with app.state.engine.begin() as connection:
        tables = (
            await connection.execute(
                text(
                    "select tablename from pg_tables "
                    "where schemaname = 'public' and tablename <> 'alembic_version'"
                )
            )
        ).scalars()
        names = ", ".join(f'"{name}"' for name in tables)
        if names:
            await connection.execute(text(f"truncate {names} restart identity cascade"))
    yield app
    await app.state.runs.stop_all()
    await app.state.engine.dispose()


@pytest.fixture
async def client(app) -> AsyncIterator[httpx.AsyncClient]:
    async with make_client(app) as client:
        yield client


@pytest.fixture
async def db(app):
    async with app.state.sessions() as session:
        yield session


@pytest.fixture
async def app_with_unreachable_db(test_database, unused_tcp_port):
    """An app whose database address refuses connections until restore_db() is awaited."""
    app = create_app(settings_for(TEST_URL.set(host="127.0.0.1", port=unused_tcp_port)))
    servers: list[asyncio.Server] = []

    async def pipe(reader, writer):
        try:
            while data := await reader.read(65536):
                writer.write(data)
                await writer.drain()
        except ConnectionError:
            pass
        finally:
            writer.close()

    async def forward(reader, writer):
        up_reader, up_writer = await asyncio.open_connection(TEST_URL.host, TEST_URL.port or 5432)
        await asyncio.gather(pipe(reader, up_writer), pipe(up_reader, writer))

    async def restore_db():
        servers.append(await asyncio.start_server(forward, "127.0.0.1", unused_tcp_port))

    async with make_client(app) as client:
        yield client, restore_db
    await app.state.engine.dispose()
    for server in servers:
        server.close()
        await server.wait_closed()


@pytest.fixture
async def new_client(app) -> AsyncIterator[httpx.AsyncClient]:
    async with make_client(app) as client:
        yield client


@pytest.fixture
async def third_client(app) -> AsyncIterator[httpx.AsyncClient]:
    async with make_client(app) as client:
        yield client


@pytest.fixture
def count_users(app):
    async def count() -> int:
        async with app.state.engine.connect() as connection:
            return (await connection.execute(text("select count(*) from users"))).scalar_one()

    return count


async def raw_post(client, path, *, json, headers) -> httpx.Response:
    """POST without the Origin header that make_client presets."""
    request = client.build_request("POST", path, json=json)
    del request.headers["Origin"]
    request.headers.update(headers)
    return await client.send(request)


@dataclass
class Account:
    username: str
    email: str
    password: str


@pytest.fixture
async def account(client) -> Account:
    """An existing account, signed out."""
    details = Account("sanket", "me@example.com", "correct horse 1")
    response = await client.post("/api/auth/signup", json=asdict(details))
    assert response.status_code == 201
    await client.post("/api/auth/logout")
    return details


@pytest.fixture
def age_attempts(app):
    async def age(minutes: int) -> None:
        async with app.state.engine.begin() as connection:
            await connection.execute(
                text("update login_attempts set at = at - make_interval(mins => :minutes)"),
                {"minutes": minutes},
            )

    return age


@pytest.fixture
async def admin(app, client, account) -> AsyncIterator[httpx.AsyncClient]:
    async with make_client(app) as admin:
        body = {"identifier": account.username, "password": account.password}
        assert (await admin.post("/api/auth/login", json=body)).status_code == 200
        yield admin


@pytest.fixture
def make_invite(admin):
    async def make() -> str:
        response = await admin.post("/api/admin/invites")
        assert response.status_code == 201
        return response.json()["url"].split("#invite=")[1]

    return make


@pytest.fixture
async def invite_token(make_invite) -> str:
    return await make_invite()


@pytest.fixture
async def member(app, make_invite) -> AsyncIterator[httpx.AsyncClient]:
    """A signed-in account that isn't an admin."""
    async with make_client(app) as member:
        body = {
            "username": "member",
            "email": "member@example.com",
            "password": "member password 1",
            "invite_token": await make_invite(),
        }
        assert (await member.post("/api/auth/signup", json=body)).status_code == 201
        yield member


@pytest.fixture
def make_reset_token(admin, member):
    async def make() -> str:
        user_id = (await member.get("/api/auth/me")).json()["id"]
        response = await admin.post(f"/api/admin/users/{user_id}/reset-link")
        assert response.status_code == 201
        return response.json()["url"].split("#token=")[1]

    return make


@pytest.fixture
async def member_reset_token(make_reset_token) -> str:
    return await make_reset_token()


KEY = "provider-key-for-tests-abcd"
MODELS = {
    "chat_model": "chat-1",
    "embedding_model": "embed-1",
    "transcription_model": "hear-1",
    "vision_model": "see-1",
}
CONNECTION = {"name": "Work", "preset": "openai", "api_key": KEY, **MODELS}


class FakeProvider:
    """Answers like a well-behaved provider. Tests change `replies` to make it misbehave."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.replies: dict[str, httpx.Response] = {}
        self.answer = ["Two mon", "ths [", "1]."]

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        path = request.url.path.removeprefix("/v1").removeprefix("/api/v1")
        if path in self.replies:
            return self.replies[path]
        if path == "/embeddings":
            body = json.loads(request.content)
            numbers = [0.1] * body.get("dimensions", 1536)
            data = [{"index": place, "embedding": numbers} for place in range(len(body["input"]))]
            return httpx.Response(200, json={"data": data})
        if path == "/audio/transcriptions":
            return httpx.Response(200, json={"text": ""})
        body = json.loads(request.content)
        if "tools" in body:
            call = {"function": {"name": "open_page", "arguments": '{"page": 7}'}}
            message = {"content": None, "tool_calls": [call]}
        else:
            message = {"content": "Red." if "image_url" in str(body) else "ready"}
        if body.get("stream"):
            return streamed(self.answer)
        return httpx.Response(200, json={"choices": [{"message": message}]})


async def finish_answers(app) -> None:
    runs = list(app.state.runs._runs.values())
    await asyncio.gather(*(run.task for run in runs))


def streamed(parts: list[str], end: str = "data: [DONE]\n\n") -> httpx.Response:
    chunks = [{"choices": [{"delta": {"content": part}}]} for part in parts]
    chunks.append({"choices": [], "usage": {"prompt_tokens": 50, "completion_tokens": 7}})
    lines = "".join(f"data: {json.dumps(chunk)}\n\n" for chunk in chunks)
    return httpx.Response(200, text=lines + end, headers={"content-type": "text/event-stream"})


@pytest.fixture
def provider(app) -> FakeProvider:
    fake = FakeProvider()
    app.state.provider_transport = httpx.MockTransport(fake)
    return fake


@pytest.fixture
async def connection(admin, provider) -> dict:
    response = await admin.post("/api/connections", json=CONNECTION)
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
async def space(admin, connection) -> dict:
    response = await admin.post("/api/spaces", json={"name": "Flat", "description": "Lease"})
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def upload(admin, space):
    """Sends a whole file the way the browser does, and returns the document."""

    async def send(name: str, content: bytes, replaces: str | None = None) -> dict:
        body = {"name": name, "size": len(content), "replaces_id": replaces}
        started = await admin.post(f"/api/spaces/{space['id']}/documents", json=body)
        assert started.status_code == 201, started.text
        path = f"/api/documents/{started.json()['id']}"
        sent = await admin.put(f"{path}/upload?offset=0", content=content)
        assert sent.status_code == 200, sent.text
        finished = await admin.post(f"{path}/finish")
        assert finished.status_code == 200, finished.text
        return finished.json()["document"]

    return send


@pytest.fixture
def services(app, provider) -> Services:
    return Services(
        app.state.sessions, app.state.files, app.state.keys, app.state.provider_transport
    )


@pytest.fixture
def prepare(services):
    """Does the worker's job for everything that is waiting."""

    async def run() -> None:
        while document_id := await claim(services.sessions):
            await process_document(services, document_id)

    return run
