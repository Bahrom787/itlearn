"""Admin panel API: content authoring (courses, lessons, tasks), users, daily challenges, AI usage, system health."""

from __future__ import annotations

import uuid
from datetime import date, timedelta
from typing import Any, Literal

import yaml
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..content_schema import SLUG, task_slug
from ..content_schema import Course as CourseModel
from ..content_schema import Lesson as LessonModel
from ..content_schema import Problem as ProblemModel
from ..content_schema import Task as TaskModel
from ..db import get_db
from ..models import (
    AIUsage,
    Course,
    DailyChallenge,
    InterviewTrack,
    Lesson,
    Project,
    Submission,
    Task,
    TaskProgress,
    User,
    XPEvent,
    utcnow,
)
from ..security import limit_ai, require_admin
from ..serializers import iso, user_out
from ..services import ai, judge, tutor
from ..services.content_files import file_slugs
from ..services.gamification import today
from ..services.seed import task_fields
from ..services.tasks import judge_record, parse_uuid

router = APIRouter(prefix="/api/admin", tags=["admin"])


def _errors(exc: ValidationError) -> list[str]:
    return [f"{'.'.join(str(x) for x in e['loc'])}: {e['msg']}" for e in exc.errors()[:20]]


def _validate(model, data: dict):
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        raise HTTPException(422, {"message": "Ошибки в данных", "errors": _errors(exc)}) from exc


# ---------------------------------------------------------------- overview


