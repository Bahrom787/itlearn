"""XP, levels, streaks and achievements."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import get_settings
from ..models import (
    Course,
    DailyCompletion,
    Lesson,
    LessonProgress,
    ProjectProgress,
    Task,
    TaskProgress,
    User,
    UserAchievement,
    XPEvent,
    utcnow,
)

LEVEL_TITLES = [
    (1, "Новичок"),
    (3, "Ученик"),
    (6, "Практик"),
    (10, "Разработчик"),
    (15, "Инженер"),
    (20, "Мастер"),
    (30, "Гуру"),
]


def today() -> date:
    return datetime.now(ZoneInfo(get_settings().timezone)).date()


def local_day(moment: datetime) -> date:
    return moment.astimezone(ZoneInfo(get_settings().timezone)).date()


def xp_for_level(level: int) -> int:
    """Total XP needed to reach a level: 0, 100, 300, 600, 1000, ..."""
    return 50 * level * (level - 1)


def level_info(xp: int) -> dict:
    level = int((1 + math.sqrt(1 + 8 * max(xp, 0) / 100)) / 2)
    while xp_for_level(level + 1) <= xp:
        level += 1
    while level > 1 and xp_for_level(level) > xp:
        level -= 1
    start, end = xp_for_level(level), xp_for_level(level + 1)
    title = next(t for lvl, t in reversed(LEVEL_TITLES) if level >= lvl)
    return {
        "level": level,
        "title": title,
        "xp": xp,
        "level_start": start,
        "next_level_xp": end,
        "progress": round((xp - start) / (end - start), 4),
    }


def touch_streak(user: User, day: date | None = None) -> bool:
    """Count today's activity towards the streak. Returns True if the streak grew."""
    day = day or today()
    if user.last_active_date == day:
        return False
    if user.last_active_date == day - timedelta(days=1):
        user.streak_current += 1
    else:
        user.streak_current = 1
    user.streak_best = max(user.streak_best, user.streak_current)
    user.last_active_date = day
    return True


def current_streak(user: User) -> int:
    """The streak as the learner sees it: broken if neither today nor yesterday had activity."""
    if user.last_active_date is None:
        return 0
    return user.streak_current if user.last_active_date >= today() - timedelta(days=1) else 0


async def award_xp(db: AsyncSession, user: User, amount: int, reason: str, ref: str | None = None, title: str = "") -> int:
    """Add XP (not committed). Returns the amount awarded."""
    if amount <= 0:
        return 0
    user.xp += amount
    touch_streak(user)
    db.add(XPEvent(user_id=user.id, amount=amount, reason=reason, ref=ref, title=title[:200], day=today(), created_at=utcnow()))
    return amount


async def xp_today(db: AsyncSession, user: User) -> int:
    q = select(func.coalesce(func.sum(XPEvent.amount), 0)).where(XPEvent.user_id == user.id, XPEvent.day == today())
    return int((await db.execute(q)).scalar_one())


# ---------------------------------------------------------------- achievements


@dataclass(frozen=True)
class Achievement:
    code: str
    title: str
    description: str
    icon: str
    xp: int
    stat: str
    goal: int
    tier: str = "bronze"  # bronze | silver | gold


ACHIEVEMENTS: list[Achievement] = [
    Achievement("first-lesson", "Первый шаг", "Пройдите первый урок", "footprints", 10, "lessons", 1),
    Achievement("lessons-10", "Любознательный", "Пройдите 10 уроков", "book-open", 30, "lessons", 10),
    Achievement("lessons-50", "Книжный червь", "Пройдите 50 уроков", "library", 100, "lessons", 50, "silver"),
    Achievement("first-solve", "Hello, World!", "Решите первую задачу", "sparkles", 10, "solved", 1),
    Achievement("solved-10", "Разогрев", "Решите 10 задач", "flame", 30, "solved", 10),
    Achievement("solved-50", "Решатель", "Решите 50 задач", "target", 100, "solved", 50, "silver"),
    Achievement("solved-100", "Машина решений", "Решите 100 задач", "cpu", 250, "solved", 100, "gold"),
    Achievement("medium-5", "Средняя лига", "Решите 5 задач средней сложности", "trending-up", 40, "medium", 5),
    Achievement("hard-1", "Покоритель вершин", "Решите сложную задачу", "mountain", 50, "hard", 1, "silver"),
    Achievement("hard-10", "Альпинист", "Решите 10 сложных задач", "mountain-snow", 200, "hard", 10, "gold"),
    Achievement("no-hints-10", "Сам себе ментор", "Решите 10 задач без подсказок", "brain", 50, "no_hints", 10, "silver"),
    Achievement("first-try-5", "С первой попытки", "Решите 5 задач с первой отправки", "zap", 40, "first_try", 5),
    Achievement("polyglot-3", "Полиглот", "Решайте задачи на 3 разных языках", "languages", 50, "languages", 3, "silver"),
    Achievement("polyglot-6", "Многостаночник", "Решайте задачи на 6 разных языках", "globe", 150, "languages", 6, "gold"),
    Achievement("streak-3", "Привычка", "Занимайтесь 3 дня подряд", "calendar-check", 20, "streak", 3),
    Achievement("streak-7", "Неделя без пропусков", "Занимайтесь 7 дней подряд", "calendar-days", 50, "streak", 7, "silver"),
    Achievement("streak-30", "Железная дисциплина", "Занимайтесь 30 дней подряд", "medal", 300, "streak", 30, "gold"),
    Achievement("daily-1", "Задача дня", "Решите ежедневную задачу", "sun", 10, "daily", 1),
    Achievement("daily-10", "Ежедневник", "Решите 10 ежедневных задач", "sunrise", 80, "daily", 10, "silver"),
    Achievement("course-1", "Выпускник", "Завершите курс целиком", "graduation-cap", 100, "courses", 1, "silver"),
    Achievement("course-3", "Трижды выпускник", "Завершите 3 курса", "award", 250, "courses", 3, "gold"),
    Achievement("project-1", "Строитель", "Завершите мини-проект", "hammer", 50, "projects", 1),
    Achievement("project-3", "Портфолио", "Завершите 3 мини-проекта", "briefcase", 150, "projects", 3, "silver"),
    Achievement("level-5", "Уровень 5", "Достигните 5 уровня", "star", 0, "level", 5),
    Achievement("level-10", "Уровень 10", "Достигните 10 уровня", "crown", 0, "level", 10, "gold"),
]
BY_CODE = {a.code: a for a in ACHIEVEMENTS}


