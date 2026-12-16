import httpx
import pytest

from app.auth import routes
from app.config import Settings
from app.main import create_app
from tests.conftest import ORIGIN, TEST_URL, raw_post, url_string

PROTECTIVE = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "same-origin",
}


def protective_headers(response: httpx.Response) -> dict[str, str | None]:
    return {name: response.headers.get(name) for name in PROTECTIVE}


async def test_database_outage_is_explained_on_every_address(app_with_unreachable_db):
    client, restore_db = app_with_unreachable_db
    login = {"identifier": "sanket", "password": "wrong password"}
    for response in [
        await client.get("/api/auth/signup-status"),
        await client.post("/api/auth/login", json=login),
    ]:
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "database_unavailable"
        assert "database isn't ready" in response.json()["error"]["message"]
    await restore_db()
    assert (await client.get("/api/auth/signup-status")).status_code == 200


async def test_every_kind_of_response_has_protective_headers(app, client, monkeypatch):
    assert protective_headers(await client.get("/api/health")) == PROTECTIVE
    assert protective_headers(await client.get("/api/nope")) == PROTECTIVE
    refused = await raw_post(client, "/api/auth/logout", json={}, headers={})
    assert refused.status_code == 403
    assert protective_headers(refused) == PROTECTIVE

    async def broken(_db):
        raise RuntimeError("a bug")

    monkeypatch.setattr(routes.service, "signup_is_open", broken)
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url=ORIGIN) as outside:
        crashed = await outside.get("/api/auth/signup-status")
    assert crashed.status_code == 500
    assert protective_headers(crashed) == PROTECTIVE


@pytest.mark.parametrize("path", ["/api/docs", "/api/openapi.json"])
@pytest.mark.parametrize(
    ("settings", "status"), [({"api_docs": False}, 404), ({"api_docs": True}, 200)]
)
async def test_api_docs_are_off_unless_turned_on(path, settings, status):
    app = create_app(Settings(database_url=url_string(TEST_URL), public_origin=ORIGIN, **settings))
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url=ORIGIN) as client:
        assert (await client.get(path)).status_code == status


def test_api_docs_setting_defaults_to_off(monkeypatch):
    monkeypatch.delenv("API_DOCS", raising=False)
    assert Settings(database_url="x", public_origin=ORIGIN).api_docs is False
