async def test_course_flow_and_lesson_completion(client, content):
    courses = (await client.get("/api/courses")).json()
    assert [c["slug"] for c in courses] == ["py-test"]
    assert courses[0]["status"] == "available" and courses[0]["lessons"] == 2

    course = (await client.get("/api/courses/py-test")).json()
    assert course["modules"][0]["lessons"][0]["slug"] == "hello"

    lesson = (await client.get("/api/courses/py-test/lessons/hello")).json()
    assert lesson["quiz"][0]["options"] == ["Выводит текст", "Удаляет файл"]
    assert "answer" not in lesson["quiz"][0]
    assert lesson["next"]["slug"] == "add"

    r = await client.post("/api/courses/py-test/lessons/hello/read")
    assert r.json()["completed"] is False  # quiz not passed yet
    r = await client.post("/api/courses/py-test/lessons/hello/quiz", json={"answers": [1]})
    assert r.json()["passed"] is False and r.json()["results"][0]["answer"] == 0
    r = await client.post("/api/courses/py-test/lessons/hello/quiz", json={"answers": [0]})
    body = r.json()
    assert body["passed"] and body["completed"]
    reasons = [e["reason"] for e in body["rewards"]["events"]]
    assert "lesson" in reasons and "achievement" in reasons  # first lesson achievement

    # The second lesson completes only once its task is solved.
    await client.post("/api/courses/py-test/lessons/add/read")
    lesson = (await client.get("/api/courses/py-test/lessons/add")).json()
    assert lesson["task"]["slug"] == "py-test-add" and lesson["progress"]["completed"] is False
    r = await client.post("/api/tasks/py-test-add/submit", json={"code": "def add(a, b):\n    return a + b\n"})
    assert r.json()["status"] == "passed"
    assert any(e["reason"] == "lesson" for e in r.json()["rewards"]["events"])
    courses = (await client.get("/api/courses")).json()
    assert courses[0]["status"] == "completed" and courses[0]["percent"] == 100
    ach = (await client.get("/api/achievements")).json()
    unlocked = {a["code"] for a in ach["items"] if a["unlocked"]}
    assert {"first-lesson", "first-solve", "course-1"} <= unlocked


async def test_dashboard_and_paths(client, content):
    d = (await client.get("/api/dashboard")).json()
    assert d["level"]["level"] == 1 and d["streak"]["current"] == 0
    assert len(d["heatmap"]) == 182 and len(d["xp_chart"]) == 14
    assert d["daily"]["task"]["slug"] in {"double-it", "count-rows", "max-of-list"}
    assert d["recommendations"]["lessons"][0]["lesson_slug"] == "hello"
    assert {m["topic"] for m in d["mastery"]} >= {"python", "sql", "algorithms"}
    paths = (await client.get("/api/paths")).json()
    assert paths[0]["slug"] == "backend-python" and paths[0]["nodes"][0]["slug"] == "py-test"


async def test_projects_and_interview(client, content):
    projects = (await client.get("/api/projects")).json()
    assert projects[0]["slug"] == "mini-calc" and projects[0]["steps"] == 2
    detail = (await client.get("/api/projects/mini-calc")).json()
    assert [s["locked"] for s in detail["steps"]] == [False, True]
    await client.post("/api/tasks/mini-calc-step-1/submit", json={"code": "def plus(a, b):\n    return a + b\n"})
    r = await client.post("/api/tasks/mini-calc-step-2/submit", json={"code": "def minus(a, b):\n    return a - b\n"})
    assert any(e["reason"] == "project" and e["xp"] == 50 for e in r.json()["rewards"]["events"])
    assert (await client.get("/api/projects/mini-calc")).json()["completed"] is True

    tracks = (await client.get("/api/interview")).json()
    assert tracks[0]["questions"] == 1 and tracks[0]["problems"] == 1
    r = await client.put("/api/interview/py-interview-test/questions/0", json={"status": "known"})
    assert r.status_code == 200
    t = (await client.get("/api/interview/py-interview-test")).json()
    assert t["questions"][0]["status"] == "known" and t["problems"][0]["slug"] == "double-it"
    assert (await client.put("/api/interview/py-interview-test/questions/5", json={"status": "known"})).status_code == 404


async def test_leaderboard_and_xp_history(client, other, content):
    await client.post("/api/tasks/double-it/submit", json={"code": "def double(n):\n    return n * 2\n"})
    board = (await other.get("/api/leaderboard")).json()
    assert board[0]["name"] == "Ада" and board[0]["me"] is False and "email" not in board[0]
    hist = (await client.get("/api/xp/history")).json()
    assert any(e["reason"] == "task" for e in hist)
