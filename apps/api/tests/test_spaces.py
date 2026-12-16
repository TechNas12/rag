import asyncio
import uuid

import pytest
from sqlalchemy import text

from app.spaces.schemas import KEYWORD_LANGUAGES, SpaceSettings
from tests.conftest import CONNECTION


@pytest.fixture
async def space(admin, connection) -> dict:
    response = await admin.post("/api/spaces", json={"name": "Flat", "description": "Lease"})
    assert response.status_code == 201, response.text
    return response.json()


def path(space) -> str:
    return f"/api/spaces/{space['id']}"


async def test_a_new_space_has_the_designed_defaults(space):
    assert space["settings"] == {
        "search": {
            "mode": "auto",
            "keyword_share": 50,
            "passages": 8,
            "rerank": False,
            "min_relevance": 0,
        },
        "deep": {"max_steps": 6, "time_limit": 60, "token_limit": 60000},
        "answers": {
            "strict": True,
            "style": "balanced",
            "language": "",
            "instructions": "",
            "history": 10,
        },
        "documents": {
            "strategy": "auto",
            "chunk_tokens": 500,
            "chunk_overlap": 50,
            "scan_languages": ["eng"],
            "keyword_language": "english",
        },
        "media": {"send_images": False, "max_frames": 60, "keep_originals": True},
    }


async def test_a_new_space_takes_its_models_from_the_connections(space, connection):
    use = {"connection_id": connection["id"]}
    assert space["models"] == {
        "chat": use | {"model": "chat-1"},
        "helper": use | {"model": "chat-1"},
        "embedding": use | {"model": "embed-1"},
        "transcription": use | {"model": "hear-1"},
        "vision": use | {"model": "see-1"},
    }


async def test_a_space_without_connections_has_no_models(admin):
    made = (await admin.post("/api/spaces", json={"name": "Empty"})).json()
    assert set(made["models"].values()) == {None}
    assert made["description"] == ""


async def test_models_can_come_from_different_connections(admin, space, provider):
    second = CONNECTION | {"name": "Second"}
    other = (await admin.post("/api/connections", json=second)).json()
    models = space["models"] | {
        "embedding": {"connection_id": other["id"], "model": " embed-9 "},
        "vision": None,
    }
    changed = (await admin.patch(path(space), json={"models": models})).json()
    assert changed["models"]["embedding"] == {"connection_id": other["id"], "model": "embed-9"}
    assert changed["models"]["vision"] is None
    assert changed["models"]["chat"] == space["models"]["chat"]
    assert (await admin.get(path(space))).json() == changed


async def test_another_persons_connection_cannot_be_used(member, space):
    mine = (await member.post("/api/spaces", json={"name": "Mine"})).json()
    stolen = mine["models"] | {"chat": space["models"]["chat"]}
    response = await member.patch(path(mine), json={"models": stolen})
    assert response.status_code == 404
    assert (await member.get(path(mine))).json() == mine


async def test_settings_are_saved_and_kept(admin, space):
    settings = space["settings"]
    settings["search"] |= {"mode": "deep", "passages": 12}
    settings["answers"] |= {"instructions": "Be brief.\nUse metric units.", "language": "मराठी"}
    settings["documents"] |= {"scan_languages": ["eng", "mar"]}
    changed = await admin.patch(path(space), json={"settings": settings})
    assert changed.json()["settings"] == settings
    renamed = (await admin.patch(path(space), json={"name": "Home"})).json()
    assert renamed["name"] == "Home" and renamed["description"] == "Lease"
    assert renamed["settings"] == settings and renamed["models"] == space["models"]


