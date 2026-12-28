"""End to end against a real Docker daemon: runner -> sandbox-guard -> Docker.

Runs only when SANDBOX_E2E_IMAGE names an image on the local daemon that has /bin/sh and a
/workspace owned by 65534 (CI uses itlearn-sandbox:latest):

    SANDBOX_E2E_IMAGE=itlearn-sandbox:latest pytest tests/test_guard_e2e.py

The judge itself needs the real image; to probe the container from inside, these tests swap
the runner's fixed command for `sh probe.sh` and give the guard the same fixed command, so
the guard still refuses every other command. CI also runs a real judge job through Compose.
"""

import asyncio
import os
import sys
import threading
from pathlib import Path

import pytest

IMAGE = os.environ.get("SANDBOX_E2E_IMAGE", "")
SOCKET = os.environ.get("SANDBOX_E2E_SOCKET", "/var/run/docker.sock")
pytestmark = pytest.mark.skipif(not IMAGE or not os.path.exists(SOCKET), reason="needs SANDBOX_E2E_IMAGE and a Docker daemon")

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "guard"))
sys.path.insert(0, str(HERE))
LABEL = "itlearn-sandbox"
PROBE = ["sh", "probe.sh"]
TOKEN = "t" * 32


@pytest.fixture(scope="module")
def guard_url():
    import guard

    policy = guard.Policy(image=IMAGE, label=LABEL, max_memory=512 << 20, max_pids=256, max_containers=4, fixed_cmd=PROBE)
    loop = asyncio.new_event_loop()
    started = threading.Event()
    box = {"policy": policy}

    def run():
        asyncio.set_event_loop(loop)
        server = loop.run_until_complete(guard.serve(policy, SOCKET, "127.0.0.1", 0))
        box["port"] = server.sockets[0].getsockname()[1]
        started.set()
        loop.run_forever()

    threading.Thread(target=run, daemon=True).start()
    started.wait(10)
    yield f"tcp://127.0.0.1:{box['port']}", policy
    loop.call_soon_threadsafe(loop.stop)


@pytest.fixture(scope="module")
def runner(guard_url):
    os.environ.update({
        "DOCKER_HOST": guard_url[0], "SANDBOX_TOKEN": TOKEN, "SANDBOX_IMAGE": IMAGE,
        "SANDBOX_MEMORY": "128m", "SANDBOX_PIDS": "64", "SANDBOX_MAX_OUTPUT": "65536",
    })
    import runner as r
    from fastapi.testclient import TestClient

    r.COMMAND = PROBE
    return TestClient(r.app)


def probe(client, script, timeout=20):
    r = client.post("/run", headers={"Authorization": f"Bearer {TOKEN}"},
                    json={"files": [{"path": "probe.sh", "content": script}], "timeout": timeout})
    assert r.status_code == 200
    data = r.json()
    assert "error" not in data, data
    return data


def test_health(runner):
    assert runner.get("/health").json()["image_present"] is True


def test_no_token_no_run(runner):
    assert runner.post("/run", json={"files": [{"path": "a.py", "content": ""}]}).status_code == 401


def test_inside_the_sandbox(runner):
    data = probe(runner, "id -u; touch /etc/x 2>/dev/null; echo root_rw=$?; grep CapEff /proc/self/status; ls /sys/class/net")
    out = data["stdout"]
    assert data["exit_code"] == 0, data
    assert "65534" in out and "root_rw=1" in out and "0000000000000000" in out
    assert out.split()[-1] == "lo"  # no network interface but loopback


def test_limits(runner):
    assert probe(runner, "sleep 30", timeout=2)["timed_out"] is True
    data = probe(runner, "i=0; while [ $i -lt 200 ]; do sleep 5 & i=$((i+1)); done")
    assert "fork" in data["stderr"].lower() or "resource temporarily unavailable" in data["stderr"].lower(), data
    assert probe(runner, "yes | head -c 1000000")["output_truncated"] is True


def test_cleanup(runner, guard_url):
    probe(runner, "echo bye")
    assert not guard_url[1].containers and not guard_url[1].volumes


def test_other_commands_refused(guard_url):
    import docker
    from docker.errors import APIError

    c = docker.DockerClient(base_url=guard_url[0], version="1.43")
    vol = c.volumes.create(labels={LABEL: "1"})
    try:
        common = dict(user="65534:65534", working_dir="/workspace", network_mode="none", mem_limit="128m",
                      memswap_limit="128m", nano_cpus=int(1e9), pids_limit=64, cap_drop=["ALL"],
                      security_opt=["no-new-privileges"], read_only=True, tmpfs={"/tmp": "rw,nosuid,nodev,size=16m"},
                      ulimits=[docker.types.Ulimit(name="fsize", soft=1 << 20, hard=1 << 20),
                               docker.types.Ulimit(name="nofile", soft=64, hard=64)],
                      volumes={vol.name: {"bind": "/workspace", "mode": "rw"}}, labels={LABEL: "1"})
        with pytest.raises(APIError, match="fixed command"):
            c.containers.create(IMAGE, ["sh", "-c", "id"], **common)
        with pytest.raises(APIError, match="sandbox-guard"):
            c.containers.create(IMAGE, PROBE, privileged=True, **common)
        with pytest.raises(APIError, match="sandbox-guard"):
            c.containers.list()
    finally:
        vol.remove(force=True)
