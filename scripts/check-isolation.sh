#!/bin/sh
# Checks the untrusted-code profile on this host, against the running stack:
#   sh scripts/check-isolation.sh
# Run it after every update of Docker, gVisor or the host kernel. Exit code 0 = all checks passed.
set -eu
cd "$(dirname "$0")/.."
compose="docker compose -f docker-compose.yml -f docker-compose.untrusted.yml"
fail() { echo "НЕ ПРОЙДЕНО: $1" >&2; exit 1; }
ok() { echo "ok: $1"; }

docker info --format '{{json .Runtimes}}' | grep -q '"runsc"' || fail "runsc не подключён к Docker (runsc install, перезагрузка Docker)"
ok "Docker знает runtime runsc"

$compose exec -T sandbox sh -c 'test ! -e /var/run/docker.sock' || fail "у runner есть Docker-сокет"
ok "у runner нет Docker-сокета"

$compose exec -T sandbox python - <<'PY' || fail "запуск через runner"
import json, os, urllib.request
import docker

token = {"Authorization": "Bearer " + os.environ["SANDBOX_TOKEN"], "Content-Type": "application/json"}

def call(path, body=None):
    data = None if body is None else json.dumps(body).encode()
    return urllib.request.urlopen(urllib.request.Request("http://localhost:8100" + path, data=data, headers=token)).read().decode()

limits = json.loads(call("/limits"))
assert limits["profile"] == "untrusted" and limits["runtime"] == "runsc", limits
print("ok: runner работает в профиле untrusted с runsc")

code = "print(open('/proc/version').read())"
spec = {"language": "python", "kind": "run", "stdin": "", "setup": "", "timeout": 10, "nonce": "check"}
job = {"files": [{"path": "solution.py", "content": code}, {"path": "spec.json", "content": json.dumps(spec)}], "timeout": 30}
data = json.loads(call("/run", job))
host = open("/proc/version").read().strip()
assert "gvisor" in data["stdout"].lower() and host not in data["stdout"], data
print("ok: код видит ядро gVisor, а не ядро хоста")

client = docker.from_env()
try:
    client.containers.create(os.environ["SANDBOX_IMAGE"], ["id"], runtime="runc")
except docker.errors.APIError as exc:
    assert "sandbox-guard" in str(exc), exc
    print("ok: guard отклоняет контейнер без gVisor")
else:
    raise SystemExit("guard пропустил контейнер без gVisor")
PY

left=$(docker ps -aq --filter label=itlearn-sandbox=1 | wc -l)
[ "$left" -eq 0 ] || fail "остались контейнеры песочницы: $left"
ok "после запуска контейнеров не осталось"
echo "Все проверки пройдены."
