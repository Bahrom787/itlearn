"""End-to-end check of a running stack through the public /api proxy (stdlib only).

    E2E_BASE=http://localhost:3000/api E2E_ADMIN=admin@example.com python scripts/e2e_api.py

E2E_ADMIN must be listed in ADMIN_EMAILS: the admin account reads reference solutions to submit them.
The script registers two throwaway accounts and solves one task per language in the real sandbox.
"""

import http.cookiejar
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("E2E_BASE", "http://localhost:3000/api").rstrip("/")
ADMIN = os.environ.get("E2E_ADMIN", "admin@example.com")
STAMP = str(int(time.time()))


class Client:
    def __init__(self) -> None:
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def call(self, method: str, path: str, body=None, ok=(200, 201, 204)):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(BASE + path, data=data, method=method, headers={"content-type": "application/json"})
        try:
            with self.opener.open(req, timeout=180) as r:
                status, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, raw = e.code, e.read()
        payload = json.loads(raw) if raw and raw[:1] in (b"{", b"[") else raw.decode(errors="replace")
        if status not in ok:
            raise SystemExit(f"FAIL {method} {path}: {status} {str(payload)[:300]}")
        return payload


def check(name: str, cond: bool, extra: str = "") -> None:
    print(("ok   " if cond else "FAIL ") + name + (f"  ({extra})" if extra else ""))
    if not cond:
        sys.exit(1)


def main() -> None:
    admin, user = Client(), Client()
    pw = "e2e-password-123"
    r = admin.call("POST", "/auth/login", {"email": ADMIN, "password": pw}, ok=(200, 401))
    if not isinstance(r, dict) or "role" not in r:
        admin.call("POST", "/auth/register", {"email": ADMIN, "password": pw, "name": "Админ"})
    check("admin account", admin.call("GET", "/auth/me")["role"] == "admin")
    me = user.call("POST", "/auth/register", {"email": f"e2e-{STAMP}@example.com", "password": pw, "name": "Ученик E2E"})
    check("register learner", me["onboarded"] is False)
    paths = user.call("GET", "/paths")
    user.call("PATCH", "/auth/me", {"skill_level": "beginner", "path_slug": paths[0]["slug"], "preferred_language": "python", "onboarded": True})

    courses = user.call("GET", "/courses")
    check("9 courses", len(courses) == 9, ", ".join(c["slug"] for c in courses))
    system = admin.call("GET", "/admin/system")
    check("sandbox reachable", json.dumps(system).find('"ok": true') >= 0 or json.dumps(system).find('"ok":true') >= 0, json.dumps(system)[:200])

    solved = 0
    for c in courses:
        detail = user.call("GET", f"/courses/{c['slug']}")
        lessons = [lesson for m in detail["modules"] for lesson in m["lessons"]]
        lesson = next((x for x in lessons if x.get("has_task") or x.get("task_slug")), None)
        if lesson is None:
            continue
        page = user.call("GET", f"/courses/{c['slug']}/lessons/{lesson['slug']}")
        slug = (page.get("task") or {}).get("slug") or page.get("task_slug")
        task = admin.call("GET", f"/admin/tasks/{slug}")["problem"]
        t0 = time.time()
        wrong = user.call("POST", f"/tasks/{slug}/submit", {"code": task["starter"], "language": task["language"]})
        res = user.call("POST", f"/tasks/{slug}/submit", {"code": task["solution"], "language": task["language"]})
        check(f"{c['slug']}: {slug} ({task['language']})", wrong["status"] != "passed" and res["status"] == "passed",
              f"{res['passed']}/{res['total']} tests, {time.time() - t0:.1f}s")
        solved += 1

    dash = user.call("GET", "/dashboard")
    check("XP awarded", dash["user"]["xp"] > 0, f"{dash['user']['xp']} XP, level {dash['user']['level']['level']}")
    check("daily challenge", bool((user.call("GET", "/daily").get("today") or {}).get("task")))
    probs = user.call("GET", "/problems")
    check("problem set", probs["total"] >= 40, f"{probs['total']} problems")
    check("projects", len(user.call("GET", "/projects")) == 5)
    check("interview tracks", len(user.call("GET", "/interview")) == 4)
    check("roadmap", bool(user.call("GET", "/roadmap").get("graph") or user.call("GET", "/roadmap")))
    check("achievements", any(a.get("unlocked") for a in user.call("GET", "/achievements")["items"]))
    probe = "import socket\ntry:\n    socket.create_connection(('1.1.1.1', 80), 2)\n    print('NET')\nexcept OSError:\n    print('offline')\n"
    run = user.call("POST", "/playground/run", {"language": "python", "code": probe})
    check("playground has no network", "offline" in run.get("stdout", ""), run.get("stdout", "")[:80])
    print(f"\nall checks passed, {solved} lesson tasks solved in the sandbox")


if __name__ == "__main__":
    main()
