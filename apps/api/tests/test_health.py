async def test_health_ok(client):
    response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


async def test_health_recovers_when_database_returns(app_with_unreachable_db):
    client, restore_db = app_with_unreachable_db
    response = await client.get("/api/health")
    assert response.status_code == 503
    assert response.json() == {"status": "degraded", "database": "unreachable"}
    await restore_db()
    assert (await client.get("/api/health")).status_code == 200


async def test_unknown_route_uses_error_format(client):
    response = await client.get("/api/nope")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
