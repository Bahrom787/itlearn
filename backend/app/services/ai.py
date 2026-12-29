"""The AI behind this app, through ai_core. Keys never leave the server.

The administrator chooses where answers come from (AI_PROVIDER): OpenRouter, as before, or a program
on their own computer such as LM Studio or Magnitude. A request never moves from one to the other by
itself. Every call is recorded in `ai_usage` (feature, model, tokens, latency, error).
"""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import aclosing
from datetime import UTC, datetime

import httpx
from sqlalchemy import func, select

from ..ai_core import PROVIDERS, AiError, ChatRequest, Connection, Gateway, Message, ModelInfo, Params, message
from ..ai_core.httpx_transport import HttpxTransport
from ..ai_core.protocol import parse_json_answer
from ..config import get_settings
from ..db import SessionLocal
from ..models import AIUsage

log = logging.getLogger(__name__)
OPENROUTER = "openrouter"
THINKING_ROOM = 4000  # tokens a local model may spend on reasoning before it answers


class AIError(Exception):
    """An error whose message is safe to show to the user."""


class AINotConfigured(AIError):
    pass


_gateway = Gateway(HttpxTransport())
_seen: dict[str, tuple[float, list[ModelInfo]]] = {}  # models of each server, and when it was asked
_picked = ""  # the local model that answered last, for the status


def set_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    """For tests: another transport, and nothing remembered."""
    global _gateway, _picked
    _gateway, _picked = Gateway(HttpxTransport(transport=transport)), ""
    _seen.clear()


# ---------- which model ----------
def _connection(provider: str | None = None) -> Connection:
    s = get_settings()
    provider = provider or s.ai_provider
    url = s.openrouter_base_url if provider == OPENROUTER else s.ai_base_url
    if not url and PROVIDERS.get(provider, {}).get("place") == "local":
        url = PROVIDERS[provider]["base"].replace("127.0.0.1", s.ai_local_host)
    seconds = max(s.ai_request_timeout, 300) if provider != OPENROUTER else s.ai_request_timeout  # a local model may have to load
    return Connection(provider, url, first_token_seconds=seconds, idle_seconds=s.ai_request_timeout)


def _key(provider: str) -> str | None:
    s = get_settings()
    return (s.openrouter_api_key if provider == OPENROUTER else s.ai_api_key) or None


def _problem(provider: str) -> str | None:
    """Why this provider cannot be used, as far as the settings tell."""
    try:
        conn = _connection(provider)
    except AiError as exc:
        return f"Неверная настройка AI_PROVIDER или AI_BASE_URL на сервере: {exc.detail}"
    if conn.spec["key"] == "required" and not _key(provider):
        name = "OPENROUTER_API_KEY" if provider == OPENROUTER else "AI_API_KEY"
        return f"{name} не задан на сервере: ИИ-функции недоступны"
    if provider != OPENROUTER and conn.network == "internet" and not get_settings().ai_model:
        return "AI_MODEL не задан на сервере: ИИ-функции недоступны"
    return None


def text_model() -> str:
    s = get_settings()
    return s.openrouter_model if s.ai_provider == OPENROUTER else s.ai_model or _picked or "загруженная модель"


def is_configured() -> bool:
    return _problem(get_settings().ai_provider) is None


def status() -> dict:
    s = get_settings()
    error = _problem(s.ai_provider)
    conn = None if error and "AI_PROVIDER" in error else _connection()
    return {
        "configured": error is None,
        "provider": conn.name if conn else s.ai_provider,
        "local": bool(conn and conn.network != "internet"),
        "model": text_model(),
        "error": error,
    }


async def _models(conn: Connection) -> list[ModelInfo]:
    seen = _seen.get(conn.base_url)
    if seen and time.monotonic() - seen[0] < 60:
        return seen[1]
    models = await _gateway.models(conn, _key(conn.kind))
    _seen[conn.base_url] = (time.monotonic(), models)
    return models


async def _local_model(conn: Connection) -> ModelInfo:
    """The model named in AI_MODEL, else the one that is loaded, else the first that can chat."""
    global _picked
    models = [m for m in await _models(conn) if m.text is not False and m.embeddings is not True]
    if name := get_settings().ai_model:
        return next((m for m in models if m.id == name), None) or ModelInfo(name)
    if not models:
        raise AiError("no-model-loaded")
    chosen = next((m for m in models if m.loaded), models[0])
    _picked = chosen.id
    return chosen


# ---------- errors, usage ----------
def _explain(error: AiError, conn: Connection, model: str) -> str:
    if conn.kind == OPENROUTER:
        hints = {
            "unauthorized": "OpenRouter отклонил ключ (401). Проверьте OPENROUTER_API_KEY.",
            "no-credits": "На балансе OpenRouter недостаточно кредитов (402).",
            "rate-limited": "OpenRouter ограничил частоту запросов (429). Попробуйте позже.",
        }
        if error.code in hints:
            return hints[error.code]
    text = message(error, "ru", name=conn.name, model=model)
    return f"{text} {error.detail}" if error.code in ("bad-request", "server") and error.detail else text


