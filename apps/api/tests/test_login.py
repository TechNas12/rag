import asyncio

import pytest
from sqlalchemy import text

from app.auth import service

WRONG = "wrong password"


async def login(client, identifier, password, ip="100.64.0.1"):
    return await client.post(
        "/api/auth/login",
        json={"identifier": identifier, "password": password},
        headers={"X-Forwarded-For": ip},
    )


@pytest.mark.parametrize("identifier", ["sanket", " Sanket ", "me@example.com", "ME@Example.com "])
async def test_signs_in_with_username_or_email(client, account, identifier):
    r = await login(client, identifier, account.password)
    assert r.status_code == 200
    assert r.json()["username"] == "sanket"
    assert (await client.get("/api/auth/me")).status_code == 200


async def test_unknown_user_and_wrong_password_look_identical(client, account):
    unknown = await login(client, "nobody", WRONG)
    wrong = await login(client, "sanket", WRONG)
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()
    assert unknown.json()["error"]["code"] == "bad_credentials"


async def test_unknown_user_costs_the_same_password_check(client, account, monkeypatch):
    checked = []
    real = service.verify_password

    async def counting(password, hashed):
        checked.append(hashed)
        return await real(password, hashed)

    monkeypatch.setattr(service, "verify_password", counting)
    await login(client, "nobody", WRONG)
    assert len(checked) == 1
    assert checked[0].startswith("$argon2id$v=19$m=19456,t=2,p=1$")


async def test_sixth_attempt_is_blocked_even_with_right_password(client, account):
    for _ in range(5):
        assert (await login(client, "sanket", WRONG)).status_code == 401
    r = await login(client, "sanket", account.password)
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "too_many_attempts"
    assert 0 < int(r.headers["retry-after"]) <= 900


async def test_guesses_sent_together_are_limited_too(client, account):
    responses = await asyncio.gather(*(login(client, "sanket", WRONG) for _ in range(15)))
    assert sum(r.status_code == 401 for r in responses) <= 5


async def test_blocked_attempts_do_not_extend_the_block(client, account, age_attempts):
    for _ in range(5):
        await login(client, "sanket", WRONG)
    await age_attempts(minutes=14)
    assert (await login(client, "sanket", WRONG)).status_code == 429
    await age_attempts(minutes=2)
    assert (await login(client, "sanket", account.password)).status_code == 200


async def test_success_clears_earlier_failures(client, account, db):
    for _ in range(4):
        await login(client, "sanket", WRONG)
    assert (await login(client, "sanket", account.password)).status_code == 200
    assert (await db.execute(text("select count(*) from login_attempts"))).scalar_one() == 0


async def test_one_address_is_limited_across_names(client, account):
    for number in range(20):
        assert (await login(client, f"guess-{number}", WRONG)).status_code == 401
    assert (await login(client, "sanket", account.password)).status_code == 429
    other = await login(client, "sanket", account.password, ip="100.64.0.2")
    assert other.status_code == 200


async def test_a_forged_address_does_not_avoid_the_limit(client, account):
    for number in range(20):
        await login(client, f"guess-{number}", WRONG, ip=f"10.0.0.{number}, 100.64.0.1")
    assert (await login(client, "sanket", WRONG, ip="10.0.0.99, 100.64.0.1")).status_code == 429


async def test_day_old_attempts_are_deleted(client, account, age_attempts, db):
    await login(client, "nobody", WRONG)
    await age_attempts(minutes=1441)
    await login(client, "someone", WRONG)
    assert (await db.execute(text("select count(*) from login_attempts"))).scalar_one() == 1


async def test_username_and_email_share_one_limit(client, account):
    for identifier in ["sanket", "me@example.com"] * 2 + ["sanket"]:
        assert (await login(client, identifier, WRONG)).status_code == 401
    assert (await login(client, "me@example.com", WRONG)).status_code == 429


async def test_a_name_without_an_account_is_not_stored_as_typed(client, account, db):
    await login(client, "my secret password", WRONG)
    stored = (await db.execute(text("select identifier from login_attempts"))).scalar_one()
    assert "secret" not in stored


async def test_a_name_without_an_account_is_limited_like_a_real_one(client, account):
    for _ in range(5):
        assert (await login(client, "nobody", WRONG)).status_code == 401
    assert (await login(client, "nobody", WRONG)).status_code == 429


@pytest.mark.parametrize("identifier", ["san\x00ket", "san\nket", "san\x7fket"])
async def test_control_characters_in_the_name_are_refused(client, account, identifier):
    r = await login(client, identifier, WRONG)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_input"


async def test_broken_text_is_refused(client, account):
    body = b'{"identifier": "san\\ud800ket", "password": "\\ud800"}'
    r = await client.post(
        "/api/auth/login", content=body, headers={"Content-Type": "application/json"}
    )
    assert r.status_code == 422
