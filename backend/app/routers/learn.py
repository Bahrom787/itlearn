from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..models import Course, LearningPath, Lesson, LessonProgress, Task, TaskProgress, User, utcnow
from ..security import get_current_user
from ..services.gamification import check_achievements
from ..services.learning import (
    courses_with_progress,
    lesson_progress,
    lesson_status,
    path_graph,
    quiz_passed,
    refresh_lesson_completion,
)
from ..services.tasks import task_summary

router = APIRouter(prefix="/api", tags=["courses"])


class QuizIn(BaseModel):
    answers: list[int] = Field(max_length=50)


async def _course(db: AsyncSession, slug: str, user: User) -> Course:
    c = (await db.execute(select(Course).where(Course.slug == slug))).scalar_one_or_none()
    if c is None or (not c.published and user.role != "admin"):
        raise HTTPException(404, "Курс не найден")
    return c


async def _lesson(db: AsyncSession, course: Course, slug: str, user: User) -> Lesson:
    lesson = (await db.execute(select(Lesson).where(Lesson.course_id == course.id, Lesson.slug == slug))).scalar_one_or_none()
    if lesson is None or (not lesson.published and user.role != "admin"):
        raise HTTPException(404, "Урок не найден")
    return lesson


@router.get("/courses")
async def list_courses(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await courses_with_progress(db, user)


@router.get("/paths")
async def list_paths(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    paths = (await db.execute(select(LearningPath).order_by(LearningPath.order))).scalars()
    return [await path_graph(db, user, p) for p in paths]


@router.get("/courses/{slug}")
async def course_detail(slug: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    course = await _course(db, slug, user)
    lessons = list(
        (
            await db.execute(
                select(Lesson)
                .where(Lesson.course_id == course.id, *([] if user.role == "admin" else [Lesson.published.is_(True)]))
                .order_by(Lesson.module_index, Lesson.order)
            )
        ).scalars()
    )
    lp = {
        p.lesson_id: p
        for p in (
            await db.execute(select(LessonProgress).where(LessonProgress.user_id == user.id, LessonProgress.lesson_id.in_([x.id for x in lessons])))
        ).scalars()
    }
    task_ids = [x.task_id for x in lessons if x.task_id]
    solved = set(
        (
            await db.execute(
                select(TaskProgress.task_id).where(
                    TaskProgress.user_id == user.id, TaskProgress.task_id.in_(task_ids), TaskProgress.solved_at.is_not(None)
                )
            )
        ).scalars()
    )
    meta = course.modules or []
    modules = [{"title": m.get("title", f"Модуль {i + 1}"), "description": m.get("description", ""), "lessons": []} for i, m in enumerate(meta)]
    for lesson in lessons:
        while lesson.module_index >= len(modules):
            modules.append({"title": f"Модуль {len(modules) + 1}", "description": "", "lessons": []})
        modules[lesson.module_index]["lessons"].append(
            {
                "slug": lesson.slug,
                "title": lesson.title,
                "minutes": lesson.minutes,
                "xp": lesson.xp,
                "has_quiz": bool(lesson.quiz),
                "has_task": bool(lesson.task_id),
                "published": lesson.published,
                "status": lesson_status(lp.get(lesson.id), lesson, lesson.task_id in solved),
            }
        )
    summary = next((c for c in await courses_with_progress(db, user) if c["slug"] == slug), None)
    return {
        **(summary or {}),
        "slug": course.slug,
        "title": course.title,
        "description": course.description,
        "outcomes": course.outcomes or [],
        "modules": [m for m in modules if m["lessons"]],
    }


@router.get("/courses/{slug}/lessons/{lesson_slug}")
async def lesson_detail(slug: str, lesson_slug: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    course = await _course(db, slug, user)
    lesson = await _lesson(db, course, lesson_slug, user)
    ordered = list(
        (
            await db.execute(
                select(Lesson.slug, Lesson.title)
                .where(Lesson.course_id == course.id, Lesson.published.is_(True))
                .order_by(Lesson.module_index, Lesson.order)
            )
        ).all()
    )
    idx = next((i for i, (s, _) in enumerate(ordered) if s == lesson.slug), None)
    prev_l = ordered[idx - 1] if idx else None
    next_l = ordered[idx + 1] if idx is not None and idx + 1 < len(ordered) else None
    lp = await lesson_progress(db, user, lesson)
    task_info = None
    if lesson.task_id:
        task = await db.get(Task, lesson.task_id)
        if task:
            tp = (await db.execute(select(TaskProgress).where(TaskProgress.user_id == user.id, TaskProgress.task_id == task.id))).scalar_one_or_none()
            task_info = task_summary(task, tp)
    return {
        "id": str(lesson.id),
        "course": {"slug": course.slug, "title": course.title, "color": course.color, "language": course.language},
        "slug": lesson.slug,
        "title": lesson.title,
        "module": (course.modules or [{}] * (lesson.module_index + 1))[lesson.module_index].get("title", "") if lesson.module_index < len(course.modules or []) else "",
        "minutes": lesson.minutes,
        "xp": lesson.xp,
        "theory": lesson.theory,
        "quiz": [{"question": q["question"], "options": q["options"]} for q in lesson.quiz or []],
        "task": task_info,
        "progress": {
            "read": bool(lp and lp.read_at),
            "quiz_score": lp.quiz_score if lp else None,
            "quiz_total": lp.quiz_total if lp else None,
            "quiz_passed": quiz_passed(lp.quiz_score, lp.quiz_total) if lp and lp.quiz_total else not lesson.quiz,
            "completed": bool(lp and lp.completed_at),
        },
        "position": {"index": (idx or 0) + 1, "total": len(ordered)},
        "prev": {"slug": prev_l[0], "title": prev_l[1]} if prev_l else None,
        "next": {"slug": next_l[0], "title": next_l[1]} if next_l else None,
    }


async def _finish(db: AsyncSession, user: User, lesson: Lesson, extra: dict | None = None) -> dict:
    ev = await refresh_lesson_completion(db, user, lesson)
    events = [ev] if ev else []
    achievements = []
    if ev:
        achievements = await check_achievements(db, user)
        events += [{"reason": "achievement", "xp": a["xp"], "title": f"Достижение «{a['title']}»"} for a in achievements if a["xp"]]
    lp = await lesson_progress(db, user, lesson)
    completed = bool(lp and lp.completed_at)
    await db.commit()
    return {**(extra or {}), "completed": completed, "rewards": {"xp": sum(e["xp"] for e in events), "events": events, "achievements": achievements}}


@router.post("/courses/{slug}/lessons/{lesson_slug}/read")
async def mark_read(slug: str, lesson_slug: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    course = await _course(db, slug, user)
    lesson = await _lesson(db, course, lesson_slug, user)
    lp = await lesson_progress(db, user, lesson, create=True)
    if lp.read_at is None:
        lp.read_at = utcnow()
    return await _finish(db, user, lesson)


@router.post("/courses/{slug}/lessons/{lesson_slug}/quiz")
async def submit_quiz(slug: str, lesson_slug: str, body: QuizIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    course = await _course(db, slug, user)
    lesson = await _lesson(db, course, lesson_slug, user)
    quiz = lesson.quiz or []
    if not quiz:
        raise HTTPException(404, "В этом уроке нет теста")
    if len(body.answers) != len(quiz):
        raise HTTPException(422, f"Ответьте на все вопросы ({len(quiz)})")
    results = []
    for q, a in zip(quiz, body.answers, strict=True):
        results.append({"correct": a == q["answer"], "answer": q["answer"], "explanation": q.get("explanation", "")})
    score = sum(r["correct"] for r in results)
    lp = await lesson_progress(db, user, lesson, create=True)
    if lp.quiz_score is None or score >= lp.quiz_score:
        lp.quiz_score, lp.quiz_total = score, len(quiz)
    if lp.read_at is None:
        lp.read_at = utcnow()
    return await _finish(db, user, lesson, {"score": score, "total": len(quiz), "passed": quiz_passed(score, len(quiz)), "results": results})
