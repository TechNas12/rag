import asyncio

import pytest

VALID = {"username": "Sanket", "email": "Me@Example.com", "password": "correct horse 1"}
OTHER = {"username": "other", "email": "o@example.com", "password": "correct horse 1"}


async def test_first_account_is_admin_and_signed_in(client):
    r = await client.post("/api/auth/signup", json=VALID)
    assert r.status_code == 201
    assert r.json()["username"] == "sanket"
    assert r.json()["email"] == "me@example.com"
    assert r.json()["is_admin"] is True
    cookie = r.headers["set-cookie"].lower()
    assert cookie.startswith("__host-rag_session=")
    assert all(flag in cookie for flag in ("httponly", "secure", "samesite=lax", "path=/"))
    assert (await client.get("/api/auth/me")).status_code == 200


async def test_signup_is_open_until_first_account(client):
    assert (await client.get("/api/auth/signup-status")).json() == {"open": True}


async def test_signup_closes_after_first_account(client):
    await client.post("/api/auth/signup", json=VALID)
    assert (await client.get("/api/auth/signup-status")).json() == {"open": False}
    r = await client.post("/api/auth/signup", json=OTHER)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "invite_required"


async def test_simultaneous_first_signups_create_one_admin(client, new_client, count_users):
    responses = await asyncio.gather(
        client.post("/api/auth/signup", json=VALID),
        new_client.post("/api/auth/signup", json=OTHER),
    )
    assert sorted(r.status_code for r in responses) == [201, 403]
    assert await count_users() == 1


@pytest.mark.parametrize(
    "change",
    [
        {"password": "x" * 7},
        {"password": "x" * 129},
        {"username": "ab"},
        {"username": "a@b.com"},
        {"username": "has space"},
        {"email": "not-an-email"},
    ],
)
async def test_invalid_details_are_refused(client, count_users, change):
    r = await client.post("/api/auth/signup", json={**VALID, **change})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_input"
    assert await count_users() == 0


@pytest.mark.parametrize("password", ["aaaaaaaa", "12345678", "        ", "पासवर्ड१"])
async def test_any_eight_characters_make_a_password(client, password):
    r = await client.post("/api/auth/signup", json={**VALID, "password": password})
    assert r.status_code == 201
    await client.post("/api/auth/logout")
    body = {"identifier": VALID["username"], "password": password}
    assert (await client.post("/api/auth/login", json=body)).status_code == 200


async def test_validation_error_does_not_repeat_the_password(client):
    r = await client.post("/api/auth/signup", json={**VALID, "password": "hunter2"})
    assert "hunter2" not in r.text
