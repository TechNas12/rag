import asyncio
import hashlib

from sqlalchemy import text

OTHER = {"username": "other", "email": "o@example.com", "password": "correct horse 1"}
THIRD = {"username": "third", "email": "t@example.com", "password": "correct horse 1"}
INVALID = {
    "code": "invite_invalid",
    "message": "This invite link has expired or was already used. Ask for a new one.",
}


async def join(client, details, token):
    return await client.post("/api/auth/signup", json={**details, "invite_token": token})


async def test_invite_link_keeps_its_token_after_the_hash(admin):
    r = await admin.post("/api/admin/invites")
    assert r.status_code == 201
    assert r.json()["url"].startswith("https://testserver/signup#invite=")


async def test_invited_person_joins_as_non_admin(new_client, invite_token):
    r = await join(new_client, OTHER, invite_token)
    assert r.status_code == 201
    assert r.json()["is_admin"] is False
    assert (await new_client.get("/api/auth/me")).json()["username"] == "other"


async def test_invite_works_once(new_client, third_client, invite_token):
    await join(new_client, OTHER, invite_token)
    r = await join(third_client, THIRD, invite_token)
    assert r.status_code == 410
    assert r.json()["error"] == INVALID


async def test_invite_used_twice_at_once_admits_one(new_client, third_client, invite_token):
    responses = await asyncio.gather(
        join(new_client, OTHER, invite_token), join(third_client, THIRD, invite_token)
    )
    assert sorted(r.status_code for r in responses) == [201, 410]


async def test_failed_signup_does_not_use_up_the_invite(new_client, invite_token):
    r = await join(new_client, {**OTHER, "username": "Sanket"}, invite_token)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "username_taken"
    r = await join(new_client, {**OTHER, "email": "ME@example.com"}, invite_token)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "email_taken"
    assert (await join(new_client, OTHER, invite_token)).status_code == 201


async def test_expired_invite_is_refused(new_client, invite_token, db):
    await db.execute(text("update invites set expires_at = now() - interval '1 second'"))
    await db.commit()
    assert (await join(new_client, OTHER, invite_token)).status_code == 410


async def test_made_up_invite_is_refused(new_client, admin):
    assert (await join(new_client, OTHER, "made-up")).status_code == 410


async def test_cancelled_invite_is_refused(admin, new_client, invite_token):
    listed = (await admin.get("/api/admin/invites")).json()
    assert len(listed) == 1
    assert invite_token not in str(listed)
    url = f"/api/admin/invites/{listed[0]['id']}"
    assert (await admin.delete(url)).status_code == 204
    assert (await admin.delete(url)).status_code == 404
    assert (await join(new_client, OTHER, invite_token)).status_code == 410


async def test_used_invites_leave_the_list(admin, new_client, invite_token):
    await join(new_client, OTHER, invite_token)
    assert (await admin.get("/api/admin/invites")).json() == []


async def test_invite_token_is_stored_only_as_hash(invite_token, db):
    stored = (await db.execute(text("select token_hash from invites"))).scalar_one()
    assert bytes(stored) == hashlib.sha256(invite_token.encode()).digest()
