"""Course progress, mastery, adaptive recommendations, daily challenges and the rule-based roadmap."""

from __future__ import annotations

import hashlib
import math
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import (
    Course,
    DailyChallenge,
    DailyCompletion,
    LearningPath,
    Lesson,
    LessonProgress,
    Project,
    ProjectProgress,
    Submission,
    Task,
    TaskProgress,
    User,
    utcnow,
)
from .gamification import award_xp, today

QUIZ_PASS_SHARE = 0.7
DIFF_POINTS = {"easy": 1, "medium": 2, "hard": 4}
DIFF_ORDER = ["easy", "medium", "hard"]
DAILY_BONUS = {"easy": 20, "medium": 30, "hard": 50}
DAILY_SCHEDULE = ["easy", "easy", "medium", "medium", "medium", "hard", "easy"]  # Monday..Sunday


def quiz_passed(score: int | None, total: int | None) -> bool:
    if not total:
        return True
    return score is not None and score >= math.ceil(QUIZ_PASS_SHARE * total)


async def lesson_progress(db: AsyncSession, user: User, lesson: Lesson, create: bool = False) -> LessonProgress | None:
    lp = (
        await db.execute(select(LessonProgress).where(LessonProgress.user_id == user.id, LessonProgress.lesson_id == lesson.id))
    ).scalar_one_or_none()
    if lp is None and create:
        lp = LessonProgress(user_id=user.id, lesson_id=lesson.id)
        db.add(lp)
        await db.flush()
    return lp


async def refresh_lesson_completion(db: AsyncSession, user: User, lesson: Lesson) -> dict | None:
    """Mark the lesson complete when theory is read, the quiz passed and the practice task solved."""
    lp = await lesson_progress(db, user, lesson, create=True)
    if lp.completed_at is not None:
        return None
    if lp.read_at is None:
        return None
    if lesson.quiz and not (lp.quiz_total and quiz_passed(lp.quiz_score, lp.quiz_total)):
        return None
    if lesson.task_id:
        tp = (
            await db.execute(select(TaskProgress).where(TaskProgress.user_id == user.id, TaskProgress.task_id == lesson.task_id))
        ).scalar_one_or_none()
        if tp is None or tp.solved_at is None:
            return None
    lp.completed_at = utcnow()
    amount = await award_xp(db, user, lesson.xp, "lesson", str(lesson.id), f"Урок «{lesson.title}» пройден")
    return {"reason": "lesson", "xp": amount, "title": f"Урок «{lesson.title}» пройден"}


def lesson_status(lp: LessonProgress | None, lesson: Lesson, solved: bool) -> str:
    if lp and lp.completed_at:
        return "completed"
    if lp and (lp.read_at or lp.quiz_score is not None) or solved:
        return "in_progress"
    return "new"


async def course_progress_map(db: AsyncSession, user: User) -> dict:
    """course_id -> {total, completed, started, last_lesson_id}."""
    total = dict(
        (await db.execute(select(Lesson.course_id, func.count()).where(Lesson.published.is_(True)).group_by(Lesson.course_id))).all()
    )
    rows = (
        await db.execute(
            select(Lesson.course_id, Lesson.id, LessonProgress.completed_at, LessonProgress.read_at)
            .join(LessonProgress, LessonProgress.lesson_id == Lesson.id)
            .where(LessonProgress.user_id == user.id, Lesson.published.is_(True))
        )
    ).all()
    out: dict = {cid: {"total": n, "completed": 0, "started": False} for cid, n in total.items()}
    for cid, _lid, completed, _read in rows:
        d = out.setdefault(cid, {"total": 0, "completed": 0, "started": False})
        d["started"] = True
        if completed:
            d["completed"] += 1
    for d in out.values():
        d["percent"] = round(100 * d["completed"] / d["total"]) if d["total"] else 0
        d["done"] = bool(d["total"]) and d["completed"] >= d["total"]
    return out


