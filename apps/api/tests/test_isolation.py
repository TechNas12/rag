"""Tries every address that names something, as a person it doesn't belong to."""

import re

BODIES = {"post": {"name": "a.txt", "size": 1}, "patch": {"name": "Taken over"}}


async def test_nobody_can_reach_another_persons_things(app, admin, member, new_client, connection):
    space = (await admin.post("/api/spaces", json={"name": "Private"})).json()
    started = await admin.post(
        f"/api/spaces/{space['id']}/documents", json={"name": "a.txt", "size": 1}
    )
    ids = {
        "connection_id": connection["id"],
        "space_id": space["id"],
        "check": "chat",
        "document_id": started.json()["id"],
    }
    tried = 0
    for path, methods in app.openapi()["paths"].items():
        names = re.findall(r"{(\w+)}", path)
        if path.startswith("/api/admin") or not names:
            continue
        address = (
            path.format(**ids) + "?offset=0"
        )  # fails here when a new kind of id isn't covered yet
        for method in methods:
            body = BODIES.get(method)
            reply = await member.request(method.upper(), address, json=body)
            assert reply.status_code == 404, (method, path, reply.text)
            reply = await new_client.request(method.upper(), address, json=body)
            assert reply.status_code == 401, (method, path, reply.text)
            tried += 1
    assert tried >= 14
    assert (await member.get("/api/connections")).json() == []
    assert (await member.get("/api/spaces")).json() == []
    assert (await admin.get("/api/connections")).json() == [connection]
    assert (await admin.get("/api/spaces")).json() == [space]
