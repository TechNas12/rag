import asyncio
import json
import uuid

import httpx
import pytest
from sqlalchemy import text

from app.chat.answer import Answer
from app.chat.models import Message
from tests.conftest import finish_answers, streamed


@pytest.fixture
async def ready(space, upload, prepare) -> dict:
    """A space with one prepared document."""
    document = await upload("lease.md", b"# Notice\n\nGive two months of notice.")
    await prepare()
    return document


@pytest.fixture
def ask(admin, space, app):
    async def run(question: str, conversation: str | None = None, wait: bool = True) -> dict:
        path = (
            f"/api/conversations/{conversation}/messages"
            if conversation
            else f"/api/spaces/{space['id']}/conversations"
        )
        started = await admin.post(path, json={"text": question})
        assert started.status_code == 201, started.text
        if wait:
            await finish_answers(app)
        return (await admin.get(f"/api/conversations/{started.json()['id']}")).json()

    return run


@pytest.fixture
def settings(admin, space):
    async def change(group: str, **values) -> None:
        space["settings"][group] |= values
        body = {"settings": space["settings"]}
        assert (await admin.patch(f"/api/spaces/{space['id']}", json=body)).status_code == 200

    return change


def chats(provider) -> list[dict]:
    requests = [r for r in provider.requests if r.url.path.endswith("/chat/completions")]
    return [json.loads(request.content) for request in requests]


async def test_an_answer_is_cited_and_explained(ready, ask, provider):
    conversation = await ask("How much notice?")
    question, answer = conversation["messages"]
    assert conversation["title"] == question["text"] == "How much notice?"
    assert (answer["status"], answer["text"]) == ("done", "Two months [1].")
    [citation] = answer["citations"]
    assert citation == {
        "number": 1,
        "document_id": ready["id"],
        "document_name": "lease.md",
        "document_kind": "md",
        "heading": ["Notice"],
        "page_from": None,
        "page_to": None,
        "quote": "Notice\n\nGive two months of notice.",
    }
    steps = {step["kind"]: step["detail"] for step in answer["steps"]}
    assert list(steps) == ["understood", "mode", "searched", "considered", "sent", "checked"]
    assert steps["mode"] == {"chosen": "auto", "used": "quick"}
    assert steps["considered"]["passages"][0]["number"] == 1
    assert steps["sent"]["model"] == "chat-1" and steps["sent"]["host"] == "api.openai.com"
    assert steps["checked"]["cited"] == [1]
    assert steps["checked"]["usage"]["completion_tokens"] == 7
    [sent] = chats(provider)
    assert "Give two months of notice." in sent["messages"][-1]["content"]
    assert "Use only what the passages say" in sent["messages"][0]["content"]


async def test_the_answer_can_be_followed_from_any_point(
    admin, ready, ask, app, provider, monkeypatch
):
    hold = asyncio.Event()
    connected = asyncio.Event()

    async def slowly(request):
        if b'"stream"' in request.content:
            await hold.wait()
        return provider(request)

    app.state.provider_transport = httpx.MockTransport(slowly)
    conversation = await ask("How much notice?", wait=False)
    answer = conversation["messages"][1]
    assert answer["status"] == "writing"
    path = f"/api/messages/{answer['id']}/events"
    again = await admin.post(
        f"/api/conversations/{conversation['id']}/messages", json={"text": "And rent?"}
    )
    assert again.json()["error"]["code"] == "still_writing"

    find = app.state.runs.get

    def find_and_tell(message_id):
        connected.set()
        return find(message_id)

    monkeypatch.setattr(app.state.runs, "get", find_and_tell)
    following = asyncio.create_task(admin.get(path))
    async with asyncio.timeout(10):
        await connected.wait()  # or the answer may be finished before anyone follows it
    hold.set()
    reply = await following
    assert reply.headers["content-type"].startswith("text/event-stream")
    events = [part for part in reply.text.split("\n\n") if part]
    texts = [json.loads(e.split("data: ")[1]) for e in events if "event: text" in e]
    assert "".join(texts) == "Two months [1]."
    assert events[-1].startswith("event: end")
    await finish_answers(app)
    assert (await admin.get(path)).text == "event: end\ndata: null\n\n"