async def courses_with_progress(db: AsyncSession, user: User) -> list[dict]:
    courses = list((await db.execute(select(Course).where(Course.published.is_(True)).order_by(Course.order, Course.title))).scalars())
    prog = await course_progress_map(db, user)
    done_slugs = {c.slug for c in courses if prog.get(c.id, {}).get("done")}
    out = []
    for c in courses:
        p = prog.get(c.id, {"total": 0, "completed": 0, "started": False, "percent": 0, "done": False})
        missing = [x for x in (c.prerequisites or []) if x not in done_slugs]
        out.append(
            {
                "slug": c.slug,
                "title": c.title,
                "short": c.short,
                "language": c.language,
                "level": c.level,
                "color": c.color,
                "icon": c.icon,
                "tags": c.tags or [],
                "prerequisites": c.prerequisites or [],
                "missing_prerequisites": missing,
                "lessons": p["total"],
                "completed": p["completed"],
                "percent": p["percent"],
                "status": "completed" if p["done"] else ("in_progress" if p["started"] else ("available" if not missing else "locked")),
            }
        )
    return out


async def next_lesson(db: AsyncSession, user: User, course: Course) -> Lesson | None:
    lessons = list(
        (
            await db.execute(
                select(Lesson).where(Lesson.course_id == course.id, Lesson.published.is_(True)).order_by(Lesson.module_index, Lesson.order)
            )
        ).scalars()
    )
    done = set(
        (
            await db.execute(
                select(LessonProgress.lesson_id).where(
                    LessonProgress.user_id == user.id, LessonProgress.completed_at.is_not(None), LessonProgress.lesson_id.in_([x.id for x in lessons])
                )
            )
        ).scalars()
    )
    return next((x for x in lessons if x.id not in done), None)


# ---------------------------------------------------------------- mastery & adaptivity


async def mastery(db: AsyncSession, user: User) -> list[dict]:
    """Per-language skill estimate (0..100) from solved tasks, first tries and finished lessons."""
    rows = (
        await db.execute(
            select(TaskProgress.solved_language, Task.language, Task.difficulty, TaskProgress.attempts, TaskProgress.hints_used, TaskProgress.revealed)
            .join(Task, Task.id == TaskProgress.task_id)
            .where(TaskProgress.user_id == user.id, TaskProgress.solved_at.is_not(None))
        )
    ).all()
    points: dict[str, float] = defaultdict(float)
    solved: dict[str, int] = defaultdict(int)
    clean: dict[str, int] = defaultdict(int)
    for solved_lang, lang, diff, attempts, hints, revealed in rows:
        key = solved_lang or lang
        w = DIFF_POINTS.get(diff, 1) * (0.3 if revealed else max(0.5, 1 - 0.1 * hints))
        points[key] += w
        solved[key] += 1
        if attempts <= 1 and hints == 0:
            clean[key] += 1
    courses = list((await db.execute(select(Course).where(Course.published.is_(True)))).scalars())
    prog = await course_progress_map(db, user)
    lesson_share: dict[str, float] = {}
    for c in courses:
        p = prog.get(c.id)
        if p and p["total"]:
            lesson_share[c.language] = max(lesson_share.get(c.language, 0), p["completed"] / p["total"])
    out = []
    for lang in ["html", "css", "javascript", "typescript", "react", "python", "sql", "git", "algorithms"]:
        if lang == "algorithms":
            continue
        score = min(100, round(60 * min(1, points[lang] / 25) + 40 * lesson_share.get(lang, 0)))
        out.append({"topic": lang, "score": score, "solved": solved[lang], "clean": clean[lang]})
    # Algorithms: problems of the problem set + algorithms course
    algo_q = (
        select(Task.difficulty, TaskProgress.hints_used)
        .join(TaskProgress, TaskProgress.task_id == Task.id)
        .where(TaskProgress.user_id == user.id, TaskProgress.solved_at.is_not(None), Task.kind == "problem")
    )
    algo_rows = (await db.execute(algo_q)).all()
    algo_points = sum(DIFF_POINTS.get(d, 1) for d, _ in algo_rows)
    algo_solved = len(algo_rows)
    score = min(100, round(60 * min(1, algo_points / 30) + 40 * lesson_share.get("algorithms", 0)))
    out.append({"topic": "algorithms", "score": score, "solved": algo_solved, "clean": 0})
    return out


