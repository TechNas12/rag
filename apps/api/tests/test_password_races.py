"""Access gained with an old password must end when that password is replaced."""

import asyncio

import pytest

from app.auth import service
from tests.test_reset import NEW, login, reset

OLD = "member password 1"


@pytest.fixture
def hold_after_check(monkeypatch):
    """Pauses the next password check just after it passes, until `release` is set."""
    checked, release = asyncio.Event(), asyncio.Event()
    real = service.verify_password

    async def held(password: str, hashed: str) -> bool:
        result = await real(password, hashed)
        if not checked.is_set():
            checked.set()
            await release.wait()
        return result

    monkeypatch.setattr(service, "verify_password", held)
    return checked, release


async def test_sign_in_with_the_old_password_during_a_reset_is_refused(
    member_reset_token, new_client, third_client, hold_after_check
):
    checked, release = hold_after_check
    sign_in = asyncio.create_task(login(new_client, "member", OLD))
    await checked.wait()
    assert (await reset(third_client, member_reset_token)).status_code == 204
    release.set()
    assert (await sign_in).status_code == 401
    assert (await new_client.get("/api/auth/me")).status_code == 401


async def test_changing_password_during_a_reset_does_not_undo_it(
    member, member_reset_token, third_client, hold_after_check
):
    checked, release = hold_after_check
    body = {"current_password": OLD, "new_password": "chosen by a thief"}
    change = asyncio.create_task(member.post("/api/auth/password", json=body))
    await checked.wait()
    assert (await reset(third_client, member_reset_token)).status_code == 204
    release.set()
    assert (await change).status_code == 403
    assert (await login(third_client, "member", NEW)).status_code == 200


async def test_changing_password_cancels_an_unused_reset_link(
    member, member_reset_token, third_client
):
    body = {"current_password": OLD, "new_password": NEW}
    assert (await member.post("/api/auth/password", json=body)).status_code == 204
    assert (await reset(third_client, member_reset_token, "another pass 3")).status_code == 410
