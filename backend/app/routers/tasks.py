from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import get_settings
from ..db import get_db
from ..models import Submission, Task, TaskProgress, User
from ..security import get_current_user, limit_ai, rate_limiter
from ..services import ai, tutor
from ..services import tasks as svc
from ..services.tasks import check_language, get_progress, get_task, parse_uuid, submission_out, task_summary

router = APIRouter(prefix="/api", tags=["tasks"])
MAX_AI_HINTS = 3


class CodeIn(BaseModel):
    code: str = Field(max_length=100_000)
    language: str | None = None


class DraftIn(BaseModel):
    code: str = Field(max_length=100_000)
    language: str | None = None


def _limit_runs(user: User) -> None:
    rate_limiter.check(f"run:{user.id}", get_settings().max_runs_per_minute, message="Слишком много запусков подряд, подождите минуту")


@router.get("/problems")
async def list_problems(
    difficulty: Literal["easy", "medium", "hard"] | None = None,
    category: str | None = None,
    language: str | None = None,
    status: Literal["new", "attempted", "solved"] | None = None,
    interview: bool | None = None,
    q: str | None = Query(default=None, max_length=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    query = select(Task).where(Task.kind == "problem", Task.published.is_(True), Task.owner_id.is_(None))
    if difficulty:
        query = query.where(Task.difficulty == difficulty)
    if category == "other":
        query = query.where(or_(Task.category.is_(None), Task.category == ""))
    elif category:
        query = query.where(Task.category == category)
    if interview is not None:
        query = query.where(Task.interview.is_(interview))
    if q:
        like = f"%{q.lower()}%"
        query = query.where(or_(func.lower(Task.title).like(like), func.lower(Task.slug).like(like)))
    items = list((await db.execute(query.order_by(Task.difficulty.desc(), Task.title))).scalars())
    order = {"easy": 0, "medium": 1, "hard": 2}
    items.sort(key=lambda t: (order.get(t.difficulty, 1), t.title))
    if language:
        items = [t for t in items if language in svc.languages(t)]
    progress = {
        p.task_id: p
        for p in (await db.execute(select(TaskProgress).where(TaskProgress.user_id == user.id, TaskProgress.task_id.in_([t.id for t in items])))).scalars()
    }
    out = [task_summary(t, progress.get(t.id)) for t in items]
    if status:
        out = [x for x in out if x["status"] == status]
    all_problems = list((await db.execute(select(Task.category, Task.difficulty).where(Task.kind == "problem", Task.published.is_(True), Task.owner_id.is_(None)))).all())
    categories: dict[str, int] = {}
    for c, _ in all_problems:
        categories[c or "other"] = categories.get(c or "other", 0) + 1
    return {"items": out, "categories": [{"slug": k, "count": v} for k, v in sorted(categories.items())], "total": len(all_problems)}


@router.get("/practice/generated")
async def my_generated(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    items = list((await db.execute(select(Task).where(Task.owner_id == user.id).order_by(Task.created_at.desc()).limit(50))).scalars())
    progress = {p.task_id: p for p in (await db.execute(select(TaskProgress).where(TaskProgress.user_id == user.id))).scalars()}
    return [task_summary(t, progress.get(t.id)) for t in items]


@router.get("/tasks/{slug}")
async def task_detail(slug: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await svc.task_detail(db, user, await get_task(db, slug, user))


@router.post("/tasks/{slug}/run")
async def run(slug: str, body: CodeIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    task = await get_task(db, slug, user)
    _limit_runs(user)
    return await svc.run_code(db, user, task, body.code, body.language or task.language, submit=False)


@router.post("/tasks/{slug}/submit")
async def submit(slug: str, body: CodeIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    task = await get_task(db, slug, user)
    _limit_runs(user)
    return await svc.run_code(db, user, task, body.code, body.language or task.language, submit=True)


@router.put("/tasks/{slug}/draft")
async def save_draft(slug: str, body: DraftIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    task = await get_task(db, slug, user)
    p = await get_progress(db, user, task, create=True)
    p.draft, p.draft_language = body.code, check_language(task, body.language)
    await db.commit()
    return {"ok": True}


@router.post("/tasks/{slug}/hint")
async def next_hint(slug: str, body: CodeIn | None = None, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Authored hints first; when they run out, the AI teacher gives up to 3 progressive hints for the learner's code."""
    task = await get_task(db, slug, user)
    res = await svc.open_hint(db, user, task)
    if not res.get("exhausted"):
        return {**res, "source": "author"}
    p = await get_progress(db, user, task, create=True)
    given = list(p.ai_hints or [])
    if len(given) >= MAX_AI_HINTS:
        return {"exhausted": True, "source": "ai", "remaining": 0, "reward": svc.task_reward(task, p),
                "message": "Подсказки закончились. Спросите ИИ-преподавателя в чате или посмотрите разбор ошибок."}
    if not ai.is_configured():
        return {"exhausted": True, "source": "none", "remaining": 0, "reward": svc.task_reward(task, p),
                "message": "Подсказки автора закончились, а ИИ-подсказки сейчас недоступны. Попробуйте «Разобрать ошибку» позже или откройте решение после трёх попыток."}
    limit_ai(user)
    language = check_language(task, (body.language if body else None) or task.language)
    code = (body.code if body else None) or p.draft or svc.starter(task, language)
    authored = list(task.hints or [])
    try:
        text = await tutor.hint(db, user, task, language, code, len(given) + 1, authored + given)
    except ai.AIError as exc:
        raise HTTPException(502, str(exc)) from exc
    p.ai_hints = given + [text]
    if p.solved_at is None:
        p.hints_used += 1
    await db.commit()
    return {"hint": text, "index": p.hints_used, "source": "ai", "stage": len(given) + 1, "remaining": MAX_AI_HINTS - len(given) - 1,
            "reward": svc.task_reward(task, p)}


@router.get("/tasks/{slug}/submissions")
async def submissions(slug: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    task = await get_task(db, slug, user)
    rows = (
        await db.execute(
            select(Submission).where(Submission.user_id == user.id, Submission.task_id == task.id).order_by(Submission.created_at.desc()).limit(50)
        )
    ).scalars()
    return [submission_out(s) for s in rows]


@router.get("/submissions/{submission_id}")
async def submission(submission_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    s = await db.get(Submission, parse_uuid(submission_id))
    if s is None or s.user_id != user.id:
        raise HTTPException(404, "Попытка не найдена")
    return submission_out(s, with_code=True)


@router.get("/tasks/{slug}/solution")
async def get_solution(slug: str, language: str | None = None, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    task = await get_task(db, slug, user)
    p = await get_progress(db, user, task)
    if not (p and (p.solved_at or p.revealed)):
        raise HTTPException(403, "Эталонное решение откроется после того, как вы решите задачу (или сдадитесь после 3 попыток)")
    lang = check_language(task, language)
    return {"language": lang, "code": svc.solution(task, lang)}


@router.post("/tasks/{slug}/reveal")
async def reveal(slug: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Give up: show the reference solution. The task then gives no XP."""
    task = await get_task(db, slug, user)
    p = await get_progress(db, user, task, create=True)
    if p.solved_at is None and p.attempts < 3:
        raise HTTPException(403, "Сначала сделайте хотя бы 3 попытки и посмотрите подсказки: так вы узнаете больше")
    if p.solved_at is None:
        p.revealed = True
    await db.commit()
    return {"language": task.language, "code": task.solution, "variants": {k: v.get("solution", "") for k, v in (task.variants or {}).items()}}


class AnalyzeIn(BaseModel):
    code: str | None = Field(default=None, max_length=100_000)
    language: str | None = None
    submission_id: str | None = None


@router.post("/tasks/{slug}/analyze")
async def analyze(slug: str, body: AnalyzeIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """AI error analysis of the learner's last attempt (or the given code)."""
    task = await get_task(db, slug, user)
    if not ai.is_configured():
        raise HTTPException(503, ai.status()["error"])
    limit_ai(user)
    sub = None
    if body.submission_id:
        sub = await db.get(Submission, parse_uuid(body.submission_id))
        if sub is None or sub.user_id != user.id or sub.task_id != task.id:
            raise HTTPException(404, "Попытка не найдена")
    elif body.code is None:
        sub = await svc.last_submission(db, user, task)
        if sub is None:
            raise HTTPException(422, "Сначала запустите код: разбирать пока нечего")
    code = sub.code if sub else body.code
    language = check_language(task, sub.language if sub else (body.language or task.language))
    result = sub.result if sub else None
    p = await get_progress(db, user, task)
    try:
        return await tutor.analyze(db, user, task, language, code or "", result, bool(p and p.solved_at))
    except ai.AIError as exc:
        raise HTTPException(502, str(exc)) from exc


class ReviewIn(BaseModel):
    code: str = Field(min_length=1, max_length=100_000)
    language: str | None = None


@router.post("/tasks/{slug}/review")
async def review(slug: str, body: ReviewIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    task = await get_task(db, slug, user)
    if not ai.is_configured():
        raise HTTPException(503, ai.status()["error"])
    limit_ai(user)
    language = check_language(task, body.language)
    p = await get_progress(db, user, task)
    try:
        out = await tutor.review(db, user, task, language, body.code, bool(p and p.solved_at))
    except ai.AIError as exc:
        raise HTTPException(502, str(exc)) from exc
    last = await svc.last_submission(db, user, task)
    if last and last.code == body.code:
        last.review = out
        await db.commit()
    return out