@pytest.mark.parametrize(
    ("group", "change"),
    [
        ("search", {"mode": "magic"}),
        ("search", {"passages": 0}),
        ("search", {"passages": 31}),
        ("search", {"keyword_share": 101}),
        ("deep", {"max_steps": 21}),
        ("deep", {"time_limit": 5}),
        ("answers", {"instructions": "x" * 4001}),
        ("answers", {"instructions": "nul\x00"}),
        ("answers", {"language": "two\nlines"}),
        ("documents", {"chunk_tokens": 50}),
        ("documents", {"chunk_tokens": 100, "chunk_overlap": 51}),
        ("documents", {"scan_languages": []}),
        ("documents", {"scan_languages": ["klingon"]}),
        ("documents", {"keyword_language": "klingon"}),
        ("media", {"max_frames": 0}),
    ],
)
async def test_settings_out_of_range_are_refused(admin, space, group, change):
    settings = space["settings"] | {group: space["settings"][group] | change}
    response = await admin.patch(path(space), json={"settings": settings})
    assert response.status_code == 422, response.text
    assert (await admin.get(path(space))).json() == space


async def test_a_setting_added_later_gets_its_default(admin, space, db):
    await db.execute(
        text("""update spaces set settings = '{"search": {"passages": 3, "old": 1}}'""")
    )
    await db.commit()
    settings = (await admin.get(path(space))).json()["settings"]
    expected = SpaceSettings().model_dump()
    expected["search"]["passages"] = 3
    assert settings == expected


async def test_postgres_knows_every_keyword_language(db):
    known = set(await db.scalars(text("select cfgname from pg_ts_config")))
    assert set(KEYWORD_LANGUAGES) <= known


async def test_names_are_unique_for_one_person(admin, member, space):
    again = await admin.post("/api/spaces", json={"name": " FLAT "})
    assert again.status_code == 409 and again.json()["error"]["code"] == "name_taken"
    second = (await admin.post("/api/spaces", json={"name": "Second"})).json()
    renamed = await admin.patch(path(second), json={"name": "Flat"})
    assert renamed.json()["error"]["code"] == "name_taken"
    assert (await member.post("/api/spaces", json={"name": "Flat"})).status_code == 201


@pytest.mark.parametrize("body", [{}, {"name": " "}, {"name": "x" * 61}, {"name": "a\nb"}])
async def test_a_space_needs_a_usable_name(admin, body):
    assert (await admin.post("/api/spaces", json=body)).status_code == 422


async def test_spaces_are_listed_by_name(admin, space):
    await admin.post("/api/spaces", json={"name": "apples"})
    assert [s["name"] for s in (await admin.get("/api/spaces")).json()] == ["apples", "Flat"]


async def test_a_connection_in_use_cannot_be_deleted(admin, space, connection):
    use = f"/api/connections/{connection['id']}"
    refused = await admin.delete(use)
    assert refused.status_code == 409
    assert refused.json()["error"]["code"] == "in_use" and "Flat" in refused.text
    assert (await admin.delete(path(space))).status_code == 204
    assert (await admin.get(path(space))).status_code == 404
    assert (await admin.delete(use)).status_code == 204


async def test_deleting_a_connection_while_a_space_starts_using_it(admin, provider):
    """Either one may win, but a space must never point at nothing, and nobody sees a crash."""
    for round_ in range(10):
        body = CONNECTION | {"name": f"c{round_}"}
        connection = (await admin.post("/api/connections", json=body)).json()
        made = (await admin.post("/api/spaces", json={"name": f"s{round_}"})).json()
        empty = dict.fromkeys(made["models"])
        await admin.patch(path(made), json={"models": empty})
        use = empty | {"chat": {"connection_id": connection["id"], "model": "m"}}
        taken, deleted = await asyncio.gather(
            admin.patch(path(made), json={"models": use}),
            admin.delete(f"/api/connections/{connection['id']}"),
        )
        assert (taken.status_code, deleted.status_code) in {(200, 409), (404, 204)}
        await admin.delete(path(made))
        await admin.delete(f"/api/connections/{connection['id']}")


async def test_deleting_a_person_deletes_their_spaces(admin, space, db):
    await db.execute(text("delete from users"))
    await db.commit()
    for table in ("spaces", "space_models", "connections"):
        assert (await db.scalar(text(f"select count(*) from {table}"))) == 0


async def test_an_unknown_space_is_not_found(admin):
    assert (await admin.get(f"/api/spaces/{uuid.uuid4()}")).status_code == 404
