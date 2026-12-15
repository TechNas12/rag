import pytest

from tests.conftest import raw_post
from tests.test_signup import VALID


@pytest.mark.parametrize("origin", [None, "null", "https://evil.example", "https://testserver:444"])
async def test_changes_need_our_origin(client, count_users, origin):
    headers = {"Origin": origin} if origin else {}
    r = await raw_post(client, "/api/auth/signup", json=VALID, headers=headers)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "bad_origin"
    assert await count_users() == 0


async def test_reading_does_not_need_an_origin(client):
    del client.headers["Origin"]
    assert (await client.get("/api/health")).status_code == 200