async def _record(*, user_id: uuid.UUID | None, feature: str, model: str, started: float, usage: dict | None = None, error: str | None = None) -> None:
    """Write a usage row in its own session so a failed request is still logged."""
    try:
        async with SessionLocal() as db:
            db.add(
                AIUsage(
                    user_id=user_id,
                    feature=feature,
                    model=model[:120],
                    status="error" if error else "ok",
                    prompt_tokens=(usage or {}).get("input"),
                    completion_tokens=(usage or {}).get("output"),
                    latency_ms=int((time.monotonic() - started) * 1000),
                    error=error[:1000] if error else None,
                )
            )
            await db.commit()
    except Exception:  # logging must never break the feature
        log.exception("could not record AI usage")


async def _check_daily_limit(user_id: uuid.UUID | None) -> None:
    """Paid services only: the owner's money. Counted from the usage log, so it survives a restart."""
    limit = get_settings().ai_daily_tokens_per_user
    if not limit or user_id is None:
        return
    today = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    spent = func.coalesce(func.sum(func.coalesce(AIUsage.prompt_tokens, 0) + func.coalesce(AIUsage.completion_tokens, 0)), 0)
    async with SessionLocal() as db:
        used = await db.scalar(select(spent).where(AIUsage.user_id == user_id, AIUsage.created_at >= today))
    if used >= limit:
        raise AIError("Дневной лимит ИИ исчерпан. Он обновится завтра.")


# ---------- calls ----------
async def _events(
    messages: list[Message], *, feature: str, user_id: uuid.UUID | None, provider: str, model: str | None, params: Params, json_mode: bool, stream: bool
) -> AsyncIterator[str]:
    """Pieces of the answer. Records the call whatever came of it."""
    if problem := _problem(provider):
        raise AINotConfigured(problem)
    s = get_settings()
    conn = _connection(provider)
    if conn.paid:
        await _check_daily_limit(user_id)
    started, info = time.monotonic(), None
    usage: dict | None = None
    error: str | None = "остановлено"
    try:
        if provider != OPENROUTER and not model:
            info = await _local_model(conn) if conn.network != "internet" else ModelInfo(s.ai_model)
            model = info.id
            if conn.network != "internet" and params.max_tokens:
                params.max_tokens += THINKING_ROOM
        model = model or s.openrouter_model
        request = ChatRequest(
            conn, messages, key=_key(provider), model=model, params=params, json_mode=json_mode, info=info, stream=stream,
            consent=True,  # the administrator chose this service for the whole app
            known_only=True,  # learners paste real keys; made-up passwords of exercises stay readable
            headers={"http-referer": s.openrouter_site_url, "x-title": s.app_name} if provider == OPENROUTER else {},
        )
        async with aclosing(_gateway.stream(request)) as events:
            async for event in events:
                if event.kind == "text":
                    yield event.text
                elif event.kind == "done" and event.stats.tokens_counted:
                    usage = {"input": event.stats.input_tokens, "output": event.stats.output_tokens}
        error = None
    except AiError as exc:
        error = _explain(exc, conn, model or "")
        raise AIError(error) from exc
    finally:
        await _record(user_id=user_id, feature=feature, model=model or conn.name, started=started, usage=usage, error=error)


async def complete(
    messages: list[Message] | list[dict],
    *,
    feature: str,
    user_id: uuid.UUID | None,
    provider: str | None = None,
    model: str | None = None,
    temperature: float = 0.2,
    max_tokens: int = 3000,
    json_mode: bool = False,
) -> str:
    """One whole answer."""
    provider = provider or get_settings().ai_provider
    # A slow local answer is read as it is written, so that waiting limits apply to pauses, not to its length.
    pieces = _events(
        [m if isinstance(m, Message) else Message(**m) for m in messages], feature=feature, user_id=user_id, provider=provider, model=model,
        params=Params(temperature=temperature, max_tokens=max_tokens), json_mode=json_mode, stream=provider != OPENROUTER,
    )
    async with aclosing(pieces) as answer:
        return "".join([piece async for piece in answer])


def parse_json(text: str) -> dict:
    """Parse a JSON object from model output, tolerating ```json fences or leading prose."""
    try:
        return parse_json_answer(text)
    except AiError as exc:
        raise AIError("Модель вернула ответ не в формате JSON") from exc


async def complete_json(messages: list[Message] | list[dict], *, feature: str, user_id: uuid.UUID | None, **kw) -> dict:
    """Chat completion that must return a JSON object; retries once if the JSON is broken."""
    text = await complete(messages, feature=feature, user_id=user_id, json_mode=True, **kw)
    try:
        return parse_json(text)
    except AIError:
        retry = [
            *messages,
            Message("assistant", text[:4000]),
            Message("user", "Your previous answer was not valid JSON. Reply again with ONLY the JSON object, no prose."),
        ]
        return parse_json(await complete(retry, feature=feature, user_id=user_id, json_mode=True, **kw))


async def stream(messages: list[dict], *, feature: str, user_id: uuid.UUID | None, temperature: float = 0.5) -> AsyncIterator[str]:
    """Streaming chat completion. Yields text deltas."""
    pieces = _events(
        [Message(**m) for m in messages], feature=feature, user_id=user_id, provider=get_settings().ai_provider, model=None,
        params=Params(temperature=temperature), json_mode=False, stream=True,
    )
    async with aclosing(pieces) as answer:
        async for piece in answer:
            yield piece
