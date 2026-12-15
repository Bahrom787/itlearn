from datetime import date, datetime

from .models import User
from .services.gamification import level_info


def iso(value: datetime | date | None) -> str | None:
    return value.isoformat() if value else None


def user_out(user: User) -> dict:
    return {
        "id": str(user.id),
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "skill_level": user.skill_level,
        "goal": user.goal,
        "path_slug": user.path_slug,
        "preferred_language": user.preferred_language,
        "daily_goal_xp": user.daily_goal_xp,
        "onboarded": user.onboarded,
        "xp": user.xp,
        "level": level_info(user.xp),
        "streak": {"current": user.streak_current, "best": user.streak_best, "last_active": iso(user.last_active_date)},
        "created_at": iso(user.created_at),
    }
