import json

import httpx
import pytest
from sqlalchemy import text

from app.ingestion.pipeline import BATCH, MAX_ATTEMPTS, claim, process_document, recover
from app.worker import tidy
from tests.samples import make_docx, make_pdf

LONG = "".join(f"Sentence number {n} says something new about the lease. " for n in range(6000))


class Killed(BaseException):
    """Stands for the worker being stopped at that moment."""


@pytest.fixture
def state(db):
    async def read() -> dict:
        await db.rollback()
        row = (await db.execute(text("select * from documents"))).mappings().one_or_none()
        return dict(row) if row else {}

    return read


async def count(db, query: str) -> int:
    await db.rollback()
    return await db.scalar(text(query))


def sent_texts(provider) -> list[str]:
    return [text for r in provider.requests for text in json.loads(r.content)["input"]]


async def test_documents_become_searchable_passages(admin, space, upload, prepare, db):
    await upload("lease.pdf", make_pdf(["Hello", "Two months of notice"], [("Notice", 1)]))
    await upload("annex.docx", make_docx([("Heading 1", "Annex"), ("Normal", "Keys")]))
    await prepare()
    listed = (await admin.get(f"/api/spaces/{space['id']}/documents")).json()
    assert [(one["name"], one["status"], one["problem"]) for one in listed] == [
        ("annex.docx", "ready", None),
        ("lease.pdf", "ready", None),
    ]
    rows = await db.execute(text("select text, heading, page_from from chunks order by text"))
    assert [tuple(row) for row in rows] == [
        ("Annex\n\nKeys", ["Annex"], None),
        ("Hello", [], 1),
        ("Two months of notice", ["Notice"], 2),
    ]
    assert await count(db, "select count(*) from index_versions where live") == 2


async def test_the_place_is_embedded_with_the_text(upload, prepare, provider):
    await upload("annex.docx", make_docx([("Heading 1", "Keys"), ("Normal", "Two")]))
    await prepare()
    assert sent_texts(provider) == ["annex.docx › Keys\n\nKeys\n\nTwo"]


async def test_embeddings_are_matched_by_their_index(upload, prepare, services, db):
    def reply(request):
        data = [
            {"index": place, "embedding": [float(len(text))] * 1024}
            for place, text in enumerate(json.loads(request.content)["input"])
        ]
        return httpx.Response(200, json={"data": data[::-1]})

    services.provider_transport = httpx.MockTransport(reply)
    await upload("a.docx", make_docx([("Heading 1", "A"), ("Heading 1", "Much longer")]))
    await prepare()
    query = "select text from chunks order by (embedding::real[])[1]"
    assert list(await db.scalars(text(query))) == ["A", "Much longer"]


@pytest.mark.parametrize("stop_after", [0, 1, 2])
async def test_a_stopped_worker_goes_on_where_it_was(
    upload, services, provider, db, state, stop_after
):
    calls = 0

    def stop(request):
        nonlocal calls
        calls += 1
        if calls == stop_after + 1:
            raise Killed
        return provider(request)

    await upload("long.txt", LONG.encode())
    services.provider_transport = httpx.MockTransport(stop)
    with pytest.raises(Killed):
        await process_document(services, await claim(services.sessions))
    assert (await state())["status"] == "working"
    assert await claim(services.sessions) is None

    await recover(services.sessions)
    await process_document(services, await claim(services.sessions))
    done = await state()
    assert done["status"] == "ready" and done["passages_done"] == done["passages_total"]
    assert done["passages_total"] > 2 * BATCH
    texts = sent_texts(provider)
    assert len(texts) == len(set(texts)) == done["passages_total"]
    assert await count(db, "select count(*) from chunks") == done["passages_total"]
    assert await count(db, "select count(*) from index_versions") == 1


async def test_a_file_that_keeps_stopping_the_worker_is_given_up(upload, services, state):
    await upload("a.txt", b"hello")
    for _ in range(MAX_ATTEMPTS):
        assert await claim(services.sessions)
        await recover(services.sessions)
    assert (await state())["status"] == "failed"
    assert await claim(services.sessions) is None


