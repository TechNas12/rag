import pytest
from sqlalchemy import text

from app import cli
from tests.conftest import TEST_URL, settings_for

NEW = "brand new pass 2"


async def reset(client, token, password=NEW):
    return await client.post("/api/auth/reset", json={"token": token, "password": password})


async def login(client, identifier, password):
    body = {"identifier": identifier, "password": password}
    return await client.post("/api/auth/login", json=body)


async def test_reset_replaces_password_and_ends_every_session(
    member, member_reset_token, new_client
):
    assert (await reset(new_client, member_reset_token)).status_code == 204
    assert (await member.get("/api/auth/me")).status_code == 401
    assert (await login(new_client, "member", "member password 1")).status_code == 401
    assert (await login(new_client, "member", NEW)).status_code == 200


async def test_reset_link_works_once(member_reset_token, new_client):
    await reset(new_client, member_reset_token)
    r = await reset(new_client, member_reset_token)
    assert r.status_code == 410
    assert r.json()["error"]["code"] == "reset_invalid"


async def test_expired_reset_link_is_refused(member_reset_token, new_client, db):
    await db.execute(text("update password_resets set expires_at = now() - interval '1 second'"))
    await db.commit()
    assert (await reset(new_client, member_reset_token)).status_code == 410


async def test_new_reset_link_cancels_the_previous_one(make_reset_token, new_client):
    first = await make_reset_token()
    second = await make_reset_token()
    assert (await reset(new_client, first)).status_code == 410
    assert (await reset(new_client, second)).status_code == 204


async def test_short_password_does_not_use_up_the_link(member_reset_token, new_client):
    assert (await reset(new_client, member_reset_token, "short")).status_code == 422
    assert (await reset(new_client, member_reset_token)).status_code == 204


async def test_reset_lifts_a_sign_in_block(member_reset_token, new_client):
    for _ in range(5):
        await login(new_client, "member", "wrong password")
    await reset(new_client, member_reset_token)
    assert (await login(new_client, "member", NEW)).status_code == 200


async def test_changing_password_keeps_only_this_session(member, new_client):
    await login(new_client, "member", "member password 1")
    body = {"current_password": "member password 1", "new_password": NEW}
    assert (await member.post("/api/auth/password", json=body)).status_code == 204
    assert (await member.get("/api/auth/me")).status_code == 200
    assert (await new_client.get("/api/auth/me")).status_code == 401
    assert (await login(new_client, "member", NEW)).status_code == 200


async def test_changing_password_needs_the_current_one(member):
    body = {"current_password": "wrong password", "new_password": NEW}
    r = await member.post("/api/auth/password", json=body)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "wrong_password"


async def guess_current(client, password):
    body = {"current_password": password, "new_password": NEW}
    return await client.post("/api/auth/password", json=body)


async def test_guesses_of_the_current_password_are_limited(member, new_client):
    for _ in range(5):
        assert (await guess_current(member, "wrong password")).status_code == 403
    blocked = await guess_current(member, "member password 1")
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) > 0
    # Someone with a borrowed device must not be able to lock the owner out of signing in.
    assert (await login(new_client, "member", "member password 1")).status_code == 200


async def test_changing_password_clears_earlier_wrong_guesses(member):
    for _ in range(4):
        await guess_current(member, "wrong password")
    assert (await guess_current(member, "member password 1")).status_code == 204
    for _ in range(5):
        assert (await guess_current(member, "wrong password")).status_code == 403


@pytest.mark.parametrize("identifier", ["sanket", "ME@example.com"])
async def test_command_line_link_works(account, client, capsys, identifier):
    assert await cli.run(["reset-link", identifier], settings_for(TEST_URL)) == 0
    url = capsys.readouterr().out.strip()
    assert url.startswith("https://testserver/reset#token=")
    assert (await reset(client, url.split("#token=")[1])).status_code == 204
    assert (await login(client, "sanket", NEW)).status_code == 200


async def test_command_line_reports_an_unknown_person(account, capsys):
    assert await cli.run(["reset-link", "nobody"], settings_for(TEST_URL)) == 1
    assert "nobody" in capsys.readouterr().err
