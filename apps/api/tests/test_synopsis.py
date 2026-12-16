import asyncio
import json

import httpx
import pytest


@pytest.fixture
def path(space) -> str:
    return f"/api/spaces/{space['id']}/synopsis"


def asked(provider) -> list[str]:
    """What was sent to the model each time a synopsis was written."""
    return [
        json.loads(request.content)["messages"][-1]["content"]
        for request in provider.requests
        if request.url.path.endswith("/chat/completions")
    ]


async def test_a_synopsis_is_written_once_and_kept(admin, path, upload, prepare, provider):
    assert (await admin.get(path)).json() == {"text": None, "needs_writing": False}
    await upload("lease.md", b"# Notice\n\nGive two months of notice.")
    assert (await admin.get(path)).json()["needs_writing"] is False  # still being prepared
    await prepare()
    assert (await admin.get(path)).json() == {"text": None, "needs_writing": True}
    written = {"text": "ready", "needs_writing": False}
    assert (await admin.post(path)).json() == written
    assert (await admin.post(path)).json() == written
    assert (await admin.get(path)).json() == written
    [sent] = asked(provider)
    assert "lease.md" in sent and "Give two months of notice." in sent


async def test_it_is_written_again_when_documents_change(admin, path, upload, prepare, provider):
    first = await upload("a.txt", b"one")
    await prepare()
    await admin.post(path)
    await upload("b.txt", b"two")
    await prepare()
    assert (await admin.get(path)).json() == {"text": "ready", "needs_writing": True}
    await admin.post(path)
    assert len(asked(provider)) == 2 and "b.txt" in asked(provider)[1]
    await admin.delete(f"/api/documents/{first['id']}")
    assert (await admin.get(path)).json()["needs_writing"] is True
    await admin.post(path)
    await admin.post(path, params={"again": True})
    assert len(asked(provider)) == 4


async def test_nothing_is_shown_or_asked_without_documents(admin, path, upload, prepare, provider):
    document = await upload("a.txt", b"one")
    await prepare()
    await admin.post(path)
    await admin.delete(f"/api/documents/{document['id']}")
    empty = {"text": None, "needs_writing": False}
    assert (await admin.get(path)).json() == empty
    assert (await admin.post(path, params={"again": True})).json() == empty
    assert len(asked(provider)) == 1


async def test_two_open_pages_pay_once(admin, path, upload, prepare, app, provider):
    await upload("a.txt", b"one")
    await prepare()

    async def slowly(request):
        await asyncio.sleep(0.2)
        assert app.state.engine.pool.checkedout() == 0
        return provider(request)

    app.state.provider_transport = httpx.MockTransport(slowly)
    replies = await asyncio.gather(admin.post(path), admin.post(path))
    assert [reply.json()["text"] for reply in replies] == ["ready", "ready"]
    assert len(asked(provider)) == 1


async def test_a_failure_keeps_the_old_synopsis(admin, path, upload, prepare, provider):
    await upload("a.txt", b"one")
    await prepare()
    await admin.post(path)
    provider.replies["/chat/completions"] = httpx.Response(402, json={})
    reply = await admin.post(path, params={"again": True})
    assert reply.status_code == 502 and "no credit" in reply.json()["error"]["message"]
    assert (await admin.get(path)).json()["text"] == "ready"


async def test_large_spaces_send_a_limited_amount(admin, path, upload, prepare, provider):
    for name in ("a", "b"):
        words = " ".join(f"{name}{number}" for number in range(40_000))
        await upload(f"{name}.txt", words.encode())
    await prepare()
    await admin.post(path)
    [sent] = asked(provider)
    assert len(sent) < 30_000 and "a0 " in sent and "b0 " in sent
