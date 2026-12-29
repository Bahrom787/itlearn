"""Talks to the judge: builds a job for a task, runs it in the sandbox, cleans the report.

Two transports:
  * the sandbox runner service (``SANDBOX_URL``) — every job in a fresh locked-down container;
  * ``JUDGE_LOCAL=true`` (development and content validation only) — the judge runs as a local
    process **without isolation**. Production refuses this setting.
"""

from __future__ import annotations

import asyncio
import json
import os
import secrets
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

import httpx

from ..config import get_settings

MARK = "@@ITLEARN@@"
FILENAMES = {
    "python": "solution.py",
    "javascript": "solution.js",
    "typescript": "solution.ts",
    "react": "solution.jsx",
    "html": "index.html",
    "css": "style.css",
    "sql": "solution.sql",
    "git": "solution.sh",
}
MAX_CODE = 100_000

# Injected in tests.
_transport: httpx.AsyncBaseTransport | None = None


class JudgeUnavailable(Exception):
    pass


def set_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    global _transport
    _transport = transport


def judge_path() -> Path:
    s = get_settings()
    if s.judge_path:
        return Path(s.judge_path)
    return Path(__file__).resolve().parents[3] / "sandbox" / "judge" / "judge.py"


def build_job(task: dict, code: str, *, include_hidden: bool) -> dict:
    """task: {language, spec, tests} as stored in the database."""
    tests = [t for t in task["tests"] if include_hidden or not t.get("hidden")]
    return {
        "language": task["language"],
        "kind": "test",
        "spec": task.get("spec") or {},
        "cases": tests,
    }


def build_run_job(language: str, stdin: str = "", setup: str = "", timeout: int = 10) -> dict:
    return {"language": language, "kind": "run", "stdin": stdin, "setup": setup, "timeout": timeout}


async def execute(job: dict, code: str) -> dict:
    """Runs a job and returns the judge's JSON result (raises JudgeUnavailable)."""
    if len(code) > MAX_CODE:
        return {"status": "error", "message": "Код слишком длинный (максимум 100 000 символов)"}
    nonce = secrets.token_hex(16)
    job = {**job, "nonce": nonce}
    files = [
        {"path": FILENAMES[job["language"]], "content": code},
        {"path": "spec.json", "content": json.dumps(job, ensure_ascii=False)},
    ]
    s = get_settings()
    if s.judge_local:
        stdout, stderr, info = await asyncio.to_thread(_run_local, files)
    else:
        stdout, stderr, info = await _run_remote(files)
    return parse_output(stdout, stderr, info, nonce)


def parse_output(stdout: str, stderr: str, info: dict, nonce: str) -> dict:
    prefix = MARK + nonce + " "
    for line in stdout.splitlines():
        if line.startswith(prefix):
            try:
                return json.loads(line[len(prefix):])
            except ValueError:
                break
    if info.get("timed_out"):
        return {"status": "timeout", "message": "Проверка не уложилась в общий лимит времени", "tests": []}
    if info.get("oom_killed"):
        return {"status": "error", "message": "Программа превысила лимит памяти песочницы", "tests": []}
    if info.get("output_truncated"):
        return {"status": "error", "message": "Программа вывела слишком много текста", "tests": []}
    tail = (stderr or stdout or "")[-1500:]
    return {"status": "error", "message": "Проверка завершилась без результата." + (f"\n{tail}" if tail else ""), "tests": []}


async def _require_isolation() -> None:
    """Ask the runner, not the settings: only it knows how containers are really started."""
    s = get_settings()
    if not s.needs_strong_isolation:
        return
    profile = None
    try:
        async with httpx.AsyncClient(timeout=5, transport=_transport) as client:
            r = await client.get(f"{s.sandbox_url}/limits", headers={"Authorization": f"Bearer {s.sandbox_token}"})
            if r.status_code == 200:
                profile = r.json().get("profile")
    except (httpx.HTTPError, ValueError):
        pass
    if profile != "untrusted":
        raise JudgeUnavailable(
            "Приложение доступно не только с этого компьютера, а песочница работает без усиленной изоляции, "
            "поэтому запуск кода выключен. Включите профиль gVisor: docs/UNTRUSTED_CODE_DEPLOYMENT.md"
        )


async def _run_remote(files: list[dict]) -> tuple[str, str, dict]:
    await _require_isolation()
    s = get_settings()
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(s.sandbox_timeout + 30, connect=5), transport=_transport) as client:
            r = await client.post(
                f"{s.sandbox_url}/run",
                json={"files": files, "timeout": s.sandbox_timeout},
                headers={"Authorization": f"Bearer {s.sandbox_token}"},
            )
    except httpx.HTTPError as exc:
        raise JudgeUnavailable("Песочница для запуска кода недоступна. Запущен ли сервис sandbox?") from exc
    if r.status_code != 200:
        raise JudgeUnavailable(f"Песочница ответила кодом {r.status_code}")
    data = r.json()
    if data.get("error"):
        raise JudgeUnavailable(data["error"])
    return data.get("stdout", ""), data.get("stderr", ""), data


def _run_local(files: list[dict]) -> tuple[str, str, dict]:
    path = judge_path()
    if not path.exists():
        raise JudgeUnavailable(f"Не найден judge.py: {path}")
    with tempfile.TemporaryDirectory(prefix="itlearn-ws-") as ws:
        for f in files:
            Path(ws, f["path"]).write_text(f["content"], encoding="utf-8")
        env = {**os.environ, "JUDGE_NODE_MODULES": str(path.parent / "node_modules")}
        try:
            r = subprocess.run([sys.executable, str(path)], cwd=ws, capture_output=True, text=True,
                               timeout=get_settings().sandbox_timeout, env=env)
        except subprocess.TimeoutExpired:
            return "", "", {"timed_out": True}
        return r.stdout, r.stderr, {"exit_code": r.returncode}


def public_report(result: dict) -> dict:
    """Hide inputs/expected/actual of hidden tests before a report reaches the learner."""
    out = dict(result)
    tests = []
    for t in result.get("tests", []) or []:
        if t.get("hidden"):
            t = {k: v for k, v in t.items() if k in ("index", "name", "hidden", "passed", "time_ms", "timeout", "skipped")}
            if not t.get("passed") and not t.get("skipped"):
                t["error"] = "Скрытый тест не пройден. Проверьте граничные случаи: пустые данные, отрицательные числа, большие значения."
        tests.append(t)
    out["tests"] = tests
    return out


async def sandbox_health() -> dict[str, Any]:
    s = get_settings()
    if s.judge_local:
        return {"ok": judge_path().exists(), "mode": "local", "warning": "JUDGE_LOCAL: код выполняется без изоляции"}
    try:
        async with httpx.AsyncClient(timeout=5, transport=_transport) as client:
            r = await client.get(f"{s.sandbox_url}/health")
            health = r.json()
            limits = {}
            if health.get("docker"):
                lr = await client.get(f"{s.sandbox_url}/limits", headers={"Authorization": f"Bearer {s.sandbox_token}"})
                if lr.status_code == 200:
                    limits = lr.json()
            return {**health, "mode": "docker", "limits": limits}
    except (httpx.HTTPError, ValueError):
        return {"ok": False, "mode": "docker", "error": "Сервис песочницы недоступен"}
