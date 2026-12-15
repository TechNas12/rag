import uuid


def admin_routes(app) -> list[tuple[str, str]]:
    return [
        (method.upper(), path.replace("{", "").replace("}", ""))
        for path, methods in app.openapi()["paths"].items()
        if path.startswith("/api/admin")
        for method in methods
    ]


async def test_members_and_visitors_cannot_use_admin_routes(app, member, new_client):
    routes = [
        (method, path.replace("invite_id", str(uuid.uuid4())).replace("user_id", str(uuid.uuid4())))
        for method, path in admin_routes(app)
    ]
    assert len(routes) >= 5
    for method, path in routes:
        assert (await member.request(method, path)).status_code == 403, (method, path)
        assert (await new_client.request(method, path)).status_code == 401, (method, path)


async def test_admin_sees_people(admin, member):
    people = (await admin.get("/api/admin/users")).json()
    assert [(p["username"], p["is_admin"]) for p in people] == [("sanket", True), ("member", False)]
    assert "password" not in str(people)


async def test_reset_link_for_unknown_person_is_not_found(admin):
    r = await admin.post(f"/api/admin/users/{uuid.uuid4()}/reset-link")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"
