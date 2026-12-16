import json
import re
import uuid

import httpx
import pytest

from app.retrieval.fusion import fuse
from app.retrieval.hybrid import search
from app.spaces.models import Space
from app.spaces.schemas import SearchSettings
from app.spaces.service import model_for

A, B, C = uuid.UUID(int=1), uuid.UUID(int=2), uuid.UUID(int=3)

# Each topic points in a direction of its own, in whichever language it is written.
TOPICS = [("notice", "सूचना"), ("rent", "भाडे"), ("keys", "चाव्या")]


def meaning_of(text: str) -> list[float]:
    numbers = [0.01] * 1024
    for place, words in enumerate(TOPICS):
        if any(word in text.lower() for word in words):
            numbers[place] = 1.0
    return numbers


def understanding(request: httpx.Request) -> httpx.Response:
    texts = json.loads(request.content)["input"]
    data = [{"index": place, "embedding": meaning_of(text)} for place, text in enumerate(texts)]
    return httpx.Response(200, json={"data": data})


@pytest.fixture
def find(services, space, prepare, app):
    """Searches the space as it is now, after preparing what is waiting."""
    services.provider_transport = httpx.MockTransport(understanding)

    async def run(question: str, space_id=space["id"], **settings):
        await prepare()
        async with services.sessions() as db:
            found = await db.get_one(Space, uuid.UUID(space_id))
            client, model = await model_for(
                db, found, "embedding", services.keys, services.provider_transport
            )
        chosen = SearchSettings(**settings)
        return await search(services.sessions, client, model, found.id, chosen, question)

    return run


def names(found, outcome="chosen") -> list[str]:
    return [one.document_name for one in found.candidates if one.outcome == outcome]


def test_the_balance_decides_which_search_counts():
    assert fuse([A, B], [C], 0) == [A, B]
    assert fuse([A, B], [C], 100) == [C]
    assert fuse([A, B], [B, C], 50)[0] == B
    assert fuse([], [], 50) == []


async def test_meaning_is_found_across_languages(upload, find):
    await upload("notice.txt", b"Give two months of notice.")
    await upload("rent.txt", b"The rent is 900 a month.")
    found = await find("सूचना किती महिन्यांची?")
    assert names(found)[0] == "notice.txt" and found.keyword_count == 0
    assert found.candidates[0].similarity > 0.9


async def test_exact_codes_are_found_by_keyword(upload, find):
    await upload("one.txt", b"Invoice INV-2041 was paid.")
    await upload("two.txt", b"Invoice INV-2042 is open.")
    found = await find("What happened to INV-2042?", keyword_share=100)
    assert names(found)[0] == "two.txt"
    assert found.meaning_count == 0 and found.candidates[0].similarity is None


async def test_weak_matches_are_left_out_unless_a_keyword_fits(upload, find):
    await upload("notice.txt", b"Give notice early.")
    await upload("rent.txt", b"The rent is 900.")
    await upload("other.txt", b"Garden tools.")
    found = await find("notice for the garden", min_relevance=60)
    assert set(names(found)) == {"notice.txt", "other.txt"}
    assert names(found, "below_relevance") == ["rent.txt"]


async def test_only_as_many_passages_as_the_space_wants(upload, find):
    for number in range(4):
        await upload(f"{number}.txt", f"Rent note {number}".encode())
    found = await find("rent", passages=3)
    assert len(names(found)) == 3 and len(names(found, "below_cutoff")) == 1


@pytest.mark.parametrize("question", ["it's & | ! <-> (:*) \\ '", "", "?!", "a" * 8000, "rent:*"])
async def test_odd_questions_do_no_harm(upload, find, question):
    await upload("rent.txt", b"The rent is 900.")
    assert len((await find(question)).candidates) == 1


async def test_other_spaces_are_never_searched(admin, space, upload, find):
    await upload("mine.txt", b"The rent is 900.")
    other = (await admin.post("/api/spaces", json={"name": "Other"})).json()
    assert (await find("rent", other["id"])).candidates == []
    assert len((await find("rent")).candidates) == 1


async def test_changed_settings_ask_for_a_rebuild(admin, space, upload, find):
    await upload("rent.txt", b"The rent is 900.")
    path = f"/api/spaces/{space['id']}"

    async def document() -> dict:
        return (await admin.get(f"{path}/documents")).json()[0]

    await find("rent")
    assert (await document())["searchable"] and not (await document())["outdated"]

    settings = space["settings"]
    settings["documents"]["chunk_tokens"] = 300
    await admin.patch(path, json={"settings": settings})
    assert (await document())["searchable"] and (await document())["outdated"]

    use = space["models"]["embedding"]
    models = space["models"] | {"embedding": use | {"model": "embed-2"}}
    await admin.patch(path, json={"models": models})
    assert not (await document())["searchable"] and (await document())["outdated"]
    assert (await find("rent")).candidates == []

    assert (await admin.post(f"{path}/rebuild")).status_code == 204
    assert (await document())["status"] == "waiting"
    assert len((await find("rent")).candidates) == 1
    assert (await document())["searchable"] and not (await document())["outdated"]


async def test_headings_help_the_keyword_search(upload, find):
    await upload("a.md", b"# Termination\n\nTwo months.\n\n# Rent\n\nNine hundred.")
    found = await find("termination", keyword_share=100)
    assert [re.sub(r"\s+", " ", one.text) for one in found.candidates] == [
        "Termination Two months."
    ]
