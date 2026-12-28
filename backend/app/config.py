from functools import lru_cache
from typing import Annotated

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Server configuration. Secrets (JWT, OpenRouter key, sandbox token) live only on the server."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "ITLearn"
    environment: str = "development"  # development | production | test
    # Day boundary for streaks, daily challenges and XP charts.
    timezone: str = "Asia/Tashkent"

    database_url: str = "postgresql+asyncpg://itlearn:itlearn@localhost:5432/itlearn"

    # Auth
    jwt_secret: str = Field(default="change-me-in-production-please-32+chars")
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7
    cookie_name: str = "itlearn_session"
    cookie_secure: bool = False
    allow_registration: bool = True
    # Accounts registering or logging in with these emails become admins.
    admin_emails: Annotated[list[str], NoDecode] = []
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]

    # Code execution. SANDBOX_URL points to the runner service (sandbox/runner.py).
    sandbox_url: str = "http://localhost:8100"
    sandbox_token: str = "change-me-sandbox-token"
    sandbox_timeout: int = 60
    # Address the web port is published on (docker-compose passes APP_BIND here).
    app_bind: str = "127.0.0.1"
    # The app is open to other people, but every one of them is trusted (family, own class).
    sandbox_trust_users: bool = False
    # Development only: run the judge as a local process WITHOUT isolation (never in production).
    judge_local: bool = False
    judge_path: str = ""  # defaults to ../sandbox/judge/judge.py
    max_runs_per_minute: int = 20

    # OpenRouter (https://openrouter.ai). The key never leaves the server.
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_model: str = "openai/gpt-4.1-mini"
    openrouter_site_url: str = "http://localhost:3000"
    # Where AI answers come from: openrouter, lmstudio, magnitude, ollama or another kind known to ai_core.
    ai_provider: str = "openrouter"
    ai_base_url: str = ""  # empty: the usual address of that program
    ai_model: str = ""  # empty: the model that is loaded in the local program
    ai_api_key: str = ""  # not for OpenRouter, which has its own
    ai_local_host: str = "127.0.0.1"  # docker-compose sets host.docker.internal
    ai_daily_tokens_per_user: int = 0  # paid services only; 0: no limit
    ai_request_timeout: float = 120.0
    ai_rate_limit_per_minute: int = 20

    # Load content/**/*.yaml into the database on startup (new slugs only).
    seed_on_startup: bool = True

    @field_validator("cors_origins", "admin_emails", mode="before")
    @classmethod
    def _split_list(cls, value):
        if isinstance(value, str):
            value = value.strip()
            if value.startswith("["):
                import json

                return json.loads(value)
            return [v.strip() for v in value.split(",") if v.strip()]
        return value

    @field_validator("admin_emails")
    @classmethod
    def _lower(cls, value: list[str]) -> list[str]:
        return [v.lower() for v in value]

    @model_validator(mode="after")
    def _refuse_weak_secrets_in_production(self):
        if self.environment == "production":
            if len(self.jwt_secret) < 32 or self.jwt_secret.startswith("change-me"):
                raise ValueError("JWT_SECRET must be a random value of at least 32 characters in production")
            if self.sandbox_token.startswith("change-me") or len(self.sandbox_token) < 16:
                raise ValueError("SANDBOX_TOKEN must be a random value of at least 16 characters in production")
            if self.judge_local:
                raise ValueError("JUDGE_LOCAL runs learner code without isolation and is not allowed in production")
        return self

    @property
    def needs_strong_isolation(self) -> bool:
        """True when strangers may reach the app: it listens beyond this computer or is served
        over HTTPS. Then learner code runs only in the untrusted sandbox profile."""
        if self.sandbox_trust_users:
            return False
        return self.app_bind not in ("localhost", "127.0.0.1", "::1") or self.cookie_secure


@lru_cache
def get_settings() -> Settings:
    return Settings()
