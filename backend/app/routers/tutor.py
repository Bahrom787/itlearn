"""AI teacher: explanations, free code review, generated exercises and the chat (SSE)."""

import json
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import SessionLocal, get_db
from ..models import Course, Lesson, Task, TutorConversation, TutorMessage, User, utcnow
from ..security import get_current_user, limit_ai
from ..serializers import iso
from ..services import ai, tutor
from ..services.learning import adaptive_level
from ..services.tasks import get_task, task_summary

router = APIRouter(prefix="/api/ai", tags=["ai"])
DEFAULT_TITLE = "Новый диалог"
HISTORY = 24


def _require_ai(user: User) -> None:
    if not ai.is_configured():
        raise HTTPException(503, ai.status()["error"])
    limit_ai(user)


@router.get("/status")
async def status(_: User = Depends(get_current_user)):
    return ai.status()


class ExplainIn(BaseModel):
    topic: str = Field(default="", max_length=200)
    question: str | None = Field(default=None, max_length=2000)
    course_slug: str | None = None
    lesson_slug: str | None = None
    depth: Literal["simple", "normal", "deep"] = "simple"


@router.post("/explain")
async def explain(body: ExplainIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    lesson = None
    if body.course_slug and body.lesson_slug:
        lesson = (
            await db.execute(select(Lesson).join(Course, Course.id == Lesson.course_id).where(Course.slug == body.course_slug, Lesson.slug == body.lesson_slug))
        ).scalar_one_or_none()
    topic = body.topic.strip() or (lesson.title if lesson else "")
    if not topic and not body.question:
        raise HTTPException(422, "Укажите тему или вопрос")
    _require_ai(user)
    try:
        text = await tutor.explain(db, user, topic or "вопрос ученика", body.question, lesson, body.depth)
    except ai.AIError as exc:
        raise HTTPException(502, str(exc)) from exc
    return {"text": text}


class FreeReviewIn(BaseModel):
    code: str = Field(min_length=1, max_length=100_000)
    language: Literal["python", "javascript", "typescript", "react", "html", "css", "sql", "git"]


@router.post("/review")
async def free_review(body: FreeReviewIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    _require_ai(user)
    try:
        return await tutor.review(db, user, None, body.language, body.code, solved=True)
    except ai.AIError as exc:
        raise HTTPException(502, str(exc)) from exc


class ExerciseIn(BaseModel):
    topic: str = Field(default="", max_length=200)
    language: Literal["python", "javascript", "typescript", "sql"] = "python"
    difficulty: Literal["easy", "medium", "hard", "auto"] = "auto"
    based_on: str | None = Field(default=None, max_length=120)


@router.post("/exercises", status_code=201)
async def generate_exercise(body: ExerciseIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    base: Task | None = await get_task(db, body.based_on, user) if body.based_on else None
    topic = body.topic.strip() or (base.title if base else "")
    if not topic:
        raise HTTPException(422, "Укажите тему упражнения")
    difficulty = body.difficulty if body.difficulty != "auto" else (await adaptive_level(db, user))["difficulty"]
    language = body.language
    if base and language not in [base.language, *(base.variants or {}).keys()] and base.language in tutor.GEN_LANGUAGES:
        language = base.language
    _require_ai(user)
    try:
        task = await tutor.generate_exercise(db, user, topic, language, difficulty, base)
    except ai.AIError as exc:
        raise HTTPException(502, str(exc)) from exc
    return task_summary(task)


# ---------------------------------------------------------------- chat


class ConversationIn(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    mode: Literal["tutor", "interview"] = "tutor"
    task_slug: str | None = Field(default=None, max_length=120)
    lesson_id: str | None = None
    topic: str | None = Field(default=None, max_length=200)
    code: str | None = Field(default=None, max_length=20_000)


class MessageIn(BaseModel):
    content: str = Field(min_length=1, max_length=8000)
    code: str | None = Field(default=None, max_length=20_000)


def conv_out(c: TutorConversation) -> dict:
    ctx = c.context or {}
    return {"id": str(c.id), "title": c.title, "mode": c.mode, "task_slug": ctx.get("task_slug"), "topic": ctx.get("topic"),
            "updated_at": iso(c.updated_at)}


async def _own(db: AsyncSession, conv_id: uuid.UUID, user: User) -> TutorConversation:
    conv = await db.get(TutorConversation, conv_id)
    if conv is None or conv.user_id != user.id:
        raise HTTPException(404, "Диалог не найден")
    return conv


@router.get("/conversations")
async def list_conversations(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    q = select(TutorConversation).where(TutorConversation.user_id == user.id).order_by(TutorConversation.updated_at.desc()).limit(100)
    return [conv_out(c) for c in (await db.execute(q)).scalars()]


@router.post("/conversations", status_code=201)
async def create_conversation(body: ConversationIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    ctx: dict = {}
    title = (body.title or "").strip()[:200]
    if body.task_slug:
        task = await get_task(db, body.task_slug, user)
        ctx["task_slug"] = task.slug
        title = title or f"Задача: {task.title}"
    if body.lesson_id:
        ctx["lesson_id"] = body.lesson_id
    if body.topic:
        ctx["topic"] = body.topic.strip()
        title = title or (f"Собеседование: {body.topic}" if body.mode == "interview" else body.topic)
    if body.code:
        ctx["code"] = body.code
    if body.mode == "interview":
        title = title or "Пробное собеседование"
    conv = TutorConversation(user_id=user.id, title=title or DEFAULT_TITLE, mode=body.mode, context=ctx)
    db.add(conv)
    await db.commit()
    await db.refresh(conv)
    return conv_out(conv)


@router.get("/conversations/{conv_id}")
async def get_conversation(conv_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    conv = await _own(db, conv_id, user)
    msgs = (await db.execute(select(TutorMessage).where(TutorMessage.conversation_id == conv.id).order_by(TutorMessage.created_at))).scalars()
    return {**conv_out(conv), "messages": [{"id": str(m.id), "role": m.role, "content": m.content, "created_at": iso(m.created_at)} for m in msgs]}


@router.delete("/conversations/{conv_id}", status_code=204)
async def delete_conversation(conv_id: uuid.UUID, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    await db.delete(await _own(db, conv_id, user))
    await db.commit()
    return Response(status_code=204)


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/conversations/{conv_id}/messages")
async def send_message(conv_id: uuid.UUID, body: MessageIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    conv = await _own(db, conv_id, user)
    _require_ai(user)
    content = body.content.strip()
    if not content:
        raise HTTPException(422, "Пустое сообщение")
    stored = content + (f"\n\n```\n{body.code.strip()}\n```" if body.code and body.code.strip() else "")
    db.add(TutorMessage(conversation_id=conv.id, role="user", content=stored, created_at=utcnow()))
    if conv.title == DEFAULT_TITLE:
        conv.title = (content[:48] + ("…" if len(content) > 48 else "")).replace("\n", " ")
    conv.updated_at = utcnow()
    await db.commit()
    history = list(
        (
            await db.execute(
                select(TutorMessage).where(TutorMessage.conversation_id == conv.id).order_by(TutorMessage.created_at.desc()).limit(HISTORY)
            )
        ).scalars()
    )[::-1]
    ctx_text, solved = await tutor.chat_context(db, user, conv.context or {})
    system = tutor.chat_system(await tutor.profile(db, user), conv.mode, ctx_text)
    messages = [{"role": "system", "content": system}] + [{"role": m.role, "content": m.content} for m in history]
    conv_id_, title, user_id = conv.id, conv.title, user.id

    async def events():
        parts: list[str] = []
        try:
            async for delta in ai.stream(messages, feature="interview" if conv.mode == "interview" else "tutor", user_id=user_id):
                parts.append(delta)
                yield _sse("delta", {"text": delta})
        except ai.AIError as exc:
            yield _sse("error", {"detail": str(exc)})
            return
        text = "".join(parts).strip()
        if not text:
            yield _sse("error", {"detail": "Модель вернула пустой ответ. Попробуйте ещё раз."})
            return
        final = tutor.strip_solutions(text, solved)
        async with SessionLocal() as s:
            msg = TutorMessage(conversation_id=conv_id_, role="assistant", content=final, created_at=utcnow())
            s.add(msg)
            c = await s.get(TutorConversation, conv_id_)
            if c:
                c.updated_at = utcnow()
            await s.commit()
            yield _sse("done", {"message_id": str(msg.id), "title": title, "replaced": final != text, "content": final})

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
