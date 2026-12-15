from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import get_settings
from ..db import get_db
from ..models import LearningPath, User
from ..security import clear_session_cookie, get_current_user, hash_password, rate_limiter, set_session_cookie, verify_password
from ..serializers import user_out

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    name: str = Field(default="", max_length=120)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class ProfileIn(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    skill_level: Literal["beginner", "intermediate", "advanced"] | None = None
    goal: str | None = Field(default=None, max_length=300)
    path_slug: str | None = Field(default=None, max_length=80)
    preferred_language: Literal["python", "javascript", "typescript", "react", "html", "css", "sql", "git"] | None = None
    daily_goal_xp: int | None = Field(default=None, ge=10, le=1000)
    onboarded: bool | None = None


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=200)


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")


@router.post("/register", status_code=201)
async def register(body: RegisterIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    s = get_settings()
    rate_limiter.check(f"register:{_client_ip(request)}", 10, 3600, "Слишком много регистраций, попробуйте позже")
    email = body.email.lower()
    is_admin = email in s.admin_emails
    if not s.allow_registration and not is_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Регистрация закрыта администратором")
    if (await db.execute(select(User).where(func.lower(User.email) == email))).scalar_one_or_none():
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким email уже существует")
    user = User(email=email, name=body.name.strip() or email.split("@")[0], password_hash=hash_password(body.password), role="admin" if is_admin else "student")
    db.add(user)
    await db.commit()
    await db.refresh(user)
    set_session_cookie(response, user.id)
    return user_out(user)


@router.post("/login")
async def login(body: LoginIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    rate_limiter.check(f"login:{_client_ip(request)}", 20, 300, "Слишком много попыток входа, подождите несколько минут")
    user = (await db.execute(select(User).where(func.lower(User.email) == body.email.lower()))).scalar_one_or_none()
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверный email или пароль")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Аккаунт отключён администратором")
    if user.email in get_settings().admin_emails and user.role != "admin":
        user.role = "admin"
        await db.commit()
    set_session_cookie(response, user.id)
    return user_out(user)


@router.post("/logout")
async def logout(response: Response):
    clear_session_cookie(response)
    return {"ok": True}


@router.get("/me")
async def me(user: User = Depends(get_current_user)):
    return user_out(user)


@router.patch("/me")
async def update_me(body: ProfileIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    data = body.model_dump(exclude_unset=True)
    if "name" in data:
        name = (data.pop("name") or "").strip()
        if not name:
            raise HTTPException(422, "Имя не может быть пустым")
        user.name = name
    if data.get("path_slug"):
        if (await db.execute(select(LearningPath).where(LearningPath.slug == data["path_slug"]))).scalar_one_or_none() is None:
            raise HTTPException(422, "Такого пути обучения нет")
    for key, value in data.items():
        if value is None and key not in ("path_slug",):
            continue
        if key == "goal":
            value = value.strip()
        setattr(user, key, value)
    await db.commit()
    await db.refresh(user)
    return user_out(user)


@router.post("/change-password")
async def change_password(body: ChangePasswordIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    rate_limiter.check(f"pwd:{user.id}", 10, 300)
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Текущий пароль указан неверно")
    user.password_hash = hash_password(body.new_password)
    await db.commit()
    return {"ok": True}
