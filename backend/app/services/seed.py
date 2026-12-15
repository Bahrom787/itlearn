"""Loads the YAML content (backend/app/content) into the database.

File content is the source of truth for records with source="file": a re-seed updates them.
Records that an admin edited (source="admin") or created are never overwritten, unless force=True.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..content_schema import Task as TaskModel
from ..content_schema import task_slug
from ..models import Course, InterviewTrack, LearningPath, Lesson, Project, Task
from .content_files import ContentBundle, load_bundle


def task_fields(task: TaskModel) -> dict:
    """Database columns for a validated task."""
    return {
        "title": task.title,
        "language": task.language,
        "difficulty": task.difficulty,
        "statement": task.statement,
        "starter": task.starter,
        "solution": task.solution,
        "hints": list(task.hints),
        "tags": list(task.tags),
        "xp": task.reward(),
        "minutes": task.minutes,
        "spec": task.spec.model_dump(by_alias=True, exclude_none=True),
        "tests": [t.model_dump(exclude_unset=True) for t in task.tests],
        "variants": {k: v.model_dump(by_alias=True, exclude_none=True) for k, v in task.variants.items()},
    }


def _apply(obj, fields: dict) -> bool:
    changed = False
    for k, v in fields.items():
        if getattr(obj, k) != v:
            setattr(obj, k, v)
            changed = True
    return changed


class _Seeder:
    def __init__(self, db: AsyncSession, force: bool) -> None:
        self.db = db
        self.force = force
        self.created = 0
        self.updated = 0

    async def upsert(self, model, where: dict, fields: dict):
        q = select(model)
        for k, v in where.items():
            q = q.where(getattr(model, k) == v)
        obj = (await self.db.execute(q)).scalar_one_or_none()
        if obj is None:
            obj = model(**where, **fields, source="file") if hasattr(model, "source") else model(**where, **fields)
            self.db.add(obj)
            await self.db.flush()
            self.created += 1
            return obj
        if getattr(obj, "source", "file") != "file" and not self.force:
            return obj
        if hasattr(obj, "source") and self.force:
            fields = {**fields, "source": "file"}
        if _apply(obj, fields):
            self.updated += 1
        return obj

    async def task(self, slug: str, task: TaskModel, **extra) -> Task:
        return await self.upsert(Task, {"slug": slug}, {**task_fields(task), **extra})


async def seed(db: AsyncSession, bundle: ContentBundle | None = None, force: bool = False) -> dict:
    bundle = bundle or load_bundle()
    s = _Seeder(db, force)

    for i, p in enumerate(bundle.paths):
        await s.upsert(LearningPath, {"slug": p.slug}, {"title": p.title, "description": p.description, "courses": p.courses, "order": i})

    for c in bundle.courses:
        course = await s.upsert(
            Course,
            {"slug": c.slug},
            {
                "title": c.title,
                "short": c.short,
                "description": c.description,
                "language": c.language,
                "level": c.level,
                "color": c.color,
                "icon": c.icon,
                "order": c.order,
                "prerequisites": c.prerequisites,
                "tags": c.tags,
                "outcomes": c.outcomes,
                "modules": [{"title": m.title, "description": m.description} for m in c.modules],
            },
        )
        for mi, m in enumerate(c.modules):
            for li, lesson in enumerate(m.lessons):
                task_id = None
                if lesson.task:
                    t = await s.task(lesson.task.slug or task_slug(c.slug, lesson.slug), lesson.task, kind="lesson")
                    task_id = t.id
                await s.upsert(
                    Lesson,
                    {"course_id": course.id, "slug": lesson.slug},
                    {
                        "title": lesson.title,
                        "module_index": mi,
                        "order": li,
                        "minutes": lesson.minutes,
                        "xp": lesson.xp,
                        "theory": lesson.theory,
                        "quiz": [q.model_dump() for q in lesson.quiz],
                        "task_id": task_id,
                    },
                )

    for p in bundle.problems:
        await s.task(p.slug, p, kind="problem", category=p.category, interview=p.interview)

    for pr in bundle.projects:
        project = await s.upsert(
            Project,
            {"slug": pr.slug},
            {
                "title": pr.title,
                "summary": pr.summary,
                "description": pr.description,
                "language": pr.language,
                "level": pr.level,
                "color": pr.color,
                "tags": pr.tags,
                "xp_bonus": pr.xp_bonus,
            },
        )
        for i, step in enumerate(pr.steps):
            await s.task(
                step.task.slug or f"{pr.slug}-step-{i + 1}",
                step.task,
                kind="project",
                project_id=project.id,
                step_order=i,
                step_title=step.title,
            )

    for t in bundle.interview:
        await s.upsert(
            InterviewTrack,
            {"slug": t.slug},
            {
                "title": t.title,
                "description": t.description,
                "topic": t.topic,
                "level": t.level,
                "order": t.order,
                "tips": t.tips,
                "questions": [q.model_dump() for q in t.questions],
                "problems": t.problems,
            },
        )

    await db.commit()
    return {"created": s.created, "updated": s.updated}
