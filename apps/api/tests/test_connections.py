import json
import uuid

import httpx
import pytest
from sqlalchemy import text

KEY = "provider-key-for-tests-abcd"
MODELS = {
    "chat_model": "chat-1",
    "embedding_model": "embed-1",
    "transcription_model": "hear-1",
    "vision_model": "see-1",
}
BODY = {"name": "Work", "preset": "openai", "api_key": KEY, **MODELS}
CUSTOM = {"name": "Mine", "preset": "custom", "base_url": "https://llm.example/v1/"}


class FakeProvider:
    """Answers like a well-behaved provider. Tests change `replies` to make it misbehave."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.replies: dict[str, httpx.Response] = {}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        path = request.url.path.removeprefix("/v1").removeprefix("/api/v1")
        if path in self.replies:
            return self.replies[path]
        if path == "/models":
            return httpx.Response(200, json={"data": [{"id": "b"}, {"id": "models/a"}, {"x": 1}]})
        if path == "/embeddings":
            size = json.loads(request.content).get("dimensions", 1536)
            return httpx.Response(200, json={"data": [{"embedding": [0.1] * size}]})
        if path == "/audio/transcriptions":
            return httpx.Response(200, json={"text": ""})
        body = json.loads(request.content)
        if "tools" in body:
            call = {"function": {"name": "open_page", "arguments": '{"page": 7}'}}
            message = {"content": None, "tool_calls": [call]}
        else:
            message = {"content": "Red." if "image_url" in str(body) else "ready"}
        return httpx.Response(200, json={"choices": [{"message": message}]})


@pytest.fixture
def provider(app) -> FakeProvider:
    fake = FakeProvider()
    app.state.provider_transport = httpx.MockTransport(fake)
    return fake


@pytest.fixture
async def connection(admin, provider) -> dict:
    response = await admin.post("/api/connections", json=BODY)
    assert response.status_code == 201, response.text
    return response.json()


async def check(client, connection, name) -> dict:
    response = await client.post(f"/api/connections/{connection['id']}/checks/{name}")
    assert response.status_code == 200, response.text
    return response.json()


async def test_a_saved_key_is_never_shown_again(admin, connection, db):
    assert connection["key_hint"] == "abcd"
    assert connection["base_url"] == "https://api.openai.com/v1"
    listed = await admin.get("/api/connections")
    assert listed.json() == [connection]
    assert KEY not in listed.text
    stored = (await db.execute(text("select connections::text from connections"))).scalar_one()
    assert KEY not in stored and KEY.encode().hex() not in stored


@pytest.mark.parametrize("name", ["chat", "tools", "embedding", "transcription", "vision"])
async def test_each_ability_is_checked_and_remembered(admin, connection, provider, name):
    result = await check(admin, connection, name)
    assert result["ok"] is True, result
    assert provider.requests[-1].headers["authorization"] == f"Bearer {KEY}"
    listed = (await admin.get("/api/connections")).json()[0]
    assert listed["checks"] == {name: result}


async def test_the_embedding_size_is_asked_for_and_measured(admin, connection, provider):
    provider.replies["/embeddings"] = httpx.Response(
        200, json={"data": [{"embedding": [0.1] * 768}]}
    )
    result = await check(admin, connection, "embedding")
    assert result["ok"] is False
    assert "768" in result["message"] and "1,024" in result["message"]


async def test_a_model_that_refuses_a_size_is_tried_without_one(admin, connection, app):
    def reply(request):
        if "dimensions" in json.loads(request.content):
            return httpx.Response(400, json={"error": {"message": "dimensions not supported"}})
        return httpx.Response(200, json={"data": [{"embedding": [0.1] * 1024}]})

    app.state.provider_transport = httpx.MockTransport(reply)
    assert (await check(admin, connection, "embedding"))["ok"] is True


async def test_a_model_that_ignores_tools_fails_only_that_check(admin, connection, provider):
    provider.replies["/chat/completions"] = httpx.Response(
        200, json={"choices": [{"message": {"content": "I would open page 7"}}]}
    )
    assert (await check(admin, connection, "tools"))["ok"] is False
    assert (await check(admin, connection, "chat"))["ok"] is True


async def test_a_model_that_cannot_see_fails_the_picture_check(admin, connection, provider):
    provider.replies["/chat/completions"] = httpx.Response(
        200, json={"choices": [{"message": {"content": "I can't see pictures"}}]}
    )
    assert (await check(admin, connection, "vision"))["ok"] is False


@pytest.mark.parametrize(
    "reply", [{}, {"choices": []}, {"choices": [{"message": None}]}, {"data": [1]}]
)
async def test_half_empty_replies_fail_the_check_politely(admin, connection, provider, reply):
    for path in ("/chat/completions", "/embeddings", "/audio/transcriptions"):
        provider.replies[path] = httpx.Response(200, json=reply)
    for name in ("chat", "tools", "embedding", "transcription", "vision"):
        assert (await check(admin, connection, name))["ok"] is False


async def test_openrouter_gets_recordings_in_its_own_format(admin, provider):
    body = BODY | {"name": "Router", "preset": "openrouter"}
    made = (await admin.post("/api/connections", json=body)).json()
    assert (await check(admin, made, "transcription"))["ok"] is True
    sent = json.loads(provider.requests[-1].content)
    assert sent["input_audio"]["format"] == "wav" and sent["input_audio"]["data"]


async def test_a_check_without_a_model_says_so(admin, provider):
    made = (await admin.post("/api/connections", json=BODY | {"vision_model": " "})).json()
    assert made["vision_model"] is None
    response = await admin.post(f"/api/connections/{made['id']}/checks/vision")
    assert response.json()["error"]["code"] == "no_model"
    assert provider.requests == []


async def test_models_are_listed_for_choosing(admin, connection, provider):
    response = await admin.get(f"/api/connections/{connection['id']}/models")
    assert response.json() == {"models": ["a", "b"]}
    provider.replies["/models"] = httpx.Response(401, json={})
    response = await admin.get(f"/api/connections/{connection['id']}/models")
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "provider_error"


async def test_changing_a_model_forgets_only_its_checks(admin, connection):
    for name in ("chat", "tools", "embedding"):
        await check(admin, connection, name)
    path = f"/api/connections/{connection['id']}"
    changed = (await admin.patch(path, json={"chat_model": "chat-2"})).json()
    assert list(changed["checks"]) == ["embedding"]
    renamed = (await admin.patch(path, json={"name": "Home"})).json()
    assert list(renamed["checks"]) == ["embedding"] and renamed["key_hint"] == "abcd"
    rekeyed = (await admin.patch(path, json={"api_key": "another-long-key-wxyz"})).json()
    assert rekeyed["checks"] == {} and rekeyed["key_hint"] == "wxyz"


async def test_a_new_address_needs_the_key_again(admin, provider):
    made = (await admin.post("/api/connections", json=CUSTOM | {"api_key": KEY})).json()
    assert made["base_url"] == "https://llm.example/v1"
    path = f"/api/connections/{made['id']}"
    response = await admin.patch(path, json={"base_url": "https://elsewhere.example"})
    assert response.json()["error"]["code"] == "key_needed"
    both = {"base_url": "https://elsewhere.example", "api_key": KEY}
    assert (await admin.patch(path, json=both)).json()["base_url"] == "https://elsewhere.example"


async def test_a_custom_connection_may_have_no_key(admin, provider):
    made = (await admin.post("/api/connections", json=CUSTOM | {"chat_model": "m"})).json()
    assert made["key_hint"] is None
    assert (await check(admin, made, "chat"))["ok"] is True
    assert "authorization" not in provider.requests[-1].headers


async def test_only_the_admin_may_point_at_the_home_network(admin, member, provider):
    for address in (
        "http://llm.example",
        "https://192.168.1.4/v1",
        "https://[::1]/v1",
        "https://localhost",
    ):
        body = CUSTOM | {"base_url": address, "name": address}
        refused = await member.post("/api/connections", json=body)
        assert refused.json()["error"]["code"] == "address_not_allowed", address
        assert (await admin.post("/api/connections", json=body)).status_code == 201, address


@pytest.mark.parametrize(
    "change",
    [
        {"name": "  "},
        {"preset": "other"},
        {"api_key": None},
        {"api_key": "has a space in it"},
        {"api_key": "line\nbreak-in-the-key"},
        {"chat_model": "x" * 201},
        {"chat_model": "nul\x00"},
        {"base_url": "https://elsewhere.example"},
        {"preset": "custom"},
        {"preset": "custom", "base_url": "ftp://x.example"},
        {"preset": "custom", "base_url": "https://me:pw@x.example"},
        {"preset": "custom", "base_url": "https://x.example/v1?key=1"},
        {"preset": "custom", "base_url": "https://x.example:99999/v1"},
        {"preset": "custom", "base_url": "nonsense"},
    ],
)
async def test_bad_details_are_refused(admin, change):
    response = await admin.post("/api/connections", json=BODY | change)
    assert response.status_code == 422, response.text
    assert KEY not in response.text


async def test_names_are_unique_for_one_person(admin, member, connection):
    again = await admin.post("/api/connections", json=BODY | {"name": "work"})
    assert again.json()["error"]["code"] == "name_taken"
    assert (await member.post("/api/connections", json=BODY)).status_code == 201


async def test_a_changed_master_key_asks_for_the_key_again(admin, connection, app):
    from app.crypto import KeyBox

    app.state.keys = KeyBox("ab" * 32)
    response = await admin.post(f"/api/connections/{connection['id']}/checks/chat")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "key_unreadable"


async def test_no_database_connection_is_held_during_a_check(admin, connection, app):
    async def reply(_):
        assert app.state.engine.pool.checkedout() == 0
        return httpx.Response(200, json={"choices": [{"message": {"content": "ready"}}]})

    app.state.provider_transport = httpx.MockTransport(reply)
    result = await check(admin, connection, "chat")
    assert result["ok"] is True, result


async def test_a_result_for_an_old_model_is_not_kept(admin, connection, app):
    path = f"/api/connections/{connection['id']}"

    async def reply(_):
        assert (await admin.patch(path, json={"chat_model": "chat-2"})).status_code == 200
        return httpx.Response(200, json={"choices": [{"message": {"content": "ready"}}]})

    app.state.provider_transport = httpx.MockTransport(reply)
    await check(admin, connection, "chat")
    assert (await admin.get("/api/connections")).json()[0]["checks"] == {}


async def test_deleting_a_connection(admin, connection):
    path = f"/api/connections/{connection['id']}"
    assert (await admin.delete(path)).status_code == 204
    assert (await admin.delete(path)).status_code == 404
    assert (await admin.patch(f"/api/connections/{uuid.uuid4()}", json={})).status_code == 404
