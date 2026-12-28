"""ITLearn sandbox runner: runs one judge job per fresh, resource-limited Docker container.

Only the backend talks to this service (shared bearer token, internal Docker network).
The runner has no Docker socket: it reaches Docker through sandbox-guard (guard/guard.py),
which forwards only the calls below and only with these locked-down settings.
It runs exactly one fixed command, ``python3 /opt/judge/judge.py`` — callers can pass files,
never commands. Each job:
  * gets a new container from SANDBOX_IMAGE and a new in-memory volume of fixed size for /workspace;
  * runs as uid 65534 with all capabilities dropped and no-new-privileges;
  * has no network, a read-only root filesystem (only /workspace and a small /tmp are writable),
    memory/CPU/PID/file-size/open-file limits, and its output is not logged on the host disk;
  * is killed on timeout or when its output exceeds the limit;
  * is removed together with its volume afterwards.
"""

import asyncio
import io
import os
import secrets
import tarfile
import threading
import time

import docker
from docker.errors import APIError, ImageNotFound, NotFound
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

TOKEN = os.environ.get("SANDBOX_TOKEN", "")
if len(TOKEN) < 16 or TOKEN.startswith("change-me"):
    # No default: a guessable token would let anyone on the network run jobs here.
    raise SystemExit("SANDBOX_TOKEN must be a random value of at least 16 characters (openssl rand -hex 32)")
IMAGE = os.environ.get("SANDBOX_IMAGE", "itlearn-sandbox:latest")
MEMORY = os.environ.get("SANDBOX_MEMORY", "512m")
CPUS = float(os.environ.get("SANDBOX_CPUS", "1"))
PIDS = int(os.environ.get("SANDBOX_PIDS", "128"))
MAX_OUTPUT = int(os.environ.get("SANDBOX_MAX_OUTPUT", str(2 * 1024 * 1024)))
MAX_FILE_SIZE = int(os.environ.get("SANDBOX_MAX_FILE_SIZE", str(16 * 1024 * 1024)))
MAX_CONCURRENT = int(os.environ.get("SANDBOX_MAX_CONCURRENT", "4"))
RUNTIME = os.environ.get("SANDBOX_RUNTIME", "")  # e.g. "runsc" for gVisor
WORKSPACE_SIZE = os.environ.get("SANDBOX_WORKSPACE_SIZE", "64m")
# "untrusted": code written by strangers. Then the shared host kernel is not enough of a wall.
PROFILE = os.environ.get("SANDBOX_PROFILE", "trusted")
STRONG_RUNTIMES = ("runsc",)
if PROFILE not in ("trusted", "untrusted"):
    raise SystemExit("SANDBOX_PROFILE must be trusted or untrusted")
if PROFILE == "untrusted" and RUNTIME not in STRONG_RUNTIMES:
    raise SystemExit("SANDBOX_PROFILE=untrusted needs SANDBOX_RUNTIME=runsc (gVisor), see docs/UNTRUSTED_CODE_DEPLOYMENT.md")
# The workspace lives in memory only while the container runs, so the container starts first,
# waits for this marker (the last file of the archive) and only then becomes the judge.
MARKER = ".sandbox-ready"
GATE = f'while [ ! -e "/workspace/{MARKER}" ]; do sleep 0.05; done; rm -f "/workspace/{MARKER}"; '
# The guard compares this list with GUARD_FIXED_CMD in docker-compose.yml, character by character.
COMMAND = ["sh", "-c", GATE + "exec python3 /opt/judge/judge.py"]
UID = 65534


def volume_options() -> dict[str, str]:
    """Must match Policy.volume_options() in guard/guard.py: the guard refuses anything else."""
    size = docker.utils.parse_bytes(WORKSPACE_SIZE)
    return {
        "type": "tmpfs",
        "device": "tmpfs",
        "o": f"size={size},nr_inodes=50000,uid=65534,gid=65534,mode=0755,nosuid,nodev",
    }


app = FastAPI(title="ITLearn sandbox runner")
_slots = asyncio.Semaphore(MAX_CONCURRENT)
_client: docker.DockerClient | None = None


def client() -> docker.DockerClient:
    global _client
    if _client is None:
        _client = docker.from_env()
    return _client


class JobFile(BaseModel):
    path: str = Field(min_length=1, max_length=200, pattern=r"^[A-Za-z0-9_.-]+$")
    content: str = Field(default="", max_length=2_000_000)


class Job(BaseModel):
    files: list[JobFile] = Field(min_length=1, max_length=10)
    timeout: int = Field(default=30, ge=1, le=120)