async def test_a_follow_up_is_rewritten_before_searching(ready, ask, provider):
    first = await ask("How much notice?")
    provider.requests.clear()
    second = await ask("And in writing?", first["id"])
    rewrite, answer = chats(provider)
    assert "Two months" in rewrite["messages"][1]["content"]
    assert "[1]" not in json.dumps(rewrite["messages"] + answer["messages"][1:-1])
    assert [message["role"] for message in answer["messages"]] == [
        "system",
        "user",
        "assistant",
        "user",
    ]
    assert answer["messages"][-1]["content"].endswith("Question: And in writing?")
    assert second["messages"][3]["steps"][0]["detail"]["question"] == "ready"
    assert [message["role"] for message in second["messages"]] == ["user", "assistant"] * 2


async def test_no_history_means_no_rewriting(ready, ask, provider, settings):
    await settings("answers", history=0)
    first = await ask("How much notice?")
    provider.requests.clear()
    await ask("And in writing?", first["id"])
    assert len(chats(provider)) == 1


async def test_false_citations_are_taken_out_and_recorded(ready, ask, provider):
    provider.answer = ["Yes [", "9", "] and [1]."]
    answer = (await ask("How much notice?"))["messages"][1]
    assert answer["text"] == "Yes and [1]."
    assert answer["steps"][-1]["detail"]["removed"] == [9]


async def test_nothing_found_is_said_without_asking_the_model(space, ask, provider, settings):
    answer = (await ask("How much notice?"))["messages"][1]
    assert "couldn't find" in answer["text"] and answer["status"] == "done"
    assert chats(provider) == []
    await settings("answers", strict=False)
    assert (await ask("How much notice?"))["messages"][1]["text"] == "Two months."
    assert "You may add general knowledge" in chats(provider)[0]["messages"][0]["content"]


