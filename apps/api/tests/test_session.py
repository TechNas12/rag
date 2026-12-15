import hashlib

from sqlalchemy import text

from tests.test_signup import VALID

COOKIE = "__Host-rag_session"


async def test_session_token_is_stored_only_as_hash(client, db):
    r = await client.post("/api/auth/signup", json=VALID)
    raw = r.cookies[COOKIE]
    stored = (await db.execute(text("select token_hash from sessions"))).scalar_one()
    assert bytes(stored) == hashlib.sha256(raw.encode()).digest()


async def test_logout_ends_the_session_on_the_server(client, new_client):
    r = await client.post("/api/auth/signup", json=VALID)
    headers = {"Cookie": f"{COOKIE}={r.cookies[COOKIE]}"}
    assert (await new_client.get("/api/auth/me", headers=headers)).status_code == 200
    assert (await client.post("/api/auth/logout")).status_code == 204
    assert (await new_client.get("/api/auth/me", headers=headers)).status_code == 401


async def test_expired_session_is_refused(client, db):
    await client.post("/api/auth/signup", json=VALID)
    await db.execute(text("update sessions set expires_at = now() - interval '1 second'"))
    await db.commit()
    r = await client.get("/api/auth/me")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "not_signed_in"


async def test_session_extends_at_most_once_a_day(client, db):
    expiry = text("select expires_at from sessions")
    await client.post("/api/auth/signup", json=VALID)
    first = (await db.execute(expiry)).scalar_one()
    await client.get("/api/auth/me")
    assert (await db.execute(expiry)).scalar_one() == first
    await db.execute(text("update sessions set expires_at = expires_at - interval '2 days'"))
    await db.commit()
    r = await client.get("/api/auth/me")
    assert (await db.execute(expiry)).scalar_one() > first
    assert COOKIE in r.headers["set-cookie"]


async def test_no_cookie_is_not_signed_in(client):
    assert (await client.get("/api/auth/me")).status_code == 401
