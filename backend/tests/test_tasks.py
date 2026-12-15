from datetime import timedelta

from app.models import User
from app.services.gamification import level_info, today, touch_streak


async def test_task_detail_hides_hidden_tests_and_solution(client, content):
    t = (await client.get("/api/tasks/double-it")).json()
    assert t["languages"] == ["python", "javascript"]
    assert "solution" not in t and "export function double" in t["starters"]["javascript"]
    assert len(t["tests"]) == 1 and t["hidden_tests"] == 1
    assert t["hints"] == [] and t["hints_total"] == 1
    assert (await client.get("/api/tasks/double-it/solution")).status_code == 403


async def test_run_and_submit(client, content):
    wrong = "def double(n):\n    return n + 2\n"
    r = await client.post("/api/tasks/double-it/run", json={"code": wrong})
    body = r.json()
    assert body["kind"] == "run" and body["total"] == 1  # only visible tests
    assert body["status"] == "passed"  # 2 + 2 == 2 * 2
    r = await client.post("/api/tasks/double-it/submit", json={"code": wrong})
    body = r.json()
    assert body["status"] == "failed" and body["total"] == 2
    hidden = [t for t in body["tests"] if t["hidden"]][0]
    assert "expected" not in hidden and "input" not in hidden and "Скрытый тест" in hidden["error"]
    assert body["rewards"]["xp"] == 0

    r = await client.post("/api/tasks/double-it/submit", json={"code": "export function double(n) { return n * 2; }", "language": "javascript"})
    body = r.json()
    assert body["status"] == "passed" and body["first_solve"]
    assert body["rewards"]["events"][0] == {"reason": "task", "xp": 20, "title": "Задача «Удвоить число» решена"}
    # second solve gives nothing
    r = await client.post("/api/tasks/double-it/submit", json={"code": "def double(n):\n    return n * 2\n"})
    assert r.json()["rewards"]["xp"] == 0
    assert (await client.get("/api/tasks/double-it/solution", params={"language": "javascript"})).json()["code"].startswith("export")
    subs = (await client.get("/api/tasks/double-it/submissions")).json()
    assert len(subs) == 4
    full = (await client.get(f"/api/submissions/{subs[0]['id']}")).json()
    assert full["code"].startswith("def double")
    me = (await client.get("/api/auth/me")).json()
    assert me["xp"] >= 20 and me["streak"]["current"] == 1


async def test_wrong_language_and_other_users_submission(client, other, content):
    r = await client.post("/api/tasks/double-it/submit", json={"code": "x", "language": "sql"})
    assert r.status_code == 422
    await client.post("/api/tasks/double-it/run", json={"code": "def double(n):\n    return n * 2\n"})
    sid = (await client.get("/api/tasks/double-it/submissions")).json()[0]["id"]
    assert (await other.get(f"/api/submissions/{sid}")).status_code == 404


async def test_sql_task(client, content):
    r = await client.post("/api/tasks/count-rows/submit", json={"code": "SELECT COUNT(*) AS n FROM users"})
    assert r.json()["status"] == "passed"
    r = await client.post("/api/tasks/count-rows/submit", json={"code": "SELECT * FROM nope"})
    assert r.json()["status"] != "passed"


async def test_hints_reduce_reward_then_ai_hints(client, content, fake_ai):
    t = (await client.get("/api/tasks/py-test-add")).json()
    assert t["reward"] == 20
    r = (await client.post("/api/tasks/py-test-add/hint", json={"code": ""})).json()
    assert r["source"] == "author" and r["hint"] == "Используйте оператор +" and r["reward"] == 17
    r = (await client.post("/api/tasks/py-test-add/hint")).json()
    assert r["remaining"] == 0 and r["reward"] == 14
    r = (await client.post("/api/tasks/py-test-add/hint", json={"code": "def add(a, b):\n    pass"})).json()
    assert r["source"] == "ai" and r["stage"] == 1 and "оператор" in r["hint"]
    assert fake_ai.count("hint") == 1
    t = (await client.get("/api/tasks/py-test-add")).json()
    assert len(t["hints"]) == 2 and len(t["ai_hints"]) == 1
    r = await client.post("/api/tasks/py-test-add/submit", json={"code": "def add(a, b):\n    return a + b\n"})
    task_event = [e for e in r.json()["rewards"]["events"] if e["reason"] == "task"][0]
    assert task_event["xp"] == 11  # 20 * (1 - 3 * 0.15)


async def test_reveal_needs_attempts_and_cancels_xp(client, content):
    assert (await client.post("/api/tasks/max-of-list/reveal")).status_code == 403
    for _ in range(3):
        await client.post("/api/tasks/max-of-list/submit", json={"code": "def biggest(xs):\n    return 0\n"})
    r = await client.post("/api/tasks/max-of-list/reveal")
    assert "best" in r.json()["code"]
    r = await client.post("/api/tasks/max-of-list/submit", json={"code": "def biggest(xs):\n    return max(xs)\n"})
    assert r.json()["status"] == "passed"
    assert not [e for e in r.json()["rewards"]["events"] if e["reason"] == "task"]


async def test_problems_filters(client, content):
    data = (await client.get("/api/problems")).json()
    assert [p["slug"] for p in data["items"]] == ["double-it", "count-rows", "max-of-list"]
    assert (await client.get("/api/problems", params={"difficulty": "hard"})).json()["items"][0]["slug"] == "max-of-list"
    assert [p["slug"] for p in (await client.get("/api/problems", params={"language": "javascript"})).json()["items"]] == ["double-it"]
    assert [p["slug"] for p in (await client.get("/api/problems", params={"interview": True})).json()["items"]] == ["double-it"]
    await client.post("/api/tasks/count-rows/submit", json={"code": "SELECT COUNT(*) AS n FROM users"})
    assert [p["slug"] for p in (await client.get("/api/problems", params={"status": "solved"})).json()["items"]] == ["count-rows"]


async def test_daily_bonus(client, content):
    daily = (await client.get("/api/daily")).json()["today"]
    slug = daily["task"]["slug"]
    solutions = {"double-it": "def double(n):\n    return n * 2\n", "count-rows": "SELECT COUNT(*) AS n FROM users;",
                 "max-of-list": "def biggest(xs):\n    return max(xs)\n"}
    r = await client.post(f"/api/tasks/{slug}/submit", json={"code": solutions[slug]})
    assert any(e["reason"] == "daily" for e in r.json()["rewards"]["events"])
    assert (await client.get("/api/daily")).json()["today"]["completed"] is True


async def test_draft_saved(client, content):
    await client.put("/api/tasks/double-it/draft", json={"code": "export function double(n) {}", "language": "javascript"})
    t = (await client.get("/api/tasks/double-it")).json()
    assert t["draft"] == {"code": "export function double(n) {}", "language": "javascript"}


def test_levels():
    assert level_info(0)["level"] == 1
    assert level_info(99)["level"] == 1
    assert level_info(100)["level"] == 2
    assert level_info(300)["level"] == 3
    info = level_info(450)
    assert info["level"] == 3 and info["next_level_xp"] == 600 and info["progress"] == 0.5


def test_streak():
    u = User(email="s@x", password_hash="x", streak_current=0, streak_best=0)
    d = today()
    touch_streak(u, d - timedelta(days=2))
    touch_streak(u, d - timedelta(days=1))
    assert u.streak_current == 2
    touch_streak(u, d - timedelta(days=1))
    assert u.streak_current == 2
    touch_streak(u, d + timedelta(days=1))  # skipped a day
    assert u.streak_current == 1 and u.streak_best == 2
