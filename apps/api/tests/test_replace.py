import pytest

from tests.samples import make_pdf


@pytest.fixture
def names(admin, space):
    async def read() -> dict[str, str]:
        documents = (await admin.get(f"/api/spaces/{space['id']}/documents")).json()
        return {one["name"]: one["status"] for one in documents}

    return read


def kept(app) -> set[str]:
    return {file.name for file in app.state.files.folder.iterdir()}


async def test_the_old_document_stays_until_the_new_one_is_ready(upload, prepare, names, app):
    old = await upload("old.txt", b"one month")
    await prepare()
    new = await upload("new.txt", b"two months", replaces=old["id"])
    assert new["replaces_id"] == old["id"]
    assert await names() == {"old.txt": "ready", "new.txt": "waiting"}
    await prepare()
    assert await names() == {"new.txt": "ready"}
    assert kept(app) == {new["id"]}


async def test_a_replacement_that_cannot_be_read_costs_nothing(upload, prepare, names):
    old = await upload("old.txt", b"one month")
    await prepare()
    scan = await upload("scan.pdf", make_pdf([""]), replaces=old["id"])
    await prepare()
    assert await names() == {"old.txt": "ready", "scan.pdf": "failed"}
    # Replacing the failed one replaces what it was meant to replace, too.
    await upload("good.txt", b"two months", replaces=scan["id"])
    await prepare()
    assert await names() == {"good.txt": "ready"}


async def test_the_same_content_replaces_nothing(upload, prepare, names):
    old = await upload("old.txt", b"one month")
    await prepare()
    assert (await upload("new.txt", b"one month", replaces=old["id"]))["id"] == old["id"]
    assert await names() == {"old.txt": "ready"}


async def test_only_a_document_in_the_same_space_can_be_replaced(admin, upload):
    old = await upload("old.txt", b"one month")
    other = (await admin.post("/api/spaces", json={"name": "Other"})).json()
    body = {"name": "new.txt", "size": 3, "replaces_id": old["id"]}
    reply = await admin.post(f"/api/spaces/{other['id']}/documents", json=body)
    assert reply.status_code == 404
