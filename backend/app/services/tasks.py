"""Practice tasks: what the learner sees, running/submitting code and rewards."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import DailyChallenge, DailyCompletion, Lesson, Project, ProjectProgress, Submission, Task, TaskProgress, User, utcnow
from . import judge
from .gamification import award_xp, check_achievements, today

LANGUAGE_LABELS = {
    "python": "Python",
    "javascript": "JavaScript",
    "typescript": "TypeScript",
    "react": "React",
    "html": "HTML",
    "css": "CSS",
    "sql": "SQL",
    "git": "Git",
}
HINT_PENALTY = 0.15  # each opened hint lowers the XP for the task by 15 %
MIN_REWARD_SHARE = 0.4


def languages(task: Task) -> list[str]:
    return [task.language, *[k for k in (task.variants or {}) if k != task.language]]


def check_language(task: Task, language: str | None) -> str:
    lang = language or task.language
    if lang not in languages(task):
        raise HTTPException(422, f"Задачу можно решать на: {', '.join(LANGUAGE_LABELS[x] for x in languages(task))}")
    return lang


def starter(task: Task, language: str) -> str:
    if language == task.language:
        return task.starter
    return (task.variants or {}).get(language, {}).get("starter", "")


def solution(task: Task, language: str) -> str:
    if language == task.language:
        return task.solution
    return (task.variants or {}).get(language, {}).get("solution", "")


def judge_record(task: Task, language: str) -> dict:
    spec = dict(task.spec or {})
    if language != task.language:
        v = (task.variants or {}).get(language, {})
        if v.get("function"):
            spec["function"] = v["function"]
        if v.get("class"):
            spec["class"] = v["class"]
    return {"language": language, "spec": spec, "tests": task.tests or []}


def public_test(t: dict, i: int) -> dict:
    """A test as shown in the 'Tests' tab (only for visible tests)."""
    out: dict[str, Any] = {"index": i, "name": t.get("name") or f"Тест {i + 1}"}
    for key in ("args", "args_expr", "expected", "expected_expr", "ops", "stdin", "expected_stdout", "props", "events", "component"):
        if key in t:
            out[key] = t[key]
    if t.get("checks"):
        out["checks"] = [c.get("message") or c.get("cmd") or c.get("selector") or "проверка" for c in t["checks"]]
    if "expected" in t and isinstance(t["expected"], dict) and "rows" in t["expected"]:
        out["expected"] = t["expected"]
    return out


def task_reward(task: Task, progress: TaskProgress | None) -> int:
    if progress and progress.revealed:
        return 0
    hints = progress.hints_used if progress else 0
    share = max(MIN_REWARD_SHARE, 1 - HINT_PENALTY * hints)
    return int(round(task.xp * share))


def task_summary(task: Task, progress: TaskProgress | None = None) -> dict:
    return {
        "slug": task.slug,
        "title": task.title,
        "language": task.language,
        "languages": languages(task),
        "difficulty": task.difficulty,
        "category": task.category,
        "tags": task.tags or [],
        "xp": task.xp,
        "minutes": task.minutes,
        "kind": task.kind,
        "interview": task.interview,
        "status": "solved" if progress and progress.solved_at else ("attempted" if progress and progress.attempts else "new"),
    }


async def get_progress(db: AsyncSession, user: User, task: Task, create: bool = False) -> TaskProgress | None:
    p = (
        await db.execute(select(TaskProgress).where(TaskProgress.user_id == user.id, TaskProgress.task_id == task.id))
    ).scalar_one_or_none()
    if p is None and create:
        p = TaskProgress(user_id=user.id, task_id=task.id, attempts=0, hints_used=0, revealed=False, ai_hints=[])
        db.add(p)
        await db.flush()
    return p


async def get_task(db: AsyncSession, slug: str, user: User | None = None) -> Task:
    task = (await db.execute(select(Task).where(Task.slug == slug))).scalar_one_or_none()
    if task is None or (not task.published and (user is None or user.role != "admin")):
        raise HTTPException(404, "Задача не найдена")
    if task.owner_id and user is not None and task.owner_id != user.id and user.role != "admin":
        raise HTTPException(404, "Задача не найдена")
    if task.kind == "project" and task.project_id and (task.step_order or 0) > 0 and user is not None and user.role != "admin":
        prev = (
            await db.execute(
                select(Task).where(Task.project_id == task.project_id, Task.published.is_(True), Task.step_order < task.step_order).order_by(Task.step_order.desc()).limit(1)
            )
        ).scalar_one_or_none()
        if prev is not None:
            done = (
                await db.execute(select(TaskProgress.solved_at).where(TaskProgress.user_id == user.id, TaskProgress.task_id == prev.id))
            ).scalar_one_or_none()
            if done is None:
                raise HTTPException(403, "Этот шаг проекта откроется после предыдущего")
    return task


async def task_context(db: AsyncSession, task: Task) -> dict:
    """Where the task lives: lesson, project or the problem set."""
    if task.kind == "lesson":
        lesson = (await db.execute(select(Lesson).where(Lesson.task_id == task.id))).scalar_one_or_none()
        if lesson:
            from ..models import Course

            course = await db.get(Course, lesson.course_id)
            return {"type": "lesson", "course_slug": course.slug if course else None, "course_title": course.title if course else None,
                    "lesson_slug": lesson.slug, "lesson_title": lesson.title}
    if task.kind == "project" and task.project_id:
        project = await db.get(Project, task.project_id)
        if project:
            return {"type": "project", "project_slug": project.slug, "project_title": project.title, "step": (task.step_order or 0) + 1,
                    "step_title": task.step_title}
    return {"type": task.kind}


async def task_detail(db: AsyncSession, user: User, task: Task) -> dict:
    p = await get_progress(db, user, task)
    langs = languages(task)
    is_daily = (await db.execute(select(DailyChallenge).where(DailyChallenge.day == today(), DailyChallenge.task_id == task.id))).scalar_one_or_none()
    return {
        **task_summary(task, p),
        "statement": task.statement,
        "starters": {lang: starter(task, lang) for lang in langs},
        "spec": {k: v for k, v in (task.spec or {}).items() if k in ("mode", "function", "class", "component", "html", "setup", "compare")},
        "tests": [public_test(t, i) for i, t in enumerate(task.tests or []) if not t.get("hidden")],
        "hidden_tests": sum(1 for t in task.tests or [] if t.get("hidden")),
        "hints_total": len(task.hints or []),
        "hints": (task.hints or [])[: p.hints_used if p else 0],
        "ai_hints": list(p.ai_hints or []) if p else [],
        "attempts": p.attempts if p else 0,
        "solved": bool(p and p.solved_at),
        "solved_at": p.solved_at.isoformat() if p and p.solved_at else None,
        "revealed": bool(p and p.revealed),
        "reward": task_reward(task, p),
        "draft": {"code": p.draft, "language": p.draft_language} if p and p.draft is not None else None,
        "context": await task_context(db, task),
        "daily": bool(is_daily),
        "daily_bonus": is_daily.bonus_xp if is_daily else 0,
    }


async def run_code(db: AsyncSession, user: User, task: Task, code: str, language: str, *, submit: bool) -> dict:
    """Run visible tests (submit=False) or all tests (submit=True) and record the attempt."""
    language = check_language(task, language)
    try:
        result = await judge.execute(judge.build_job(judge_record(task, language), code, include_hidden=submit), code)
    except judge.JudgeUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    report = judge.public_report(result)
    status = result.get("status", "error")
    sub = Submission(
        user_id=user.id,
        task_id=task.id,
        language=language,
        code=code,
        kind="submit" if submit else "run",
        status=status,
        passed=int(result.get("passed") or 0),
        total=int(result.get("total") or 0),
        duration_ms=result.get("duration_ms"),
        result=report,
        created_at=utcnow(),
    )
    db.add(sub)
    p = await get_progress(db, user, task, create=True)
    p.draft, p.draft_language = code, language
    rewards: dict[str, Any] = {"xp": 0, "events": [], "achievements": []}
    first_solve = False
    if submit:
        p.attempts += 1
        if status == "passed" and p.solved_at is None:
            first_solve = True
            p.solved_at = utcnow()
            p.solved_language = language
            amount = await award_xp(db, user, task_reward(task, p), "task", task.slug, task.title)
            sub.xp_awarded = amount
            if amount:
                rewards["events"].append({"reason": "task", "xp": amount, "title": f"Задача «{task.title}» решена"})
            await _after_solve(db, user, task, rewards)
    await db.flush()
    if first_solve:
        rewards["achievements"] = await check_achievements(db, user)
        rewards["events"] += [{"reason": "achievement", "xp": a["xp"], "title": f"Достижение «{a['title']}»"} for a in rewards["achievements"] if a["xp"]]
    rewards["xp"] = sum(e["xp"] for e in rewards["events"])
    await db.commit()
    return {
        "submission_id": str(sub.id),
        "kind": sub.kind,
        **report,
        "status": status,
        "first_solve": first_solve,
        "rewards": rewards,
        "attempts": p.attempts,
        "solved": p.solved_at is not None,
    }


async def _after_solve(db: AsyncSession, user: User, task: Task, rewards: dict) -> None:
    from .learning import refresh_lesson_completion

    # Daily challenge bonus
    daily = (await db.execute(select(DailyChallenge).where(DailyChallenge.day == today(), DailyChallenge.task_id == task.id))).scalar_one_or_none()
    if daily:
        done = (
            await db.execute(select(DailyCompletion).where(DailyCompletion.user_id == user.id, DailyCompletion.day == daily.day))
        ).scalar_one_or_none()
        if done is None:
            db.add(DailyCompletion(user_id=user.id, day=daily.day, task_id=task.id))
            amount = await award_xp(db, user, daily.bonus_xp, "daily", task.slug, "Задача дня")
            rewards["events"].append({"reason": "daily", "xp": amount, "title": "Бонус за задачу дня"})
    # Lesson completion
    if task.kind == "lesson":
        lesson = (await db.execute(select(Lesson).where(Lesson.task_id == task.id))).scalar_one_or_none()
        if lesson:
            ev = await refresh_lesson_completion(db, user, lesson)
            if ev:
                rewards["events"].append(ev)
    # Project completion
    if task.kind == "project" and task.project_id:
        await db.flush()
        steps = list((await db.execute(select(Task.id).where(Task.project_id == task.project_id, Task.published.is_(True)))).scalars())
        solved = set(
            (
                await db.execute(
                    select(TaskProgress.task_id).where(
                        TaskProgress.user_id == user.id, TaskProgress.task_id.in_(steps), TaskProgress.solved_at.is_not(None)
                    )
                )
            ).scalars()
        )
        if steps and solved >= set(steps):
            project = await db.get(Project, task.project_id)
            pp = (
                await db.execute(select(ProjectProgress).where(ProjectProgress.user_id == user.id, ProjectProgress.project_id == task.project_id))
            ).scalar_one_or_none()
            if pp is None:
                pp = ProjectProgress(user_id=user.id, project_id=task.project_id)
                db.add(pp)
            if pp.completed_at is None and project:
                pp.completed_at = utcnow()
                amount = await award_xp(db, user, project.xp_bonus, "project", project.slug, f"Проект «{project.title}» завершён")
                rewards["events"].append({"reason": "project", "xp": amount, "title": f"Проект «{project.title}» завершён"})


async def open_hint(db: AsyncSession, user: User, task: Task) -> dict:
    """Open the next authored hint. Returns {hint, index, remaining} or {exhausted: True}."""
    p = await get_progress(db, user, task, create=True)
    hints = task.hints or []
    if p.hints_used >= len(hints):
        return {"exhausted": True, "index": p.hints_used, "remaining": 0, "reward": task_reward(task, p)}
    hint = hints[p.hints_used]
    if p.solved_at is None:
        p.hints_used += 1
    else:
        p.hints_used = min(len(hints), p.hints_used + 1)
    await db.commit()
    return {"hint": hint, "index": p.hints_used, "remaining": len(hints) - p.hints_used, "reward": task_reward(task, p)}


async def last_submission(db: AsyncSession, user: User, task: Task) -> Submission | None:
    q = (
        select(Submission)
        .where(Submission.user_id == user.id, Submission.task_id == task.id)
        .order_by(Submission.created_at.desc())
        .limit(1)
    )
    return (await db.execute(q)).scalar_one_or_none()


def submission_out(s: Submission, with_code: bool = False) -> dict:
    out = {
        "id": str(s.id),
        "kind": s.kind,
        "language": s.language,
        "status": s.status,
        "passed": s.passed,
        "total": s.total,
        "duration_ms": s.duration_ms,
        "xp_awarded": s.xp_awarded,
        "created_at": s.created_at.isoformat(),
    }
    if with_code:
        out["code"] = s.code
        out["result"] = s.result
        out["review"] = s.review
    return out


def parse_uuid(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError as exc:
        raise HTTPException(404, "Не найдено") from exc
