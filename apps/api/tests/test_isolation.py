"""Tries every address that names something, as a person it doesn't belong to."""

import re

from sqlalchemy import text

from tests.conftest import finish_answers

BODIES = {"post": {"name": "a.txt", "size": 1, "text": "hello"}, "patch": {"name": "Taken over"}}


async def test_nobody_can_reach_another_persons_things(
    app, admin, member, new_client, connection, space, upload, prepare, db
):
    document = await upload("a.txt", b"hello")
    await prepare()
    asked = await admin.post(f"/api/spaces/{space['id']}/conversations", json={"text": "hi"})
    await finish_answers(app)
    passage = await db.scalar(text("select id from chunks"))
    ids = {
        "connection_id": connection["id"],
        "space_id": space["id"],
        "check": "chat",
        "document_id": document["id"],
        "conversation_id": asked.json()["id"],
        "message_id": asked.json()["messages"][1]["id"],
        "passage_id": passage,
    }
    tried = 0
    for path, methods in app.openapi()["paths"].items():
        names = re.findall(r"{(\w+)}", path)
        if path.startswith("/api/admin") or not names:
            continue
        # Fails here when a new kind of id isn't covered yet.
        address = path.format(**ids) + "?offset=0"
        for method in methods:
            body = BODIES.get(method)
            reply = await member.request(method.upper(), address, json=body)
            assert reply.status_code == 404, (method, path, reply.text)
            reply = await new_client.request(method.upper(), address, json=body)
            assert reply.status_code == 401, (method, path, reply.text)
            tried += 1
    assert tried >= 23
    assert (await member.get("/api/connections")).json() == []
    assert (await member.get("/api/spaces")).json() == []
    assert (await admin.get("/api/connections")).json() == [connection]
    assert (await admin.get("/api/spaces")).json() == [space]