@pytest.mark.parametrize("status", [429, 500])
async def test_passing_trouble_is_tried_again_later(upload, services, provider, db, state, status):
    await upload("a.txt", b"hello")
    provider.replies["/embeddings"] = httpx.Response(status, json={})
    waits = []
    for _ in range(MAX_ATTEMPTS):
        await process_document(services, await claim(services.sessions))
        waits.append(
            await count(db, "select extract(epoch from next_try_at - now())::int from documents")
        )
        assert await claim(services.sessions) is None
        await db.execute(text("update documents set next_try_at = now()"))
        await db.commit()
    assert waits[:-1] == sorted(waits[:-1]) and waits[0] >= 8 and waits[-2] > 500
    assert (await state())["status"] == "failed"


@pytest.mark.parametrize(
    ("reply", "words"),
    [
        (httpx.Response(401, json={}), "refused this key"),
        (httpx.Response(200, json={"data": [{"embedding": [0.1] * 768}]}), "768"),
    ],
    ids=["key", "size"],
)
async def test_lasting_trouble_stops_at_once(admin, upload, prepare, provider, state, reply, words):
    document = await upload("a.txt", b"hello")
    provider.replies["/embeddings"] = reply
    await prepare()
    failed = await state()
    assert failed["status"] == "failed" and words in failed["problem"]
    provider.replies.clear()
    await admin.post(f"/api/documents/{document['id']}/retry")
    await prepare()
    assert (await state())["status"] == "ready"


async def test_unreadable_files_and_missing_models_are_explained(
    admin, space, upload, prepare, state
):
    document = await upload("scan.pdf", make_pdf([""]))
    await prepare()
    assert "only pictures" in (await state())["problem"]
    await admin.patch(f"/api/spaces/{space['id']}", json={"models": {}})
    await admin.post(f"/api/documents/{document['id']}/retry")
    await prepare()
    assert (await state())["problem"].startswith("Choose an embedding model")


async def test_deleting_midway_leaves_nothing_behind(admin, upload, services, provider, db):
    document = await upload("long.txt", LONG.encode())

    async def reply(request):
        if not provider.requests:
            gone = await admin.delete(f"/api/documents/{document['id']}")
            assert gone.status_code == 204
        return provider(request)

    services.provider_transport = httpx.MockTransport(reply)
    await process_document(services, await claim(services.sessions))
    for table in ("documents", "index_versions", "chunks"):
        assert await count(db, f"select count(*) from {table}") == 0
    assert len(provider.requests) == 1
    assert list(services.files.folder.iterdir()) == []


async def test_a_failed_rebuild_keeps_the_old_index(admin, space, upload, prepare, provider, db):
    document = await upload("a.txt", b"hello")
    await prepare()
    await db.execute(text("update documents set status = 'failed'"))
    await db.commit()
    settings = space["settings"]
    settings["documents"]["chunk_tokens"] = 200
    await admin.patch(f"/api/spaces/{space['id']}", json={"settings": settings})
    provider.replies["/embeddings"] = httpx.Response(401, json={})
    await admin.post(f"/api/documents/{document['id']}/retry")
    await prepare()
    live = "select chunk_tokens from index_versions where live"
    assert await count(db, live) == 500
    provider.replies.clear()
    await admin.post(f"/api/documents/{document['id']}/retry")
    await prepare()
    assert await count(db, live) == 200
    assert await count(db, "select count(*) from index_versions") == 1


async def test_tidying_removes_only_what_nobody_needs(admin, space, upload, services, db):
    kept = await upload("a.txt", b"hello")
    for name in ("old.txt", "new.txt"):
        body = {"name": name, "size": 5}
        started = (await admin.post(f"/api/spaces/{space['id']}/documents", json=body)).json()
        await admin.put(f"/api/documents/{started['id']}/upload?offset=0", content=b"half")
    await db.execute(
        text("update documents set created_at = now() - interval '2 days' where name = 'old.txt'")
    )
    await db.commit()
    await tidy(services)
    left = {file.name for file in services.files.folder.iterdir()}
    assert left == {kept["id"], started["id"]}
