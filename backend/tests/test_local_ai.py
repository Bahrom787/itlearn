"""Answers from a program on the owner's computer. The program here is a stand-in without a model."""

import json

import httpx
import pytest

from app.config import get_settings
from app.services import ai

from .conftest import parse_sse


@pytest.fixture
def magnitude(monkeypatch):
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path == "/inference/v1/models":
            return httpx.Response(200, json={"data": [{"id": "qwen4", "context_length": 32768, "reasoning": {"supported_efforts": ["off", "high"]}}]})
        body = json.loads(request.content)
        assert request.url.path == "/inference/v1/chat/completions" and body["model"] == "qwen4" and body["stream"] is True
        text = json.dumps({"summary": "Ошибка в return", "mistakes": []}, ensure_ascii=False) if "response_format" in body else "Локальный ответ"
        chunks = [{"choices": [{"delta": {"content": text}, "finish_reason": "stop"}]}, {"choices": [], "usage": {"prompt_tokens": 70, "completion_tokens": 9}}]
        return httpx.Response(200, text="".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n", headers={"content-type": "text/event-stream"})

    ai.set_transport(httpx.MockTransport(handler))
    monkeypatch.setattr(get_settings(), "ai_provider", "magnitude")
    return requests


async def test_tutor_answers_from_this_computer(client, admin, content, magnitude):
    r = await client.post("/api/ai/explain", json={"topic": "циклы"})
    assert r.status_code == 200 and r.json()["text"] == "Локальный ответ"
    conv = (await client.post("/api/ai/conversations", json={"topic": "Python"})).json()
    events = parse_sse((await client.post(f"/api/ai/conversations/{conv['id']}/messages", json={"content": "Привет"})).text)
    assert events[-1][0] == "done"
    assert {q.url.host for q in magnitude} == {"127.0.0.1"} and all("authorization" not in q.headers for q in magnitude)
    status = (await client.get("/api/ai/status")).json()
    assert (status["configured"], status["provider"], status["local"], status["model"]) == (True, "Magnitude", True, "qwen4")
    usage = (await admin.get("/api/admin/ai-usage")).json()
    assert usage["recent"][0]["model"] == "qwen4" and usage["recent"][0]["tokens"] == 79


async def test_program_that_is_not_running(client, content, monkeypatch):
    def refuse(request):
        raise httpx.ConnectError("refused")

    ai.set_transport(httpx.MockTransport(refuse))
    monkeypatch.setattr(get_settings(), "ai_provider", "lmstudio")
    r = await client.post("/api/ai/explain", json={"topic": "циклы"})
    assert r.status_code == 502 and "LM Studio не отвечает" in r.json()["detail"]
    r = await client.post("/api/tasks/double-it/submit", json={"code": "def double(n):\n    return n * 2\n"})
    assert r.json()["status"] == "passed"  # checking tasks does not need AI


async def test_daily_limit_of_a_paid_service(client, content, fake_ai, monkeypatch):
    monkeypatch.setattr(get_settings(), "ai_daily_tokens_per_user", 200)
    codes = [(await client.post("/api/ai/explain", json={"topic": "циклы"})).status_code for _ in range(3)]
    assert codes == [200, 200, 502] and fake_ai.count("explain") == 2  # 150 tokens each