async def user_stats(db: AsyncSession, user: User) -> dict[str, int]:
    solved_q = (
        select(Task.difficulty, func.count())
        .join(TaskProgress, TaskProgress.task_id == Task.id)
        .where(TaskProgress.user_id == user.id, TaskProgress.solved_at.is_not(None))
        .group_by(Task.difficulty)
    )
    by_diff = {d: n for d, n in (await db.execute(solved_q)).all()}
    solved_base = select(func.count()).select_from(TaskProgress).where(TaskProgress.user_id == user.id, TaskProgress.solved_at.is_not(None))
    no_hints = (await db.execute(solved_base.where(TaskProgress.hints_used == 0, TaskProgress.revealed.is_(False)))).scalar_one()
    first_try = (await db.execute(solved_base.where(TaskProgress.attempts == 1))).scalar_one()
    languages = (
        await db.execute(
            select(func.count(distinct(TaskProgress.solved_language))).where(
                TaskProgress.user_id == user.id, TaskProgress.solved_at.is_not(None)
            )
        )
    ).scalar_one()
    lessons = (
        await db.execute(
            select(func.count()).select_from(LessonProgress).where(LessonProgress.user_id == user.id, LessonProgress.completed_at.is_not(None))
        )
    ).scalar_one()
    daily = (await db.execute(select(func.count()).select_from(DailyCompletion).where(DailyCompletion.user_id == user.id))).scalar_one()
    projects = (
        await db.execute(
            select(func.count()).select_from(ProjectProgress).where(ProjectProgress.user_id == user.id, ProjectProgress.completed_at.is_not(None))
        )
    ).scalar_one()
    return {
        "solved": sum(by_diff.values()),
        "easy": by_diff.get("easy", 0),
        "medium": by_diff.get("medium", 0),
        "hard": by_diff.get("hard", 0),
        "no_hints": no_hints,
        "first_try": first_try,
        "languages": languages,
        "lessons": lessons,
        "daily": daily,
        "projects": projects,
        "courses": await completed_courses(db, user),
        "streak": user.streak_best,
        "level": level_info(user.xp)["level"],
    }


async def completed_courses(db: AsyncSession, user: User) -> int:
    total_q = select(Lesson.course_id, func.count()).where(Lesson.published.is_(True)).group_by(Lesson.course_id)
    done_q = (
        select(Lesson.course_id, func.count())
        .join(LessonProgress, LessonProgress.lesson_id == Lesson.id)
        .where(LessonProgress.user_id == user.id, LessonProgress.completed_at.is_not(None), Lesson.published.is_(True))
        .group_by(Lesson.course_id)
    )
    total = dict((await db.execute(total_q)).all())
    done = dict((await db.execute(done_q)).all())
    course_ids = set((await db.execute(select(Course.id).where(Course.published.is_(True)))).scalars())
    return sum(1 for cid, n in total.items() if cid in course_ids and n and done.get(cid, 0) >= n)


async def check_achievements(db: AsyncSession, user: User) -> list[dict]:
    """Unlock every achievement whose goal is reached (not committed). Returns the new ones."""
    await db.flush()
    have = set((await db.execute(select(UserAchievement.code).where(UserAchievement.user_id == user.id))).scalars())
    pending = [a for a in ACHIEVEMENTS if a.code not in have]
    if not pending:
        return []
    stats = await user_stats(db, user)
    unlocked: list[dict] = []
    for _ in range(2):  # achievement XP may itself reach a level achievement
        for a in pending:
            if a.code in have or stats.get(a.stat, 0) < a.goal:
                continue
            have.add(a.code)
            db.add(UserAchievement(user_id=user.id, code=a.code))
            await award_xp(db, user, a.xp, "achievement", a.code, f"Достижение «{a.title}»")
            unlocked.append(achievement_out(a, True))
        stats["level"] = level_info(user.xp)["level"]
    return unlocked


def achievement_out(a: Achievement, unlocked: bool, unlocked_at: datetime | None = None, progress: int | None = None) -> dict:
    return {
        "code": a.code,
        "title": a.title,
        "description": a.description,
        "icon": a.icon,
        "xp": a.xp,
        "tier": a.tier,
        "goal": a.goal,
        "progress": min(progress, a.goal) if progress is not None else (a.goal if unlocked else 0),
        "unlocked": unlocked,
        "unlocked_at": unlocked_at.isoformat() if unlocked_at else None,
    }
