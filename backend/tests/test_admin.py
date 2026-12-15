LESSON = {
    "slug": "loops",
    "title": "Циклы",
    "theory": "Цикл for повторяет действие для каждого элемента. Это основа автоматизации.",
    "quiz": [{"question": "Что делает for?", "options": ["Повторяет", "Ничего"], "answer": 0}],
    "task": {
        "title": "Сумма списка",
        "language": "python",
        "statement": "Верните сумму элементов списка без sum().",
        "starter": "def total(xs):\n    pass\n",
        "solution": "def total(xs):\n    s = 0\n    for x in xs:\n        s += x\n    return s\n",
        "spec": {"function": "total"},
        "tests": [{"args": [[1, 2]], "expected": 3}, {"args": [[]], "expected": 0, "hidden": True}],
    },
}


async def test_create_course_lesson_and_export(admin, client, content):
    r = await admin.post("/api/admin/courses", json={"slug": "new-course", "title": "Новый курс", "short": "Описание курса", "language": "python"})
    assert r.status_code == 201, r.text
    r = await admin.post("/api/admin/courses/new-course/lessons", json={"lesson": LESSON, "module_index": 0})
    assert r.status_code == 201, r.text
    lesson_id = r.json()["id"]
    assert r.json()["lesson"]["task"]["title"] == "Сумма списка"
    # The learner sees the new course and can solve the task.
    assert "new-course" in [c["slug"] for c in (await client.get("/api/courses")).json()]
    r = await client.post("/api/tasks/new-course-loops/submit", json={"code": LESSON["task"]["solution"]})
    assert r.json()["status"] == "passed"
    # Bad data is rejected with readable errors.
    bad = {**LESSON, "quiz": [{"question": "Вопрос?", "options": ["a", "b"], "answer": 5}]}
    r = await admin.put(f"/api/admin/lessons/{lesson_id}", json={"lesson": bad})
    assert r.status_code == 422 and r.json()["detail"]["errors"]
    r = await admin.put(f"/api/admin/lessons/{lesson_id}", json={"lesson": {**LESSON, "title": "Циклы for"}, "published": False})
    assert r.status_code == 200
    assert (await client.get("/api/courses/new-course/lessons/loops")).status_code == 404
    text = (await admin.get("/api/admin/courses/new-course/export")).text
    assert "slug: new-course" in text and "Циклы for" in text
    assert (await admin.delete(f"/api/admin/lessons/{lesson_id}")).status_code == 204
    assert (await admin.delete("/api/admin/courses/py-test")).status_code == 409  # from content files


async def test_validate_task(admin):
    r = await admin.post("/api/admin/tasks/validate", json={"task": LESSON["task"]})
    assert r.json()["ok"] is True and [x["ok"] for x in r.json()["runs"]] == [True, True]
    wrong = {**LESSON["task"], "solution": "def total(xs):\n    return 1\n"}
    r = await admin.post("/api/admin/tasks/validate", json={"task": wrong})
    assert r.json()["ok"] is False
    r = await admin.post("/api/admin/tasks/validate", json={"task": {"title": "x"}})
    assert r.json()["ok"] is False and r.json()["errors"]


async def test_problem_crud_and_daily(admin, client, content):
    problem = {**LESSON["task"], "slug": "sum-list", "category": "arrays", "difficulty": "medium"}
    r = await admin.post("/api/admin/problems", json={"problem": problem})
    assert r.status_code == 201, r.text
    assert (await admin.post("/api/admin/problems", json={"problem": problem})).status_code == 409
    r = await admin.put("/api/admin/problems/sum-list", json={"problem": {**problem, "title": "Сумма"}})
    assert r.json()["title"] == "Сумма"
    from app.services.gamification import today

    r = await admin.put(f"/api/admin/daily/{today().isoformat()}", json={"task_slug": "sum-list", "bonus_xp": 77})
    assert r.status_code == 200
    d = (await client.get("/api/daily")).json()["today"]
    assert d["task"]["slug"] == "sum-list" and d["bonus_xp"] == 77


async def test_users_management(admin, client):
    users = (await admin.get("/api/admin/users")).json()
    ada = next(u for u in users if u["email"] == "ada@example.com")
    r = await admin.patch(f"/api/admin/users/{ada['id']}", json={"is_active": False})
    assert r.json()["is_active"] is False
    assert (await client.get("/api/auth/me")).status_code == 403
    me = next(u for u in users if u["email"] == "admin@example.com")
    assert (await admin.patch(f"/api/admin/users/{me['id']}", json={"role": "student"})).status_code == 422


async def test_draft_lesson(admin):
    r = await admin.post("/api/admin/ai/draft-lesson", json={"topic": "Циклы", "language": "python", "with_task": False})
    assert r.json()["valid"] is True and r.json()["draft"]["slug"] == "loops-intro"


async def test_system(admin):
    body = (await admin.get("/api/admin/system")).json()
    assert body["sandbox"]["mode"] == "local"