async def adaptive_level(db: AsyncSession, user: User) -> dict:
    """Which difficulty to offer next, with a short reason the learner can read."""
    base = {"beginner": "easy", "intermediate": "medium", "advanced": "hard"}.get(user.skill_level, "easy")
    subs = list(
        (
            await db.execute(
                select(Submission.status, Task.difficulty)
                .join(Task, Task.id == Submission.task_id)
                .where(Submission.user_id == user.id, Submission.kind == "submit")
                .order_by(Submission.created_at.desc())
                .limit(20)
            )
        ).all()
    )
    solved = defaultdict(list)
    rows = (
        await db.execute(
            select(Task.difficulty, TaskProgress.attempts, TaskProgress.hints_used)
            .join(Task, Task.id == TaskProgress.task_id)
            .where(TaskProgress.user_id == user.id, TaskProgress.solved_at.is_not(None))
        )
    ).all()
    for d, attempts, hints in rows:
        solved[d].append((attempts, hints))
    level = base
    reason = "Стартовый уровень по вашей самооценке."
    if not subs:
        return {"difficulty": level, "reason": reason, "success_rate": None}
    rate = sum(1 for s, _ in subs if s == "passed") / len(subs)

    def confident(d: str, need: int) -> bool:
        xs = solved.get(d, [])
        return len(xs) >= need and sum(a for a, _ in xs) / len(xs) <= 2.2 and sum(h for _, h in xs) / len(xs) <= 1

    if confident("medium", 4):
        level, reason = "hard", "Вы уверенно решаете задачи средней сложности, пора браться за сложные."
    elif confident("easy", 5):
        level, reason = "medium", "Лёгкие задачи даются вам легко, переходим к средним."
    else:
        level = base
        reason = "Закрепляем текущий уровень: решите ещё несколько задач без подсказок."
    if rate < 0.35 and len(subs) >= 6:
        idx = max(0, DIFF_ORDER.index(level) - 1)
        level = DIFF_ORDER[idx]
        reason = "Последние попытки часто не проходят тесты, поэтому предлагаю задачи попроще, чтобы закрепить основы."
    return {"difficulty": level, "reason": reason, "success_rate": round(rate, 2)}


async def recommendations(db: AsyncSession, user: User, limit: int = 4) -> dict:
    """Next lessons to continue and practice problems at the adaptive difficulty."""
    courses = await courses_with_progress(db, user)
    path = await user_path(db, user)
    order = {slug: i for i, slug in enumerate(path.courses if path else [])}
    in_progress = [c for c in courses if c["status"] == "in_progress"]
    available = sorted([c for c in courses if c["status"] == "available"], key=lambda c: order.get(c["slug"], 100))
    lessons_out = []
    for c in (in_progress + available)[:3]:
        course = (await db.execute(select(Course).where(Course.slug == c["slug"]))).scalar_one()
        lesson = await next_lesson(db, user, course)
        if lesson:
            lessons_out.append(
                {"course_slug": c["slug"], "course_title": c["title"], "color": c["color"], "lesson_slug": lesson.slug,
                 "lesson_title": lesson.title, "minutes": lesson.minutes, "percent": c["percent"]}
            )
    adapt = await adaptive_level(db, user)
    solved_ids = set(
        (await db.execute(select(TaskProgress.task_id).where(TaskProgress.user_id == user.id, TaskProgress.solved_at.is_not(None)))).scalars()
    )
    weak = sorted(await mastery(db, user), key=lambda m: m["score"])
    candidates = list(
        (
            await db.execute(
                select(Task).where(Task.kind == "problem", Task.published.is_(True), Task.owner_id.is_(None)).order_by(Task.slug)
            )
        ).scalars()
    )
    pref = user.preferred_language
    candidates = [t for t in candidates if t.id not in solved_ids]

    def rank(t: Task) -> tuple:
        diff_gap = abs(DIFF_ORDER.index(t.difficulty) - DIFF_ORDER.index(adapt["difficulty"]))
        lang_ok = 0 if pref in ([t.language, *(t.variants or {}).keys()]) else 1
        return (diff_gap, lang_ok, t.slug)

    problems = [
        {"slug": t.slug, "title": t.title, "difficulty": t.difficulty, "language": t.language, "category": t.category, "xp": t.xp}
        for t in sorted(candidates, key=rank)[:limit]
    ]
    return {"lessons": lessons_out, "problems": problems, "adaptive": adapt, "weak_topics": [w["topic"] for w in weak[:3]]}


async def user_path(db: AsyncSession, user: User) -> LearningPath | None:
    if user.path_slug:
        p = (await db.execute(select(LearningPath).where(LearningPath.slug == user.path_slug))).scalar_one_or_none()
        if p:
            return p
    default = "frontend" if user.preferred_language in ("javascript", "typescript", "react", "html", "css") else "backend-python"
    return (await db.execute(select(LearningPath).where(LearningPath.slug == default))).scalar_one_or_none() or (
        await db.execute(select(LearningPath).order_by(LearningPath.order).limit(1))
    ).scalar_one_or_none()


