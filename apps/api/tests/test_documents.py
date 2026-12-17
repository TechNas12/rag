import asyncio

import pytest

PDF = b"%PDF-1.4 not a whole one"


async def start(client, space, name="notes.txt", size=10):
    return await client.post(
        f"/api/spaces/{space['id']}/documents", json={"name": name, "size": size}
    )


async def test_a_file_sent_in_parts_arrives_whole(admin, space, app):
    document = (await start(admin, space)).json()
    path = f"/api/documents/{document['id']}"
    assert document["part_size"] == 8 * 1024 * 1024
    assert (await admin.put(f"{path}/upload?offset=0", content=b"hello")).json()["received"] == 5
    assert (await admin.post(f"{path}/finish")).json()["error"]["code"] == "incomplete"
    assert (await admin.get(f"/api/spaces/{space['id']}/documents")).json() == []
    assert (await admin.get(f"{path}/upload")).json()["received"] == 5
    await admin.put(f"{path}/upload?offset=5", content=b"world")
    finished = (await admin.post(f"{path}/finish")).json()
    assert finished["already_there"] is False
    assert finished["document"]["status"] == "waiting"
    listed = (await admin.get(f"/api/spaces/{space['id']}/documents")).json()
    assert listed == [finished["document"]]
    file = await admin.get(f"{path}/file")
    assert file.content == b"helloworld"
    assert file.headers["content-disposition"].startswith("attachment")


async def test_a_repeated_part_is_not_added_twice(admin, space):
    path = f"/api/documents/{(await start(admin, space)).json()['id']}"
    sends = [admin.put(f"{path}/upload?offset=0", content=b"hello") for _ in range(3)]
    codes = sorted(reply.status_code for reply in await asyncio.gather(*sends))
    assert codes == [200, 409, 409]
    again = await admin.put(f"{path}/upload?offset=0", content=b"hello")
    assert again.json()["error"] == {"code": "wrong_offset", "message": "Continue from byte 5."}


async def test_more_than_the_declared_size_is_refused(admin, space):
    path = f"/api/documents/{(await start(admin, space)).json()['id']}"
    reply = await admin.put(f"{path}/upload?offset=0", content=b"x" * 11)
    assert reply.json()["error"]["code"] == "too_much"
    reply = await admin.put(f"{path}/upload?offset=0", content=b"x" * (8 * 1024 * 1024 + 1))
    assert reply.json()["error"]["code"] == "part_too_large"


@pytest.mark.parametrize(
    ("name", "size", "code"),
    [
        ("song.mp3", 10, "wrong_type"),
        ("pdf", 10, "wrong_type"),
        ("big.pdf", 201 * 1024 * 1024, "too_large"),
        ("a\x00.txt", 10, "invalid_input"),
        ("empty.txt", 0, "invalid_input"),
    ],
)
async def test_files_that_cannot_be_added_are_refused(admin, space, name, size, code):
    reply = await start(admin, space, name, size)
    assert reply.json()["error"]["code"] == code


async def test_uploads_stop_when_the_disk_is_nearly_full(admin, space, app):
    app.state.settings.min_free_gb = 10**9
    assert (await start(admin, space)).json()["error"]["code"] == "disk_full"


@pytest.mark.parametrize(
    ("name", "content"),
    [("a.pdf", b"hello"), ("a.docx", b"PK\x03\x04 broken"), ("a.txt", b"a\x00b")],
)
async def test_content_must_match_the_name(admin, space, app, name, content):
    path = f"/api/documents/{(await start(admin, space, name, len(content))).json()['id']}"
    await admin.put(f"{path}/upload?offset=0", content=content)
    assert (await admin.post(f"{path}/finish")).json()["error"]["code"] == "wrong_content"
    assert list(app.state.files.folder.iterdir()) == []


async def test_the_same_file_twice_gives_the_first_one(admin, space, upload, app):
    first = await upload("a.pdf", PDF)
    path = f"/api/documents/{(await start(admin, space, 'b.pdf', len(PDF))).json()['id']}"
    await admin.put(f"{path}/upload?offset=0", content=PDF)
    second = (await admin.post(f"{path}/finish")).json()
    assert second == {"document": first, "already_there": True}
    assert len(list(app.state.files.folder.iterdir())) == 1


async def test_a_name_is_only_a_name(upload, app):
    document = await upload("../../x.txt", b"hello")
    assert document["name"] == "../../x.txt"
    assert [file.name for file in app.state.files.folder.iterdir()] == [document["id"]]


async def test_only_a_pdf_opens_in_the_browser(admin, upload):
    for name, content, how in [("a.pdf", PDF, "inline"), ("a.html", b"<p>hi", "attachment")]:
        document = await upload(name, content)
        reply = await admin.get(f"/api/documents/{document['id']}/file")
        assert reply.headers["content-disposition"].startswith(how)
        assert "html" not in reply.headers["content-type"]


async def test_deleting_removes_the_file_too(admin, space, upload, app):
    one, two = await upload("a.txt", b"one"), await upload("b.txt", b"two")
    assert (await admin.delete(f"/api/documents/{one['id']}")).status_code == 204
    assert [file.name for file in app.state.files.folder.iterdir()] == [two["id"]]
    assert (await admin.delete(f"/api/spaces/{space['id']}")).status_code == 204
    assert list(app.state.files.folder.iterdir()) == []


async def test_only_a_stuck_document_can_be_tried_again(admin, upload, db):
    from sqlalchemy import text

    document = await upload("a.txt", b"one")
    path = f"/api/documents/{document['id']}/retry"
    await db.execute(text("update documents set status = 'failed', problem = 'x', attempts = 5"))
    await db.commit()
    again = (await admin.post(path)).json()
    assert (again["status"], again["problem"]) == ("waiting", None)
    await db.execute(text("update documents set status = 'ready'"))
    await db.commit()
    assert (await admin.post(path)).json()["error"]["code"] == "nothing_to_retry"
