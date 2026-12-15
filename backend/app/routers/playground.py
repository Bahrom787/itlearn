from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..config import get_settings
from ..models import User
from ..security import get_current_user, rate_limiter
from ..services import judge

router = APIRouter(prefix="/api/playground", tags=["playground"])


class RunIn(BaseModel):
    language: Literal["python", "javascript", "typescript", "sql", "git", "html", "css", "react"]
    code: str = Field(max_length=100_000)
    stdin: str = Field(default="", max_length=20_000)
    setup: str = Field(default="", max_length=50_000)


@router.post("/run")
async def run(body: RunIn, user: User = Depends(get_current_user)):
    """Free run in the sandbox. HTML/CSS/React are previewed in the browser and need no server run."""
    if body.language in ("html", "css", "react"):
        raise HTTPException(422, "HTML, CSS и React показываются в окне предпросмотра без запуска на сервере")
    rate_limiter.check(f"run:{user.id}", get_settings().max_runs_per_minute, message="Слишком много запусков подряд, подождите минуту")
    try:
        return await judge.execute(judge.build_run_job(body.language, body.stdin, body.setup), body.code)
    except judge.JudgeUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