# ---------------------------------------------------------------- daily challenge


async def get_daily(db: AsyncSession, day: date | None = None) -> DailyChallenge | None:
    day = day or today()
    existing = (await db.execute(select(DailyChallenge).where(DailyChallenge.day == day))).scalar_one_or_none()
    if existing:
        return existing
    want = DAILY_SCHEDULE[day.weekday()]
    pool = list(
        (
            await db.execute(
                select(Task).where(Task.kind == "problem", Task.published.is_(True), Task.owner_id.is_(None)).order_by(Task.slug)
            )
        ).scalars()
    )
    if not pool:
        return None
    recent = set(
        (await db.execute(select(DailyChallenge.task_id).where(DailyChallenge.day >= day - timedelta(days=45)))).scalars()
    )
    candidates = [t for t in pool if t.difficulty == want and t.id not in recent] or [t for t in pool if t.id not in recent] or pool
    idx = int(hashlib.sha256(day.isoformat().encode()).hexdigest(), 16) % len(candidates)
    task = candidates[idx]
    daily = DailyChallenge(day=day, task_id=task.id, bonus_xp=DAILY_BONUS.get(task.difficulty, 30))
    db.add(daily)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        return (await db.execute(select(DailyChallenge).where(DailyChallenge.day == day))).scalar_one_or_none()
    return daily


async def daily_out(db: AsyncSession, user: User, daily: DailyChallenge | None) -> dict | None:
    if daily is None:
        return None
    task = await db.get(Task, daily.task_id)
    done = (
        await db.execute(select(DailyCompletion).where(DailyCompletion.user_id == user.id, DailyCompletion.day == daily.day))
    ).scalar_one_or_none()
    return {
        "day": daily.day.isoformat(),
        "bonus_xp": daily.bonus_xp,
        "completed": done is not None,
        "task": {"slug": task.slug, "title": task.title, "difficulty": task.difficulty, "language": task.language,
                 "category": task.category, "xp": task.xp, "minutes": task.minutes} if task else None,
    }


# ---------------------------------------------------------------- roadmap (rule-based)


async def path_graph(db: AsyncSession, user: User, path: LearningPath) -> dict:
    """Courses of a path as roadmap nodes with status, edges from prerequisites."""
    courses = {c["slug"]: c for c in await courses_with_progress(db, user)}
    nodes = []
    for i, slug in enumerate(path.courses or []):
        c = courses.get(slug)
        if not c:
            continue
        nodes.append({**c, "step": i + 1})
    present = {n["slug"] for n in nodes}
    edges = []
    for n in nodes:
        for pre in n["prerequisites"]:
            if pre in present:
                edges.append({"from": pre, "to": n["slug"]})
    # Courses without explicit prerequisites follow the previous course of the path.
    for a, b in zip(nodes, nodes[1:], strict=False):
        if not b["prerequisites"]:
            edges.append({"from": a["slug"], "to": b["slug"], "soft": True})
    done = sum(1 for n in nodes if n["status"] == "completed")
    projects = list((await db.execute(select(Project).where(Project.published.is_(True)))).scalars())
    langs = {n["language"] for n in nodes}
    completed_projects = set(
        (
            await db.execute(
                select(ProjectProgress.project_id).where(ProjectProgress.user_id == user.id, ProjectProgress.completed_at.is_not(None))
            )
        ).scalars()
    )
    milestones = [
        {"slug": p.slug, "title": p.title, "language": p.language, "completed": p.id in completed_projects}
        for p in projects
        if p.language in langs
    ]
    return {
        "slug": path.slug,
        "title": path.title,
        "description": path.description,
        "nodes": nodes,
        "edges": edges,
        "projects": milestones,
        "percent": round(100 * done / len(nodes)) if nodes else 0,
    }


async def activity_heatmap(db: AsyncSession, user: User, days: int = 182) -> list[dict]:
    from ..models import XPEvent

    start = today() - timedelta(days=days - 1)
    rows = dict(
        (
            await db.execute(
                select(XPEvent.day, func.sum(XPEvent.amount)).where(XPEvent.user_id == user.id, XPEvent.day >= start).group_by(XPEvent.day)
            )
        ).all()
    )
    return [{"day": (start + timedelta(days=i)).isoformat(), "xp": int(rows.get(start + timedelta(days=i), 0))} for i in range(days)]