@router.get("/stats")
async def stats(_: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    week = today() - timedelta(days=6)
    users = (await db.execute(select(func.count()).select_from(User))).scalar_one()
    active = (await db.execute(select(func.count(func.distinct(XPEvent.user_id))).where(XPEvent.day >= week))).scalar_one()
    subs = (await db.execute(select(Submission.status, func.count()).where(Submission.kind == "submit").group_by(Submission.status))).all()
    sub_total = sum(n for _, n in subs)
    hard_tasks = (
        await db.execute(
            select(Task.slug, Task.title, func.count(Submission.id), func.count(Submission.id).filter(Submission.status == "passed"))
            .join(Submission, Submission.task_id == Task.id)
            .where(Submission.kind == "submit", Task.owner_id.is_(None))
            .group_by(Task.id)
            .having(func.count(Submission.id) >= 3)
        )
    ).all()
    worst = sorted(({"slug": s, "title": t, "attempts": n, "pass_rate": round((p or 0) / n, 2)} for s, t, n, p in hard_tasks), key=lambda x: x["pass_rate"])[:8]
    days = [(week + timedelta(days=i)) for i in range(7)]
    per_day = dict((await db.execute(select(XPEvent.day, func.count(func.distinct(XPEvent.user_id))).where(XPEvent.day >= week).group_by(XPEvent.day))).all())
    counts = {
        "courses": (await db.execute(select(func.count()).select_from(Course))).scalar_one(),
        "lessons": (await db.execute(select(func.count()).select_from(Lesson))).scalar_one(),
        "problems": (await db.execute(select(func.count()).select_from(Task).where(Task.kind == "problem"))).scalar_one(),
        "projects": (await db.execute(select(func.count()).select_from(Project))).scalar_one(),
        "interview_tracks": (await db.execute(select(func.count()).select_from(InterviewTrack))).scalar_one(),
        "generated": (await db.execute(select(func.count()).select_from(Task).where(Task.kind == "generated"))).scalar_one(),
    }
    return {
        "users": users,
        "active_7d": active,
        "submissions": sub_total,
        "acceptance": round(sum(n for s, n in subs if s == "passed") / sub_total, 3) if sub_total else None,
        "activity": [{"day": d.isoformat(), "users": int(per_day.get(d, 0))} for d in days],
        "hardest_tasks": worst,
        "content": counts,
        "ai": ai.status(),
    }


@router.get("/system")
async def system(_: User = Depends(require_admin)):
    return {"sandbox": await judge.sandbox_health(), "ai": ai.status()}


# ---------------------------------------------------------------- users


class UserPatch(BaseModel):
    role: Literal["student", "admin"] | None = None
    is_active: bool | None = None


@router.get("/users")
async def users(q: str | None = Query(default=None, max_length=100), _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    query = select(User).order_by(User.created_at.desc()).limit(200)
    if q:
        like = f"%{q.lower()}%"
        query = query.where(or_(func.lower(User.email).like(like), func.lower(User.name).like(like)))
    rows = list((await db.execute(query)).scalars())
    solved = dict(
        (await db.execute(select(TaskProgress.user_id, func.count()).where(TaskProgress.solved_at.is_not(None)).group_by(TaskProgress.user_id))).all()
    )
    return [{**user_out(u), "is_active": u.is_active, "solved": solved.get(u.id, 0), "last_activity_at": iso(u.last_activity_at)} for u in rows]


@router.patch("/users/{user_id}")
async def patch_user(user_id: uuid.UUID, body: UserPatch, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    u = await db.get(User, user_id)
    if u is None:
        raise HTTPException(404, "Пользователь не найден")
    if u.id == admin.id and (body.role == "student" or body.is_active is False):
        raise HTTPException(422, "Нельзя снять права или отключить самого себя")
    if body.role:
        u.role = body.role
    if body.is_active is not None:
        u.is_active = body.is_active
    await db.commit()
    return {**user_out(u), "is_active": u.is_active}


# ---------------------------------------------------------------- courses


class CourseIn(BaseModel):
    slug: str = Field(pattern=SLUG)
    title: str = Field(min_length=2, max_length=120)
    short: str = Field(min_length=5, max_length=300)
    description: str = ""
    language: str
    level: Literal["beginner", "intermediate", "advanced"] = "beginner"
    color: str = Field(default="#6366f1", pattern=r"^#[0-9a-fA-F]{6}$")
    icon: str = ""
    order: int = 100
    prerequisites: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    outcomes: list[str] = Field(default_factory=list)
    modules: list[dict[str, str]] = Field(default_factory=list)
    published: bool = True


def course_admin_out(c: Course, lessons: list[Lesson] | None = None) -> dict:
    out = {k: getattr(c, k) for k in ("slug", "title", "short", "description", "language", "level", "color", "icon", "order", "prerequisites",
                                        "tags", "outcomes", "modules", "published", "source")}
    out["id"] = str(c.id)
    out["updated_at"] = iso(c.updated_at)
    if lessons is not None:
        out["lessons"] = [
            {"id": str(x.id), "slug": x.slug, "title": x.title, "module_index": x.module_index, "order": x.order, "published": x.published,
             "has_task": bool(x.task_id), "quiz": len(x.quiz or []), "source": x.source}
            for x in lessons
        ]
    return out


async def _course(db: AsyncSession, slug: str) -> Course:
    c = (await db.execute(select(Course).where(Course.slug == slug))).scalar_one_or_none()
    if c is None:
        raise HTTPException(404, "Курс не найден")
    return c


@router.get("/courses")
async def courses(_: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    rows = list((await db.execute(select(Course).order_by(Course.order, Course.title))).scalars())
    counts = dict((await db.execute(select(Lesson.course_id, func.count()).group_by(Lesson.course_id))).all())
    return [{**course_admin_out(c), "lesson_count": counts.get(c.id, 0)} for c in rows]


@router.get("/courses/{slug}")
async def course(slug: str, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    c = await _course(db, slug)
    lessons = list((await db.execute(select(Lesson).where(Lesson.course_id == c.id).order_by(Lesson.module_index, Lesson.order))).scalars())
    return course_admin_out(c, lessons)


@router.post("/courses", status_code=201)
async def create_course(body: CourseIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    if (await db.execute(select(Course).where(Course.slug == body.slug))).scalar_one_or_none():
        raise HTTPException(409, "Курс с таким slug уже есть")
    c = Course(**{**body.model_dump(), "icon": body.icon or body.language}, source="admin")
    if not c.modules:
        c.modules = [{"title": "Модуль 1", "description": ""}]
    db.add(c)
    await db.commit()
    return course_admin_out(c, [])


@router.put("/courses/{slug}")
async def update_course(slug: str, body: CourseIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    c = await _course(db, slug)
    if body.slug != slug and (await db.execute(select(Course).where(Course.slug == body.slug))).scalar_one_or_none():
        raise HTTPException(409, "Курс с таким slug уже есть")
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    c.icon = body.icon or body.language
    c.source = "admin"
    await db.commit()
    return course_admin_out(c)


@router.delete("/courses/{slug}", status_code=204)
async def delete_course(slug: str, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    c = await _course(db, slug)
    if c.source == "file" or c.slug in file_slugs()["courses"]:
        raise HTTPException(409, "Курс из файлов контента нельзя удалить (он вернётся при следующем запуске). Снимите его с публикации.")
    lessons = list((await db.execute(select(Lesson).where(Lesson.course_id == c.id))).scalars())
    for x in lessons:
        if x.task_id:
            t = await db.get(Task, x.task_id)
            if t:
                await db.delete(t)
    await db.delete(c)
    await db.commit()


@router.get("/courses/{slug}/export", response_class=PlainTextResponse)
async def export_course(slug: str, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    """The course as a YAML file for backend/app/content/courses/ (format: docs/CONTENT.md)."""
    c = await _course(db, slug)
    lessons = list((await db.execute(select(Lesson).where(Lesson.course_id == c.id).order_by(Lesson.module_index, Lesson.order))).scalars())
    modules = [{"title": m.get("title", ""), "description": m.get("description", ""), "lessons": []} for m in (c.modules or [])]
    for x in lessons:
        while x.module_index >= len(modules):
            modules.append({"title": f"Модуль {len(modules) + 1}", "description": "", "lessons": []})
        item: dict[str, Any] = {"slug": x.slug, "title": x.title, "minutes": x.minutes, "xp": x.xp, "theory": x.theory}
        if x.quiz:
            item["quiz"] = x.quiz
        if x.task_id:
            t = await db.get(Task, x.task_id)
            if t:
                item["task"] = _task_yaml(t)
        modules[x.module_index]["lessons"].append(item)
    data = {k: getattr(c, k) for k in ("slug", "title", "short", "description", "language", "level", "color", "icon", "order", "prerequisites", "tags", "outcomes")}
    data["modules"] = [m for m in modules if m["lessons"]]
    return yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=110)


def _task_yaml(t: Task) -> dict:
    out: dict[str, Any] = {"title": t.title, "language": t.language, "difficulty": t.difficulty, "statement": t.statement,
                           "starter": t.starter, "solution": t.solution, "hints": t.hints or [], "tags": t.tags or [],
                           "xp": t.xp, "minutes": t.minutes, "spec": t.spec or {}, "tests": t.tests or []}
    if t.variants:
        out["variants"] = t.variants
    return out


# ---------------------------------------------------------------- lessons


class LessonIn(BaseModel):
    lesson: dict[str, Any]  # content_schema.Lesson: slug, title, minutes, xp, theory, quiz, task
    module_index: int = Field(default=0, ge=0, le=50)
    order: int | None = Field(default=None, ge=0)
    published: bool = True


def lesson_admin_out(x: Lesson, task: Task | None) -> dict:
    return {
        "id": str(x.id),
        "module_index": x.module_index,
        "order": x.order,
        "published": x.published,
        "source": x.source,
        "lesson": {"slug": x.slug, "title": x.title, "minutes": x.minutes, "xp": x.xp, "theory": x.theory, "quiz": x.quiz or [],
                   **({"task": _task_yaml(task)} if task else {})},
    }


async def _save_lesson(db: AsyncSession, course: Course, body: LessonIn, existing: Lesson | None) -> Lesson:
    model = _validate(LessonModel, body.lesson)
    clash = (await db.execute(select(Lesson).where(Lesson.course_id == course.id, Lesson.slug == model.slug))).scalar_one_or_none()
    if clash and (existing is None or clash.id != existing.id):
        raise HTTPException(409, "В курсе уже есть урок с таким slug")
    lesson = existing or Lesson(course_id=course.id)
    if existing is None:
        if body.order is None:
            n = (await db.execute(select(func.count()).select_from(Lesson).where(Lesson.course_id == course.id, Lesson.module_index == body.module_index))).scalar_one()
            body.order = n
        db.add(lesson)
    lesson.slug, lesson.title, lesson.minutes, lesson.xp, lesson.theory = model.slug, model.title, model.minutes, model.xp, model.theory
    lesson.quiz = [q.model_dump() for q in model.quiz]
    lesson.module_index = body.module_index
    if body.order is not None:
        lesson.order = body.order
    lesson.published = body.published
    lesson.source = "admin"
    while body.module_index >= len(course.modules or []):
        course.modules = [*(course.modules or []), {"title": f"Модуль {len(course.modules or []) + 1}", "description": ""}]
    if model.task:
        slug = model.task.slug or task_slug(course.slug, model.slug)
        task = await db.get(Task, lesson.task_id) if lesson.task_id else None
        other = (await db.execute(select(Task).where(Task.slug == slug))).scalar_one_or_none()
        if other and (task is None or other.id != task.id):
            raise HTTPException(409, f"Slug задачи «{slug}» уже занят")
        if task is None:
            task = Task(slug=slug, kind="lesson")
            db.add(task)
        task.slug = slug
        for k, v in task_fields(model.task).items():
            setattr(task, k, v)
        task.source = "admin"
        await db.flush()
        lesson.task_id = task.id
    elif lesson.task_id:
        old = await db.get(Task, lesson.task_id)
        lesson.task_id = None
        if old:
            await db.delete(old)
    await db.commit()
    return lesson


@router.get("/lessons/{lesson_id}")
async def get_lesson(lesson_id: uuid.UUID, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    x = await db.get(Lesson, lesson_id)
    if x is None:
        raise HTTPException(404, "Урок не найден")
    return lesson_admin_out(x, await db.get(Task, x.task_id) if x.task_id else None)


@router.post("/courses/{slug}/lessons", status_code=201)
async def create_lesson(slug: str, body: LessonIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    c = await _course(db, slug)
    x = await _save_lesson(db, c, body, None)
    return lesson_admin_out(x, await db.get(Task, x.task_id) if x.task_id else None)


@router.put("/lessons/{lesson_id}")
async def update_lesson(lesson_id: uuid.UUID, body: LessonIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    x = await db.get(Lesson, lesson_id)
    if x is None:
        raise HTTPException(404, "Урок не найден")
    c = await db.get(Course, x.course_id)
    x = await _save_lesson(db, c, body, x)
    return lesson_admin_out(x, await db.get(Task, x.task_id) if x.task_id else None)


@router.delete("/lessons/{lesson_id}", status_code=204)
async def delete_lesson(lesson_id: uuid.UUID, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    x = await db.get(Lesson, lesson_id)
    if x is None:
        raise HTTPException(404, "Урок не найден")
    course = await db.get(Course, x.course_id)
    if x.source == "file" or (course is not None and f"{course.slug}/{x.slug}" in file_slugs()["lessons"]):
        raise HTTPException(409, "Урок из файлов контента нельзя удалить (он вернётся при следующем запуске). Снимите его с публикации.")
    task = await db.get(Task, x.task_id) if x.task_id else None
    await db.delete(x)
    if task:
        await db.delete(task)
    await db.commit()


class ReorderIn(BaseModel):
    lessons: list[dict[str, Any]]  # [{id, module_index, order}]


@router.post("/courses/{slug}/reorder")
async def reorder(slug: str, body: ReorderIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    c = await _course(db, slug)
    for item in body.lessons:
        x = await db.get(Lesson, parse_uuid(str(item.get("id"))))
        if x is None or x.course_id != c.id:
            raise HTTPException(404, "Урок не найден")
        x.module_index = int(item.get("module_index", x.module_index))
        x.order = int(item.get("order", x.order))
    await db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- problems / tasks


class ProblemIn(BaseModel):
    problem: dict[str, Any]  # content_schema.Problem
    published: bool = True


def problem_admin_out(t: Task) -> dict:
    return {"id": str(t.id), "slug": t.slug, "kind": t.kind, "published": t.published, "source": t.source, "category": t.category,
            "interview": t.interview, "difficulty": t.difficulty, "language": t.language, "title": t.title,
            "problem": {"slug": t.slug, "category": t.category, "interview": t.interview, **_task_yaml(t)}}


@router.get("/problems")
async def problems(_: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Task).where(Task.kind == "problem").order_by(Task.title))).scalars()
    return [{k: v for k, v in problem_admin_out(t).items() if k != "problem"} for t in rows]


@router.get("/tasks/{slug}")
async def get_task(slug: str, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    t = (await db.execute(select(Task).where(Task.slug == slug))).scalar_one_or_none()
    if t is None:
        raise HTTPException(404, "Задача не найдена")
    return problem_admin_out(t)


@router.post("/problems", status_code=201)
async def create_problem(body: ProblemIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    model = _validate(ProblemModel, body.problem)
    if (await db.execute(select(Task).where(Task.slug == model.slug))).scalar_one_or_none():
        raise HTTPException(409, "Задача с таким slug уже есть")
    t = Task(slug=model.slug, kind="problem", category=model.category, interview=model.interview, published=body.published, source="admin",
             **task_fields(model))
    db.add(t)
    await db.commit()
    return problem_admin_out(t)


@router.put("/problems/{slug}")
async def update_problem(slug: str, body: ProblemIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    t = (await db.execute(select(Task).where(Task.slug == slug, Task.kind == "problem"))).scalar_one_or_none()
    if t is None:
        raise HTTPException(404, "Задача не найдена")
    model = _validate(ProblemModel, body.problem)
    if model.slug != slug and (await db.execute(select(Task).where(Task.slug == model.slug))).scalar_one_or_none():
        raise HTTPException(409, "Задача с таким slug уже есть")
    t.slug, t.category, t.interview, t.published, t.source = model.slug, model.category, model.interview, body.published, "admin"
    for k, v in task_fields(model).items():
        setattr(t, k, v)
    await db.commit()
    return problem_admin_out(t)


@router.delete("/problems/{slug}", status_code=204)
async def delete_problem(slug: str, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    t = (await db.execute(select(Task).where(Task.slug == slug, Task.kind == "problem"))).scalar_one_or_none()
    if t is None:
        raise HTTPException(404, "Задача не найдена")
    if t.source == "file" or t.slug in file_slugs()["problems"]:
        raise HTTPException(409, "Задачу из файлов контента нельзя удалить. Снимите её с публикации.")
    await db.delete(t)
    await db.commit()


class ValidateIn(BaseModel):
    task: dict[str, Any]


@router.post("/tasks/validate")
async def validate_task(body: ValidateIn, _: User = Depends(require_admin)):
    """Check a task before saving: schema, the reference solution passes all tests, the starter does not."""
    try:
        model = TaskModel.model_validate({k: v for k, v in body.task.items() if k not in ("slug", "category", "interview")})
    except ValidationError as exc:
        return {"ok": False, "errors": _errors(exc), "runs": []}
    runs = []
    ok = True
    fake = Task(language=model.language, **{k: v for k, v in task_fields(model).items() if k in ("spec", "tests", "variants")})
    for lang in [model.language, *model.variants.keys()]:
        code = model.solution if lang == model.language else model.variants[lang].solution
        try:
            res = await judge.execute(judge.build_job(judge_record(fake, lang), code, include_hidden=True), code)
        except judge.JudgeUnavailable as exc:
            raise HTTPException(503, str(exc)) from exc
        passed = res.get("status") == "passed"
        ok &= passed
        runs.append({"what": f"решение ({lang})", "ok": passed, "result": res})
    if model.starter.strip():
        try:
            res = await judge.execute(judge.build_job(judge_record(fake, model.language), model.starter, include_hidden=True), model.starter)
        except judge.JudgeUnavailable as exc:
            raise HTTPException(503, str(exc)) from exc
        starter_passes = res.get("status") == "passed"
        runs.append({"what": "заготовка", "ok": not starter_passes, "result": res,
                     "note": "Заготовка проходит все тесты: добавьте тесты строже" if starter_passes else "Заготовка не проходит тесты, как и должно быть"})
        ok &= not starter_passes
    return {"ok": ok, "errors": [], "runs": runs}


# ---------------------------------------------------------------- publish toggles for projects and interview tracks


class PublishIn(BaseModel):
    published: bool


@router.get("/projects")
async def projects(_: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    return [{"slug": p.slug, "title": p.title, "language": p.language, "published": p.published, "source": p.source}
            for p in (await db.execute(select(Project).order_by(Project.title))).scalars()]


@router.patch("/projects/{slug}")
async def publish_project(slug: str, body: PublishIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    p = (await db.execute(select(Project).where(Project.slug == slug))).scalar_one_or_none()
    if p is None:
        raise HTTPException(404, "Проект не найден")
    p.published = body.published
    await db.commit()
    return {"ok": True}


@router.get("/interview")
async def tracks(_: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    return [{"slug": t.slug, "title": t.title, "topic": t.topic, "published": t.published, "questions": len(t.questions or [])}
            for t in (await db.execute(select(InterviewTrack).order_by(InterviewTrack.order))).scalars()]


@router.patch("/interview/{slug}")
async def publish_track(slug: str, body: PublishIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    t = (await db.execute(select(InterviewTrack).where(InterviewTrack.slug == slug))).scalar_one_or_none()
    if t is None:
        raise HTTPException(404, "Трек не найден")
    t.published = body.published
    await db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- daily challenges


class DailyIn(BaseModel):
    task_slug: str
    bonus_xp: int = Field(default=30, ge=0, le=500)


@router.get("/daily")
async def daily_list(_: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    start = today() - timedelta(days=7)
    rows = (await db.execute(select(DailyChallenge, Task).join(Task, Task.id == DailyChallenge.task_id).where(DailyChallenge.day >= start).order_by(DailyChallenge.day))).all()
    return [{"day": d.day.isoformat(), "task_slug": t.slug, "title": t.title, "difficulty": t.difficulty, "bonus_xp": d.bonus_xp, "chosen_by": d.chosen_by}
            for d, t in rows]


@router.put("/daily/{day}")
async def set_daily(day: date, body: DailyIn, _: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    if day < today():
        raise HTTPException(422, "Нельзя менять задачу дня в прошлом")
    t = (await db.execute(select(Task).where(Task.slug == body.task_slug, Task.owner_id.is_(None)))).scalar_one_or_none()
    if t is None:
        raise HTTPException(404, "Задача не найдена")
    d = (await db.execute(select(DailyChallenge).where(DailyChallenge.day == day))).scalar_one_or_none()
    if d is None:
        d = DailyChallenge(day=day)
        db.add(d)
    d.task_id, d.bonus_xp, d.chosen_by = t.id, body.bonus_xp, "admin"
    await db.commit()
    return {"day": day.isoformat(), "task_slug": t.slug, "bonus_xp": d.bonus_xp}


# ---------------------------------------------------------------- AI


@router.get("/ai-usage")
async def ai_usage(_: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    since = utcnow() - timedelta(days=30)
    by_feature = (
        await db.execute(
            select(AIUsage.feature, func.count(), func.sum(func.coalesce(AIUsage.prompt_tokens, 0)), func.sum(func.coalesce(AIUsage.completion_tokens, 0)),
                   func.avg(AIUsage.latency_ms), func.count().filter(AIUsage.status == "error"))
            .where(AIUsage.created_at >= since)
            .group_by(AIUsage.feature)
        )
    ).all()
    recent = (await db.execute(select(AIUsage, User.email).outerjoin(User, User.id == AIUsage.user_id).order_by(AIUsage.created_at.desc()).limit(50))).all()
    return {
        "status": ai.status(),
        "features": [{"feature": f, "calls": n, "prompt_tokens": int(pt or 0), "completion_tokens": int(ct or 0), "avg_latency_ms": int(lat or 0), "errors": e}
                     for f, n, pt, ct, lat, e in by_feature],
        "recent": [{"feature": u.feature, "model": u.model, "status": u.status, "latency_ms": u.latency_ms, "tokens": (u.prompt_tokens or 0) + (u.completion_tokens or 0),
                    "error": u.error, "user": email, "created_at": iso(u.created_at)} for u, email in recent],
    }


class DraftIn(BaseModel):
    topic: str = Field(min_length=2, max_length=200)
    language: Literal["python", "javascript", "typescript", "react", "html", "css", "sql", "git"] = "python"
    level: Literal["beginner", "intermediate", "advanced"] = "beginner"
    with_task: bool = True


@router.post("/ai/draft-lesson")
async def draft_lesson(body: DraftIn, admin: User = Depends(require_admin)):
    """AI drafts a lesson (theory, quiz, task). The admin edits and checks it before saving."""
    if not ai.is_configured():
        raise HTTPException(503, ai.status()["error"])
    limit_ai(admin)
    try:
        return await tutor.draft_lesson(admin, body.topic, body.language, body.level, body.with_task)
    except ai.AIError as exc:
        raise HTTPException(502, str(exc)) from exc


@router.get("/schema/course")
async def course_schema(_: User = Depends(require_admin)):
    return CourseModel.model_json_schema()
