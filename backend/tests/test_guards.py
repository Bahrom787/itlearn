"""Access rules that the UI relies on but the API must enforce on its own."""

from app.routers import admin as admin_router


async def test_project_steps_unlock_in_order(client, admin, content):
    r = await client.post("/api/tasks/mini-calc-step-2/submit", json={"code": "def minus(a, b):\n    return a - b\n"})
    assert r.status_code == 403
    assert (await client.get("/api/tasks/mini-calc-step-2")).status_code == 403
    assert (await admin.get("/api/tasks/mini-calc-step-2")).status_code == 200  # admins can preview
    await client.post("/api/tasks/mini-calc-step-1/submit", json={"code": "def plus(a, b):\n    return a + b\n"})
    r = await client.post("/api/tasks/mini-calc-step-2/submit", json={"code": "def minus(a, b):\n    return a - b\n"})
    assert r.status_code == 200 and r.json()["status"] == "passed"


async def test_hints_without_ai_end_gracefully(client, content, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "openrouter_api_key", "")
    for _ in range(2):
        assert (await client.post("/api/tasks/py-test-add/hint")).json()["source"] == "author"
    r = await client.post("/api/tasks/py-test-add/hint")
    assert r.status_code == 200 and r.json()["exhausted"] is True and r.json()["source"] == "none"


async def test_problem_from_content_files_cannot_be_deleted_after_edit(admin, content, monkeypatch):
    monkeypatch.setattr(admin_router, "file_slugs", lambda: {"courses": set(), "lessons": set(), "problems": {"double-it"}})
    task = (await admin.get("/api/admin/tasks/double-it")).json()
    assert task  # exists
    assert (await admin.delete("/api/admin/problems/double-it")).status_code == 409


async def test_problems_category_other(client, content):
    r = (await client.get("/api/problems", params={"category": "other"})).json()
    assert all(not x.get("category") for x in r["items"])


async def test_open_app_runs_code_only_with_strong_isolation(monkeypatch):
    """Reachable from outside + ordinary Docker = no code execution."""
    import httpx
    import pytest

    from app.config import get_settings
    from app.services import judge

    runner = {"profile": "trusted"}
    ran = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/limits":
            return httpx.Response(200, json=runner)
        ran.append(1)
        return httpx.Response(200, json={"stdout": "", "stderr": "", "exit_code": 0})

    monkeypatch.setattr(get_settings(), "judge_local", False)
    monkeypatch.setattr(judge, "_transport", httpx.MockTransport(handler))
    job = judge.build_run_job("python")
    await judge.execute(job, "print(1)")  # only this computer: ordinary Docker is enough
    assert len(ran) == 1
    monkeypatch.setattr(get_settings(), "app_bind", "0.0.0.0")
    with pytest.raises(judge.JudgeUnavailable, match="gVisor"):
        await judge.execute(job, "print(1)")
    assert len(ran) == 1
    runner["profile"] = "untrusted"
    await judge.execute(job, "print(1)")
    assert len(ran) == 2
    runner["profile"] = "trusted"
    monkeypatch.setattr(get_settings(), "sandbox_trust_users", True)
    await judge.execute(job, "print(1)")
    assert len(ran) == 3
