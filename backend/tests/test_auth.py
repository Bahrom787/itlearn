async def test_register_login_me(anon):
    r = await anon.post("/api/auth/register", json={"email": "New@Example.com", "password": "password123", "name": "Нова"})
    assert r.status_code == 201
    user = r.json()
    assert user["email"] == "new@example.com" and user["role"] == "student"
    assert user["level"]["level"] == 1 and user["xp"] == 0
    assert (await anon.get("/api/auth/me")).json()["name"] == "Нова"
    await anon.post("/api/auth/logout")
    assert (await anon.get("/api/auth/me")).status_code == 401
    r = await anon.post("/api/auth/login", json={"email": "new@example.com", "password": "wrong-pass"})
    assert r.status_code == 401
    r = await anon.post("/api/auth/login", json={"email": "new@example.com", "password": "password123"})
    assert r.status_code == 200


async def test_duplicate_and_short_password(anon, client):
    r = await anon.post("/api/auth/register", json={"email": "ada@example.com", "password": "password123"})
    assert r.status_code == 409
    r = await anon.post("/api/auth/register", json={"email": "x@example.com", "password": "short"})
    assert r.status_code == 422


async def test_profile_update(client, content):
    r = await client.patch("/api/auth/me", json={"skill_level": "intermediate", "goal": "Стать бэкенд-разработчиком",
                                                 "path_slug": "backend-python", "preferred_language": "python", "onboarded": True})
    assert r.status_code == 200, r.text
    me = r.json()
    assert me["skill_level"] == "intermediate" and me["path_slug"] == "backend-python" and me["onboarded"] is True
    r = await client.patch("/api/auth/me", json={"path_slug": "no-such-path"})
    assert r.status_code == 422


async def test_requires_auth(anon):
    for url in ("/api/courses", "/api/dashboard", "/api/problems", "/api/roadmap"):
        assert (await anon.get(url)).status_code == 401


async def test_admin_only(client, admin):
    assert (await client.get("/api/admin/stats")).status_code == 403
    assert (await admin.get("/api/admin/stats")).status_code == 200
