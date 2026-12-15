"""A stand-in for the OpenRouter chat-completions API, used by the tests (no network)."""

import json
import re

import httpx

LONG_CODE = "```python\ndef add(a, b):\n    x = a\n    y = b\n    s = x + y\n    t = s\n    u = t\n    return u\n```"

RESPONSES = {
    "explain": "**Коротко:** функция возвращает значение через `return`.",
    "analyze": {
        "summary": "Функция ничего не возвращает.",
        "mistakes": [{"line": 2, "title": "Нет return", "explanation": "pass ничего не делает", "how_to_fix": "Верните сумму. " + LONG_CODE}],
        "concept": "return",
        "next_step": "Добавьте return",
        "encouragement": "Вы близко!",
    },
    "hint": {"hint": "Подумайте, какой оператор складывает числа."},
    "review": {
        "score": 8,
        "summary": "Чистый код.",
        "strengths": ["Понятные имена"],
        "issues": [{"line": 1, "severity": "info", "category": "style", "message": "Добавьте docstring", "suggestion": "Опишите функцию"}],
        "complexity": {"time": "O(1)", "space": "O(1)", "comment": "Константа"},
        "next_steps": ["Попробуйте задачу сложнее"],
    },
    "generate": {
        "title": "Утроить число",
        "statement": "Напишите функцию triple(n), которая возвращает n * 3.\n\nПример: triple(2) == 6",
        "starter": "def triple(n):\n    pass\n",
        "solution": "def triple(n):\n    return n * 3\n",
        "hints": ["Умножьте на 3"],
        "tags": ["арифметика"],
        "minutes": 5,
        "spec": {"function": "triple"},
        "tests": [{"args": [2], "expected": 6}, {"args": [0], "expected": 0}, {"args": [-1], "expected": -3, "hidden": True}],
    },
    "roadmap": {
        "summary": "План на месяц.",
        "weeks": [
            {"week": 1, "focus": "Основы", "goals": ["Пройти курс"],
             "items": [{"type": "course", "ref": "py-test", "title": "x", "why": "База", "minutes": 60},
                       {"type": "lesson", "ref": "py-test/add", "title": "x", "why": "Функции", "minutes": 20},
                       {"type": "problem", "ref": "does-not-exist", "title": "Выдуманная", "why": "?", "minutes": 10}]},
            {"week": 2, "focus": "Практика", "goals": ["Задачи"],
             "items": [{"type": "problem", "ref": "double-it", "title": "x", "why": "Практика", "minutes": 15}]},
        ],
        "milestones": ["Первый проект"],
        "tips": ["Каждый день по чуть-чуть"],
    },
    "draft": {
        "slug": "loops-intro",
        "title": "Циклы",
        "minutes": 10,
        "theory": "Цикл for повторяет действие для каждого элемента последовательности. Это удобно.",
        "quiz": [{"question": "Что делает for?", "options": ["Повторяет", "Удаляет"], "answer": 0, "explanation": "Повторяет."}],
        "task": None,
    },
}


class FakeOpenRouter:
    def __init__(self) -> None:
        self.requests: list[dict] = []
        self.fail_status: int | None = None
        self.stream_text = ["Давайте ", "разберёмся. ", LONG_CODE]
        self.overrides: dict[str, object] = {}

    def _kind(self, body: dict) -> str:
        text = json.dumps(body["messages"], ensure_ascii=False)
        m = re.search(r"\[feature:(\w+)\]", text)
        if not m:
            raise AssertionError("unexpected prompt")
        return m.group(1)

    def handler(self, request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer sk-test"
        body = json.loads(request.content)
        kind = self._kind(body)
        self.requests.append({"kind": kind, "body": body})
        if self.fail_status:
            return httpx.Response(self.fail_status, json={"error": {"message": "fail"}})
        usage = {"prompt_tokens": 100, "completion_tokens": 50}
        if body.get("stream"):
            chunks = [f"data: {json.dumps({'choices': [{'delta': {'content': t}}]})}\n\n" for t in self.stream_text]
            chunks.append(f"data: {json.dumps({'choices': [], 'usage': usage})}\n\ndata: [DONE]\n\n")
            return httpx.Response(200, text="".join(chunks), headers={"content-type": "text/event-stream"})
        payload = self.overrides.get(kind, RESPONSES[kind])
        content = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}], "usage": usage})

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handler)

    def count(self, kind: str) -> int:
        return sum(1 for r in self.requests if r["kind"] == kind)