def build_archive(files: list[JobFile]) -> bytes:
    """Tar (extracted into /workspace) with every file owned by the sandbox user."""
    buf = io.BytesIO()
    now = time.time()
    with tarfile.open(fileobj=buf, mode="w") as tar:
        for f in files:
            if f.path.startswith("."):
                continue
            data = f.content.encode("utf-8")
            info = tarfile.TarInfo(f.path)
            info.size = len(data)
            info.mode = 0o644
            info.uid = info.gid = UID
            info.mtime = now
            tar.addfile(info, io.BytesIO(data))
        tar.addfile(tarfile.TarInfo(MARKER))  # last: the other files are in place when it appears
    return buf.getvalue()


def run_blocking(job: Job) -> dict:
    c = client()
    volume = container = None
    started = time.monotonic()
    try:
        volume = c.volumes.create(driver="local", driver_opts=volume_options(), labels={"itlearn-sandbox": "1"})
        kwargs = dict(
            image=IMAGE,
            command=COMMAND,
            working_dir="/workspace",
            user=f"{UID}:{UID}",
            network_mode="none",
            mem_limit=MEMORY,
            memswap_limit=MEMORY,
            nano_cpus=int(CPUS * 1e9),
            pids_limit=PIDS,
            cap_drop=["ALL"],
            security_opt=["no-new-privileges"],
            read_only=True,
            tmpfs={"/tmp": "rw,nosuid,nodev,size=128m"},
            ulimits=[
                docker.types.Ulimit(name="fsize", soft=MAX_FILE_SIZE, hard=MAX_FILE_SIZE),
                docker.types.Ulimit(name="nofile", soft=256, hard=256),
            ],
            volumes={volume.name: {"bind": "/workspace", "mode": "rw"}},
            environment={"HOME": "/tmp"},
            labels={"itlearn-sandbox": "1"},
            log_config=docker.types.LogConfig(type="none"),
            detach=True,
        )
        if RUNTIME:
            kwargs["runtime"] = RUNTIME
        container = c.containers.create(**kwargs)
        stream = c.api.attach(container.id, stream=True, logs=False, demux=True)
        container.start()
        if not container.put_archive("/workspace", build_archive(job.files)):
            raise RuntimeError("could not copy the job into the sandbox")

        timed_out = threading.Event()
        done = threading.Event()

        def watchdog() -> None:
            if not done.wait(job.timeout):
                timed_out.set()
                try:
                    container.kill()
                except (APIError, NotFound):
                    pass

        threading.Thread(target=watchdog, daemon=True).start()

        out, err, total, truncated = [], [], 0, False
        for o, e in stream:
            total += len(o or b"") + len(e or b"")
            if total > MAX_OUTPUT:
                truncated = True
                try:
                    container.kill()
                except (APIError, NotFound):
                    pass
                break
            if o:
                out.append(o)
            if e:
                err.append(e)
        result = container.wait(timeout=15)
        done.set()
        container.reload()
        return {
            "stdout": b"".join(out).decode("utf-8", "replace"),
            "stderr": b"".join(err).decode("utf-8", "replace")[-20000:],
            "exit_code": result.get("StatusCode"),
            "timed_out": timed_out.is_set(),
            "oom_killed": bool(container.attrs.get("State", {}).get("OOMKilled")),
            "output_truncated": truncated,
            "duration_ms": int((time.monotonic() - started) * 1000),
        }
    except ImageNotFound:
        return {"error": f"Образ песочницы {IMAGE} не найден. Соберите его: docker compose build sandbox-image"}
    except Exception as exc:  # noqa: BLE001
        return {"error": f"Ошибка песочницы: {type(exc).__name__}: {exc}"[:500]}
    finally:
        if container is not None:
            try:
                container.remove(force=True)
            except (APIError, NotFound):
                pass
        if volume is not None:
            try:
                volume.remove(force=True)
            except (APIError, NotFound):
                pass


def check_token(authorization: str | None) -> None:
    if not authorization or not secrets.compare_digest(authorization, f"Bearer {TOKEN}"):
        raise HTTPException(401, "unauthorized")


@app.get("/health")
async def health():
    try:
        await asyncio.to_thread(client().ping)
        try:
            await asyncio.to_thread(client().images.get, IMAGE)
            image_ok = True
        except ImageNotFound:
            image_ok = False
        return {"ok": image_ok, "docker": True, "image": IMAGE, "image_present": image_ok}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "docker": False, "error": type(exc).__name__}


@app.get("/limits")
async def limits(authorization: str | None = Header(default=None)):
    check_token(authorization)
    return {"memory": MEMORY, "cpus": CPUS, "pids": PIDS, "network": "none", "runtime": RUNTIME or "runc",
            "max_concurrent": MAX_CONCURRENT, "profile": PROFILE, "workspace": WORKSPACE_SIZE}


@app.post("/run")
async def run(job: Job, authorization: str | None = Header(default=None)):
    check_token(authorization)
    async with _slots:
        return await asyncio.to_thread(run_blocking, job)