async def test_stopping_keeps_what_was_written(admin, ready, ask, app, provider):
    class Slow(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield streamed(["Two months [1]"], end="").content
            await asyncio.sleep(60)

    def reply(request):
        if b'"stream"' in request.content:
            headers = {"content-type": "text/event-stream"}
            return httpx.Response(200, stream=Slow(), headers=headers)
        return provider(request)

    app.state.provider_transport = httpx.MockTransport(reply)
    conversation = await ask("How much notice?", wait=False)
    message_id = conversation["messages"][1]["id"]
    run = next(iter(app.state.runs._runs.values()))
    async with asyncio.timeout(10):
        while not any(kind == "text" for kind, _ in run.events):  # noqa: ASYNC110
            await asyncio.sleep(0.01)
    assert (await admin.post(f"/api/messages/{message_id}/stop")).status_code == 204
    answer = (await admin.get(f"/api/conversations/{conversation['id']}")).json()["messages"][1]
    assert (answer["status"], answer["text"]) == ("stopped", "Two months [1]")
    assert answer["citations"][0]["number"] == 1
    assert (await admin.post(f"/api/messages/{message_id}/stop")).status_code == 204


@pytest.mark.parametrize(
    ("reply", "words", "kept"),
    [
        (httpx.Response(401, json={}), "refused this key", ""),
        (
            streamed(["Two "], end='data: {"error": {"message": "overloaded"}}\n\n'),
            "overloaded",
            "Two ",
        ),
        (httpx.Response(200, json={"choices": []}), "bit by bit", ""),
        (streamed([]), "with nothing", ""),
    ],
    ids=["key", "midway", "not streamed", "empty"],
)
async def test_a_failing_provider_is_explained(ready, ask, provider, reply, words, kept):
    provider.replies["/chat/completions"] = reply
    answer = (await ask("How much notice?"))["messages"][1]
    assert answer["status"] == "failed" and words in answer["problem"]
    assert answer["text"] == kept


async def test_a_space_without_models_says_so(admin, space):
    await admin.patch(f"/api/spaces/{space['id']}", json={"models": {}})
    path = f"/api/spaces/{space['id']}/conversations"
    reply = await admin.post(path, json={"text": "Hi"})
    assert reply.json()["error"]["code"] == "no_model"
    assert (await admin.get(path)).json() == []


async def test_citations_outlive_their_document(admin, ready, ask, app, provider):
    conversation = await ask("How much notice?")
    passage = conversation["messages"][1]["steps"][3]["detail"]["passages"][0]["passage_id"]
    assert "two months" in (await admin.get(f"/api/passages/{passage}")).json()["text"]
    await admin.delete(f"/api/documents/{ready['id']}")
    again = (await admin.get(f"/api/conversations/{conversation['id']}")).json()
    [citation] = again["messages"][1]["citations"]
    assert citation["document_id"] is None and "two months" in citation["quote"]
    assert (await admin.get(f"/api/passages/{passage}")).status_code == 404


async def test_an_answer_cut_off_by_a_restart_says_so(admin, ready, ask, db):
    conversation = await ask("How much notice?")
    await db.execute(text("update messages set status = 'writing' where role = 'assistant'"))
    await db.commit()
    answer = (await admin.get(f"/api/conversations/{conversation['id']}")).json()["messages"][1]
    assert answer["status"] == "failed" and "restarted" in answer["problem"]


async def test_conversations_are_listed_and_deleted(admin, space, ready, ask, db):
    one, two = await ask("First?"), await ask("x " * 100)
    path = f"/api/spaces/{space['id']}/conversations"
    listed = (await admin.get(path)).json()
    assert [entry["id"] for entry in listed] == [two["id"], one["id"]]
    assert len(listed[0]["title"]) <= 80 and listed[0]["title"].endswith("…")
    assert (await admin.delete(f"/api/conversations/{one['id']}")).status_code == 204
    assert [entry["id"] for entry in (await admin.get(path)).json()] == [two["id"]]
    gone = f"/api/conversations/{one['id']}"
    answer = f"/api/messages/{one['messages'][1]['id']}"
    for method, address in [
        ("GET", gone),
        ("DELETE", gone),
        ("POST", f"{gone}/messages"),
        ("GET", f"{answer}/events"),
        ("POST", f"{answer}/stop"),
    ]:
        reply = await admin.request(method, address, json={"text": "Still there?"})
        assert reply.status_code == 404, address
    # It is only hidden: everything that was said is still in the database.
    query = text("select text from messages where conversation_id = :id order by messages.order")
    said = (await db.execute(query, {"id": one["id"]})).scalars().all()
    assert said == ["First?", "Two months [1]."]


async def test_no_database_connection_is_held_while_answering(ready, ask, app, provider):
    held = []

    def reply(request):
        if b'"stream"' in request.content:
            held.append(app.state.engine.pool.checkedout())
        return provider(request)

    app.state.provider_transport = httpx.MockTransport(reply)
    await ask("How much notice?")
    assert held == [0]


async def test_stopping_twice_still_saves(ready, ask, app, provider, monkeypatch):
    saving, go_on = asyncio.Event(), asyncio.Event()
    save = Answer.save

    async def slow_save(self, *args):
        saving.set()
        await go_on.wait()
        await save(self, *args)

    monkeypatch.setattr(Answer, "save", slow_save)
    conversation = await ask("How much notice?", wait=False)
    message_id = uuid.UUID(conversation["messages"][1]["id"])
    await saving.wait()
    stops = [asyncio.create_task(app.state.runs.stop(message_id)) for _ in range(2)]
    await asyncio.sleep(0)
    go_on.set()
    await asyncio.gather(*stops)
    async with app.state.sessions() as db:
        assert (await db.get(Message, message_id)).text == "Two months [1]."


async def test_an_answer_cut_short_by_the_model_says_so(ready, ask, provider):
    end = 'data: {"choices": [{"delta": {}, "finish_reason": "length"}]}\n\ndata: [DONE]\n\n'
    provider.replies["/chat/completions"] = streamed(["Two months [1]"], end=end)
    answer = (await ask("How much notice?"))["messages"][1]
    assert answer["status"] == "done" and "length limit" in answer["problem"]


async def test_an_endless_answer_is_ended(ready, ask, app, provider, monkeypatch):
    class Endless(httpx.AsyncByteStream):
        async def __aiter__(self):
            while True:
                yield streamed(["more "], end="").content
                await asyncio.sleep(0.01)

    def reply(request):
        if b'"stream"' in request.content:
            headers = {"content-type": "text/event-stream"}
            return httpx.Response(200, stream=Endless(), headers=headers)
        return provider(request)

    monkeypatch.setattr("app.chat.answer.TIME_LIMIT", 0.5)
    app.state.provider_transport = httpx.MockTransport(reply)
    answer = (await ask("How much notice?"))["messages"][1]
    assert answer["status"] == "failed" and "too long" in answer["problem"]
    assert answer["text"].startswith("more more")
