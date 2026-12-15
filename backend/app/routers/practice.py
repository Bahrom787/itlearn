"""Mini projects and interview preparation."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..models import InterviewProgress, InterviewTrack, Project, ProjectProgress, Task, TaskProgress, User
from ..security import get_current_user
from ..services.tasks import task_summary

router = APIRouter(prefix="/api", tags=["practice"])


async def _solved(db: AsyncSession, user: User, ids: list) -> dict:
    if not ids:
        return {}
    return {p.task_id: p for p in (await db.execute(select(TaskProgress).where(TaskProgress.user_id == user.id, TaskProgress.task_id.in_(ids)))).scalars()}


@router.get("/projects")
async def list_projects(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    projects = list((await db.execute(select(Project).where(Project.published.is_(True)).order_by(Project.level, Project.title))).scalars())
    steps = list((await db.execute(select(Task).where(Task.project_id.in_([p.id for p in projects]), Task.published.is_(True)))).scalars())
    prog = await _solved(db, user, [t.id for t in steps])
    pp = {x.project_id: x for x in (await db.execute(select(ProjectProgress).where(ProjectProgress.user_id == user.id))).scalars()}
    out = []
    for p in projects:
        mine = [t for t in steps if t.project_id == p.id]
        done = sum(1 for t in mine if prog.get(t.id) and prog[t.id].solved_at)
        out.append({
            "slug": p.slug, "title": p.title, "summary": p.summary, "language": p.language, "level": p.level, "color": p.color,
            "tags": p.tags or [], "xp_bonus": p.xp_bonus, "steps": len(mine), "completed_steps": done,
            "status": "completed" if pp.get(p.id) and pp[p.id].completed_at else ("in_progress" if done or p.id in pp else "new"),
        })
    return out


@router.get("/projects/{slug}")
async def project_detail(slug: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    p = (await db.execute(select(Project).where(Project.slug == slug))).scalar_one_or_none()
    if p is None or (not p.published and user.role != "admin"):
        raise HTTPException(404, "Проект не найден")
    steps = list((await db.execute(select(Task).where(Task.project_id == p.id, Task.published.is_(True)).order_by(Task.step_order))).scalars())
    prog = await _solved(db, user, [t.id for t in steps])
    pp = (await db.execute(select(ProjectProgress).where(ProjectProgress.user_id == user.id, ProjectProgress.project_id == p.id))).scalar_one_or_none()
    out_steps, unlocked = [], True
    for t in steps:
        s = task_summary(t, prog.get(t.id))
        out_steps.append({**s, "step": (t.step_order or 0) + 1, "step_title": t.step_title or t.title, "locked": not unlocked})
        unlocked = s["status"] == "solved"
    return {
        "slug": p.slug, "title": p.title, "summary": p.summary, "description": p.description, "language": p.language,
        "level": p.level, "color": p.color, "tags": p.tags or [], "xp_bonus": p.xp_bonus, "steps": out_steps,
        "completed": bool(pp and pp.completed_at), "completed_at": pp.completed_at.isoformat() if pp and pp.completed_at else None,
    }


@router.get("/interview")
async def list_tracks(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    tracks = list((await db.execute(select(InterviewTrack).where(InterviewTrack.published.is_(True)).order_by(InterviewTrack.order))).scalars())
    known = {}
    for x in (await db.execute(select(InterviewProgress).where(InterviewProgress.user_id == user.id, InterviewProgress.status == "known"))).scalars():
        known[x.track_id] = known.get(x.track_id, 0) + 1
    out = []
    for t in tracks:
        problems = list((await db.execute(select(Task).where(Task.slug.in_(t.problems or []), Task.published.is_(True)))).scalars())
        prog = await _solved(db, user, [x.id for x in problems])
        solved = sum(1 for x in problems if prog.get(x.id) and prog[x.id].solved_at)
        out.append({"slug": t.slug, "title": t.title, "description": t.description, "topic": t.topic, "level": t.level,
                    "questions": len(t.questions or []), "known": known.get(t.id, 0), "problems": len(problems), "solved": solved})
    return out


@router.get("/interview/{slug}")
async def track_detail(slug: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    t = (await db.execute(select(InterviewTrack).where(InterviewTrack.slug == slug))).scalar_one_or_none()
    if t is None or (not t.published and user.role != "admin"):
        raise HTTPException(404, "Трек не найден")
    marks = {x.question_index: x.status for x in (await db.execute(select(InterviewProgress).where(InterviewProgress.user_id == user.id, InterviewProgress.track_id == t.id))).scalars()}
    problems = list((await db.execute(select(Task).where(Task.slug.in_(t.problems or []), Task.published.is_(True)))).scalars())
    prog = await _solved(db, user, [x.id for x in problems])
    order = {s: i for i, s in enumerate(t.problems or [])}
    problems.sort(key=lambda x: order.get(x.slug, 0))
    return {
        "slug": t.slug, "title": t.title, "description": t.description, "topic": t.topic, "level": t.level, "tips": t.tips,
        "questions": [{**q, "index": i, "status": marks.get(i)} for i, q in enumerate(t.questions or [])],
        "problems": [task_summary(x, prog.get(x.id)) for x in problems],
    }


class MarkIn(BaseModel):
    status: Literal["known", "review"] | None


@router.put("/interview/{slug}/questions/{index}")
async def mark_question(slug: str, index: int, body: MarkIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    t = (await db.execute(select(InterviewTrack).where(InterviewTrack.slug == slug))).scalar_one_or_none()
    if t is None or not (0 <= index < len(t.questions or [])):
        raise HTTPException(404, "Вопрос не найден")
    row = (await db.execute(select(InterviewProgress).where(InterviewProgress.user_id == user.id, InterviewProgress.track_id == t.id, InterviewProgress.question_index == index))).scalar_one_or_none()
    if body.status is None:
        if row:
            await db.delete(row)
    elif row:
        row.status = body.status
    else:
        db.add(InterviewProgress(user_id=user.id, track_id=t.id, question_index=index, status=body.status))
    await db.commit()
    return {"ok": True}
