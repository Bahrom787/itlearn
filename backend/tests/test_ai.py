from .conftest import parse_sse


async def test_explain(client, content, fake_ai):
    r = await client.post("/api/ai/explain", json={"course_slug": "py-test", "lesson_slug": "add", "depth": "simple"})
    assert r.status_code == 200 and "return" in r.json()["text"]
    prompt = fake_ai.requests[0]["body"]["messages"][1]["content"]
    assert "Сложение" in prompt and "complete beginner" in prompt


async def test_analyze_strips_full_solution_when_unsolved(client, content, fake_ai):
    assert (await client.post("/api/tasks/py-test-add/analyze", json={})).status_code == 422
    await client.post("/api/tasks/py-test-add/submit", json={"code": "def add(a, b):\n    pass\n"})
    r = await client.post("/api/tasks/py-test-add/analyze", json={})
    body = r.json()
    assert body["summary"] == "Функция ничего не возвращает." and body["mistakes"][0]["line"] == 2
    assert "def add" not in body["mistakes"][0]["how_to_fix"] and "Попробуйте написать" in body["mistakes"][0]["how_to_fix"]
    sent = fake_ai.requests[0]["body"]["messages"][1]["content"]
    assert "Failed test" in sent and "pass" in sent


async def test_review_with_metrics(client, content):
    r = await client.post("/api/tasks/double-it/review", json={"code": "def double(n):\n    q = n\n    return q * 2\n"})
    body = r.json()
    assert body["score"] == 8 and body["metrics"]["functions"][0]["name"] == "double"
    assert any("Однобуквенные" in n for n in body["notes"])
    r = await client.post("/api/ai/review", json={"code": "var a = 1; if (a == 1) {}", "language": "javascript"})
    assert r.status_code == 200 and any("var" in n for n in r.json()["notes"])


async def test_generate_exercise_is_validated_and_private(client, other, content, fake_ai):
    r = await client.post("/api/ai/exercises", json={"topic": "умножение", "language": "python", "difficulty": "easy"})
    assert r.status_code == 201, r.text
    slug = r.json()["slug"]
    assert slug.startswith("ai-") and r.json()["kind"] == "generated"
    assert (await other.get(f"/api/tasks/{slug}")).status_code == 404
    r = await client.post(f"/api/tasks/{slug}/submit", json={"code": "def triple(n):\n    return 3 * n\n"})
    assert r.json()["status"] == "passed"
    assert [t["slug"] for t in (await client.get("/api/practice/generated")).json()] == [slug]
    assert slug not in [p["slug"] for p in (await client.get("/api/problems")).json()["items"]]


async def test_generate_rejects_broken_solution(client, content, fake_ai):
    from .fake_openrouter import RESPONSES

    broken = {**RESPONSES["generate"], "solution": "def triple(n):\n    return n * 4\n"}
    fake_ai.overrides["generate"] = broken
    r = await client.post("/api/ai/exercises", json={"topic": "умножение", "language": "python", "difficulty": "easy"})
    assert r.status_code == 502 and fake_ai.count("generate") == 2


async def test_roadmap_generation_drops_unknown_refs(client, content):
    r = await client.get("/api/roadmap")
    assert r.json()["path"]["slug"] == "backend-python" and r.json()["personal"] is None
    r = await client.post("/api/roadmap/generate", json={"hours_per_week": 5, "goal": "Python backend"})
    body = r.json()
    refs = [i["ref"] for w in body["weeks"] for i in w["items"]]
    assert refs == ["py-test", "py-test/add", "double-it"]
    assert body["weeks"][0]["items"][1]["title"] == "Сложение"
    assert body["progress"] == {"done": 0, "total": 3}
    await client.post("/api/tasks/double-it/submit", json={"code": "def double(n):\n    return n * 2\n"})
    assert (await client.get("/api/roadmap")).json()["personal"]["progress"]["done"] == 1


async def test_tutor_chat_stream_bound_to_unsolved_task(client, content, fake_ai):
    r = await client.post("/api/ai/conversations", json={"task_slug": "py-test-add", "code": "def add(a, b): pass"})
    conv = r.json()
    assert conv["title"] == "Задача: Сложите два числа"
    r = await client.post(f"/api/ai/conversations/{conv['id']}/messages", json={"content": "Как решить?"})
    events = parse_sse(r.text)
    assert events[0][0] == "delta" and events[-1][0] == "done"
    assert events[-1][1]["replaced"] is True  # long code removed: the task is not solved
    system = fake_ai.requests[0]["body"]["messages"][0]["content"]
    assert "do not give the full solution" in system
    saved = (await client.get(f"/api/ai/conversations/{conv['id']}")).json()["messages"]
    assert [m["role"] for m in saved] == ["user", "assistant"] and "def add" not in saved[1]["content"]


async def test_interview_mode_and_errors(client, content, fake_ai):
    conv = (await client.post("/api/ai/conversations", json={"mode": "interview", "topic": "Python"})).json()
    assert conv["mode"] == "interview"
    fake_ai.fail_status = 402
    r = await client.post(f"/api/ai/conversations/{conv['id']}/messages", json={"content": "Начнём"})
    events = parse_sse(r.text)
    assert events[-1][0] == "error" and "402" in events[-1][1]["detail"]
    assert fake_ai.requests[0]["kind"] == "interview"
    r = await client.post("/api/ai/explain", json={"topic": "циклы"})
    assert r.status_code == 502


async def test_ai_usage_logged(admin, client, content):
    await client.post("/api/ai/explain", json={"topic": "циклы"})
    usage = (await admin.get("/api/admin/ai-usage")).json()
    assert usage["features"][0]["feature"] == "explain" and usage["recent"][0]["user"] == "ada@example.com"


async def test_ai_not_configured(client, content, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "openrouter_api_key", "")
    r = await client.post("/api/ai/explain", json={"topic": "циклы"})
    assert r.status_code == 503 and "OPENROUTER_API_KEY" in r.json()["detail"]


async def test_keys_in_learner_code_do_not_reach_the_model(client, content, fake_ai):
    key, token = "sk-or-v1-" + "a1b2c3d4" * 6, "1234567890:" + "Ab3" * 11 + "Zz"
    code = f'KEY = "{key}"\nBOT = "{token}"\npassword = "qwerty12345"\ndef double(n):\n    return n * 2\n'
    r = await client.post("/api/tasks/double-it/review", json={"code": code})
    assert r.status_code == 200, r.text
    sent = "\n".join(m["content"] for m in fake_ai.requests[0]["body"]["messages"])
    assert key not in sent and token not in sent and "скрыто" in sent
    assert "return n * 2" in sent and "qwerty12345" in sent  # a made-up exercise value stays readable
