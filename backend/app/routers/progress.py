from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..models import DailyChallenge, DailyCompletion, Submission, Task, User, UserAchievement, XPEvent
from ..security import get_current_user
from ..serializers import user_out
from ..services.gamification import ACHIEVEMENTS, achievement_out, current_streak, level_info, today, user_stats, xp_today
from ..services.learning import activity_heatmap, courses_with_progress, daily_out, get_daily, mastery, recommendations

router = APIRouter(prefix="/api", tags=["progress"])


@router.get("/dashboard")
async def dashboard(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    stats = await user_stats(db, user)
    courses = await courses_with_progress(db, user)
    heat = await activity_heatmap(db, user, 182)
    week = heat[-14:]
    recent_ach = (
        await db.execute(select(UserAchievement).where(UserAchievement.user_id == user.id).order_by(UserAchievement.unlocked_at.desc()).limit(4))
    ).scalars()
    by_code = {a.code: a for a in ACHIEVEMENTS}
    total_problems = dict(
        (
            await db.execute(
                select(Task.difficulty, func.count()).where(Task.kind == "problem", Task.published.is_(True), Task.owner_id.is_(None)).group_by(Task.difficulty)
            )
        ).all()
    )
    subs = (await db.execute(select(Submission.status, func.count()).where(Submission.user_id == user.id, Submission.kind == "submit").group_by(Submission.status))).all()
    sub_total = sum(n for _, n in subs)
    sub_passed = sum(n for s, n in subs if s == "passed")
    return {
        "user": user_out(user),
        "level": level_info(user.xp),
        "streak": {"current": current_streak(user), "best": user.streak_best},
        "today": {"xp": await xp_today(db, user), "goal": user.daily_goal_xp},
        "stats": {
            **stats,
            "problems_total": total_problems,
            "submissions": sub_total,
            "acceptance": round(sub_passed / sub_total, 3) if sub_total else None,
        },
        "xp_chart": week,
        "heatmap": heat,
        "courses": [c for c in courses if c["status"] in ("in_progress", "completed")][:6] or courses[:3],
        "mastery": await mastery(db, user),
        "daily": await daily_out(db, user, await get_daily(db)),
        "recommendations": await recommendations(db, user),
        "achievements": [
            achievement_out(by_code[a.code], True, a.unlocked_at) for a in recent_ach if a.code in by_code
        ],
    }


@router.get("/achievements")
async def achievements(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    have = {a.code: a.unlocked_at for a in (await db.execute(select(UserAchievement).where(UserAchievement.user_id == user.id))).scalars()}
    stats = await user_stats(db, user)
    items = [achievement_out(a, a.code in have, have.get(a.code), stats.get(a.stat, 0)) for a in ACHIEVEMENTS]
    return {"items": items, "unlocked": len(have), "total": len(ACHIEVEMENTS)}


@router.get("/xp/history")
async def xp_history(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(XPEvent).where(XPEvent.user_id == user.id).order_by(XPEvent.created_at.desc()).limit(50))).scalars()
    return [{"amount": e.amount, "reason": e.reason, "title": e.title, "day": e.day.isoformat(), "created_at": e.created_at.isoformat()} for e in rows]


@router.get("/daily")
async def daily(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    current = await daily_out(db, user, await get_daily(db))
    start = today() - timedelta(days=13)
    past = list((await db.execute(select(DailyChallenge).where(DailyChallenge.day >= start, DailyChallenge.day < today()).order_by(DailyChallenge.day.desc()))).scalars())
    done = set((await db.execute(select(DailyCompletion.day).where(DailyCompletion.user_id == user.id, DailyCompletion.day >= start))).scalars())
    history = []
    for d in past:
        t = await db.get(Task, d.task_id)
        if t:
            history.append({"day": d.day.isoformat(), "completed": d.day in done, "task": {"slug": t.slug, "title": t.title, "difficulty": t.difficulty}})
    total_done = (await db.execute(select(func.count()).select_from(DailyCompletion).where(DailyCompletion.user_id == user.id))).scalar_one()
    return {"today": current, "history": history, "completed_total": total_done}


@router.get("/leaderboard")
async def leaderboard(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Top learners by XP earned in the last 7 days (names only, no emails)."""
    start = today() - timedelta(days=6)
    rows = (
        await db.execute(
            select(User.id, User.name, User.xp, func.sum(XPEvent.amount).label("week"))
            .join(XPEvent, XPEvent.user_id == User.id)
            .where(XPEvent.day >= start, User.is_active.is_(True))
            .group_by(User.id)
            .order_by(func.sum(XPEvent.amount).desc())
            .limit(20)
        )
    ).all()
    return [
        {"rank": i + 1, "name": name, "level": level_info(xp)["level"], "week_xp": int(week), "me": uid == user.id}
        for i, (uid, name, xp, week) in enumerate(rows)
    ]
