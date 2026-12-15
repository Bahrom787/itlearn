import os
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://itlearn:itlearn@localhost:5432/itlearn_test")
os.environ["ENVIRONMENT"] = "test"
os.environ.setdefault("JWT_SECRET", "test-secret-test-secret-test-secret-123")
os.environ["OPENROUTER_API_KEY"] = "sk-test"
os.environ["ADMIN_EMAILS"] = "admin@example.com"
os.environ["SEED_ON_STARTUP"] = "false"
# Tests run the real judge as a local process (no Docker); production uses the isolated sandbox.
os.environ["JUDGE_LOCAL"] = "true"

import httpx  # noqa: E402
import pytest  # noqa: E402

from app import models  # noqa: E402,F401
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.security import rate_limiter  # noqa: E402
from app.services import ai  # noqa: E402
from app.services.content_files import load_bundle  # noqa: E402
from app.services.seed import seed  # noqa: E402

from .fake_openrouter import FakeOpenRouter  # noqa: E402

TEST_CONTENT = Path(__file__).parent / "content"


@pytest.fixture(autouse=True)
async def fresh_db():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    rate_limiter.reset()
    yield


@pytest.fixture(autouse=True)
def fake_ai():
    fake = FakeOpenRouter()
    ai.set_transport(fake.transport())
    yield fake
    ai.set_transport(None)


@pytest.fixture
async def content():
    async with SessionLocal() as db:
        return await seed(db, load_bundle(TEST_CONTENT))


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", timeout=60)


@pytest.fixture
async def anon():
    async with _client() as c:
        yield c


@pytest.fixture
async def client():
    async with _client() as c:
        r = await c.post("/api/auth/register", json={"email": "ada@example.com", "password": "password123", "name": "Ада"})
        assert r.status_code == 201, r.text
        yield c


@pytest.fixture
async def other():
    async with _client() as c:
        r = await c.post("/api/auth/register", json={"email": "bob@example.com", "password": "password123", "name": "Боб"})
        assert r.status_code == 201, r.text
        yield c


@pytest.fixture
async def admin():
    async with _client() as c:
        r = await c.post("/api/auth/register", json={"email": "admin@example.com", "password": "password123", "name": "Админ"})
        assert r.status_code == 201, r.text
        assert r.json()["role"] == "admin"
        yield c


def parse_sse(text: str) -> list[tuple[str, dict]]:
    import json

    out = []
    for block in text.strip().split("\n\n"):
        event, data = "message", ""
        for line in block.splitlines():
            if line.startswith("event:"):
                event = line[6:].strip()
            elif line.startswith("data:"):
                data += line[5:].strip()
        if data:
            out.append((event, json.loads(data)))
    return out
