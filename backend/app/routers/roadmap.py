import copy

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..models import Course, Lesson, LessonProgress, Project, ProjectProgress, Roadmap, Task, TaskProgress, User
from ..security import get_current_user, limit_ai
from ..services import ai, tutor
from ..services.learning import path_graph, recommendations, user_path

router = APIRouter(prefix="/api/roadmap", tags=["roadmap"])


class GenerateIn(BaseModel):
    hours_per_week: int = Field(default=6, ge=1, le=60)
    goal: str = Field(default="", max_length=300)


async def _status_of_items(db: AsyncSession, user: User, data: dict) -> dict:
    """Mark each roadmap item done/not done from the learner's current progress."""
    solved = {
        slug
        for slug, in (
            await db.execute(select(Task.slug).join(TaskProgress, TaskProgress.task_id == Task.id).where(TaskProgress.user_id == user.id, TaskProgress.solved_at.is_not(None)))
        ).all()
    }
    lessons_done = {
        f"{c}/{lesson}"
        for lesson, c in (
            await db.execute(
                select(Lesson.slug, Course.slug)
                .join(Course, Course.id == Lesson.course_id)
                .join(LessonProgress, LessonProgress.lesson_id == Lesson.id)
                .where(LessonProgress.user_id == user.id, LessonProgress.completed_at.is_not(None))
            )
        ).all()
    }
    projects_done = {
        slug
        for slug, in (
            await db.execute(
                select(Project.slug).join(ProjectProgress, ProjectProgress.project_id == Project.id).where(ProjectProgress.user_id == user.id, ProjectProgress.completed_at.is_not(None))
            )
        ).all()
    }
    from ..services.learning import courses_with_progress

    courses_done = {c["slug"] for c in await courses_with_progress(db, user) if c["status"] == "completed"}
    total = done = 0
    for w in data.get("weeks", []):
        for it in w.get("items", []):
            ref, typ = it["ref"], it["type"]
            it["done"] = (typ == "problem" and ref in solved) or (typ == "lesson" and ref in lessons_done) or (
                typ == "project" and ref in projects_done) or (typ == "course" and ref in courses_done)
            total += 1
            done += it["done"]
    data["progress"] = {"done": done, "total": total}
    return data


@router.get("")
async def get_roadmap(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    path = await user_path(db, user)
    personal = (await db.execute(select(Roadmap).where(Roadmap.user_id == user.id).order_by(Roadmap.created_at.desc()).limit(1))).scalar_one_or_none()
    return {
        "path": await path_graph(db, user, path) if path else None,
        "personal": {**(await _status_of_items(db, user, copy.deepcopy(personal.data))), "created_at": personal.created_at.isoformat(), "source": personal.source}
        if personal else None,
        "recommendations": await recommendations(db, user),
        "ai": ai.status(),
    }


@router.post("/generate")
async def generate(body: GenerateIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    if not ai.is_configured():
        raise HTTPException(503, ai.status()["error"])
    limit_ai(user)
    catalog = await tutor.catalog_for_roadmap(db, user)
    try:
        data = await tutor.roadmap(db, user, catalog, body.hours_per_week, body.goal.strip())
    except ai.AIError as exc:
        raise HTTPException(502, str(exc)) from exc
    row = Roadmap(user_id=user.id, source="ai", data=data)
    db.add(row)
    if body.goal.strip():
        user.goal = body.goal.strip()
    await db.commit()
    await db.refresh(row)
    return {**(await _status_of_items(db, user, dict(data))), "created_at": row.created_at.isoformat(), "source": "ai"}
