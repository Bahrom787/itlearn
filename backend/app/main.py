import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .db import SessionLocal
from .routers import admin, auth, learn, playground, practice, progress, roadmap, tasks, tutor

log = logging.getLogger("itlearn")


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    if s.seed_on_startup:
        from .services.seed import seed

        async with SessionLocal() as db:
            result = await seed(db)
            if result["created"] or result["updated"]:
                log.info("content: %s created, %s updated", result["created"], result["updated"])
    yield


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(
        title="ITLearn API",
        version="1.0.0",
        lifespan=lifespan,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
    for module in (auth, learn, tasks, progress, practice, roadmap, tutor, playground, admin):
        app.include_router(module.router)

    @app.get("/api/health", tags=["meta"])
    async def health():
        return {"status": "ok"}

    return app


app = create_app()
