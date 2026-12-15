#!/usr/bin/env python3
"""ITLearn judge. Runs inside a fresh sandbox container (see sandbox/runner.py).

The backend puts two files into the working directory:
  * the learner's code (``solution.py``, ``solution.js`` ...);
  * ``spec.json``: the job (language, mode, test cases with expected values, a random nonce).

This parent process reads ``spec.json`` and deletes it *before* any learner code starts, so the
learner's code can never read expected answers. Learner code runs in child processes
(``py_child.py`` / ``js_child.cjs``) that only receive test *inputs* and report return values
through a private pipe; the parent compares them with the expected values.

The final line printed to stdout is ``@@ITLEARN@@<nonce> {json}``. The backend accepts only the
line carrying the nonce it generated, so text printed by learner code cannot fake a verdict.

The judge also runs on a developer machine (``python -m app.cli validate-content --run``); then
``JUDGE_NODE_MODULES`` points to ``sandbox/judge/node_modules``.
"""

from __future__ import annotations

import json
import math
import os
import re
import select
import shutil
import signal
import sqlite3
import subprocess
import sys
import tempfile
import time
from typing import Any

MARK = "@@ITLEARN@@"
HERE = os.path.dirname(os.path.abspath(__file__))
NODE_MODULES = os.environ.get("JUDGE_NODE_MODULES", os.path.join(HERE, "node_modules"))
NODE = shutil.which("node") or "node"
PYTHON = sys.executable or "python3"
MAX_TEXT = 4000
MAX_STDOUT = 20000

FILENAMES = {
    "python": "solution.py",
    "javascript": "solution.js",
    "typescript": "solution.ts",
    "react": "solution.jsx",
    "html": "index.html",
    "css": "style.css",
    "sql": "solution.sql",
    "git": "solution.sh",
}


# --------------------------------------------------------------------------- helpers


def clip(text: str | None, limit: int = MAX_TEXT) -> str:
    if not text:
        return ""
    return text if len(text) <= limit else text[:limit] + f"\n… (обрезано, всего {len(text)} символов)"


def show(value: Any) -> str:
    """Human-readable representation of a JSON value for the test report."""
    try:
        text = json.dumps(value, ensure_ascii=False)
    except (TypeError, ValueError):
        text = repr(value)
    return clip(text, 600)


def is_number(x: Any) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def canon(value: Any, deep: bool) -> Any:
    """Order-insensitive canonical form (lists sorted by their JSON text)."""
    if isinstance(value, list):
        items = [canon(v, deep) if deep else v for v in value]
        return sorted(items, key=lambda v: json.dumps(v, sort_keys=True, ensure_ascii=False))
    if isinstance(value, dict) and deep:
        return {k: canon(v, deep) for k, v in value.items()}
    return value


def equal(actual: Any, expected: Any, tol: float = 1e-6) -> bool:
    if isinstance(expected, bool) or isinstance(actual, bool):
        return isinstance(actual, bool) and isinstance(expected, bool) and actual == expected
    if is_number(expected) and is_number(actual):
        if isinstance(expected, int) and isinstance(actual, int):
            return actual == expected
        return math.isclose(actual, expected, rel_tol=1e-9, abs_tol=tol)
    if isinstance(expected, list) and isinstance(actual, list):
        return len(actual) == len(expected) and all(equal(a, e, tol) for a, e in zip(actual, expected, strict=True))
    if isinstance(expected, dict) and isinstance(actual, dict):
        return actual.keys() == expected.keys() and all(equal(actual[k], expected[k], tol) for k in expected)
    return actual == expected


def compare(actual: Any, expected: Any, how: str, tol: float) -> bool:
    if how == "unordered":
        if isinstance(actual, list) and isinstance(expected, list):
            return equal(canon(actual, False), canon(expected, False), tol)
    elif how == "unordered_deep":
        return equal(canon(actual, True), canon(expected, True), tol)
    elif how == "text":
        return norm_text(str(actual)) == norm_text(str(expected))
    return equal(actual, expected, tol)


def norm_text(text: str) -> str:
    lines = [line.rstrip() for line in text.replace("\r\n", "\n").split("\n")]
    while lines and not lines[-1]:
        lines.pop()
    return "\n".join(lines)


def eval_expr(expr: str) -> Any:
    """Author-written Python expression that builds a large input (trusted content, parent only)."""
    env = {"range": range, "list": list, "len": len, "sum": sum, "min": min, "max": max, "str": str, "int": int,
           "sorted": sorted, "reversed": reversed, "abs": abs, "dict": dict, "zip": zip, "enumerate": enumerate}
    return eval(expr, {"__builtins__": {}}, env)  # noqa: S307 - content authors only


def case_args(case: dict) -> list:
    if "args_expr" in case:
        return list(eval_expr(case["args_expr"]))
    return list(case.get("args", []))


def case_expected(case: dict) -> Any:
    if "expected_expr" in case:
        return eval_expr(case["expected_expr"])
    return case.get("expected")


def kill_group(proc: subprocess.Popen) -> None:
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass
    try:
        proc.kill()
    except ProcessLookupError:
        pass
    try:
        proc.wait(timeout=2)
    except subprocess.TimeoutExpired:
        pass


def child_env(extra: dict | None = None) -> dict:
    env = {
        "PATH": "/usr/local/bin:/usr/bin:/bin",
        "HOME": os.environ.get("HOME", "/tmp"),
        "LANG": "C.UTF-8",
        "PYTHONIOENCODING": "utf-8",
        "PYTHONDONTWRITEBYTECODE": "1",
        "NODE_PATH": NODE_MODULES,
        "NODE_NO_WARNINGS": "1",
    }
    if extra:
        env.update(extra)
    return env


def run_process(cmd: list[str], *, stdin: str = "", timeout: float, cwd: str, env: dict | None = None) -> dict:
    """Run a process in its own session; returns stdout/stderr/exit/timed_out/ms."""
    started = time.perf_counter()
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        proc = subprocess.Popen(
            cmd, cwd=cwd, stdin=subprocess.PIPE, stdout=out, stderr=err, env=env or child_env(),
            start_new_session=True,
        )
        timed_out = False
        try:
            proc.communicate(stdin.encode("utf-8"), timeout=timeout)
        except subprocess.TimeoutExpired:
            timed_out = True
        except BrokenPipeError:
            pass
        kill_group(proc)
        out.seek(0)
        err.seek(0)
        stdout = out.read(MAX_STDOUT * 4).decode("utf-8", "replace")
        stderr = err.read(MAX_STDOUT).decode("utf-8", "replace")
    return {
        "stdout": stdout,
        "stderr": stderr,
        "exit_code": None if timed_out else proc.returncode,
        "timed_out": timed_out,
        "ms": int((time.perf_counter() - started) * 1000),
    }


# --------------------------------------------------------------------------- JS compile


def js_loader(language: str) -> str:
    return {"javascript": "js", "typescript": "ts", "react": "jsx"}[language]


def compile_js(language: str, src_path: str, out_path: str, exports: list[str], cwd: str) -> str | None:
    """Bundle learner JS/TS/JSX to CommonJS with esbuild. Returns an error text or None."""
    cmd = [NODE, os.path.join(HERE, "js_child.cjs"), "--compile", src_path, out_path, js_loader(language), ",".join(exports)]
    r = run_process(cmd, timeout=20, cwd=cwd)
    if r["timed_out"]:
        return "Компиляция заняла слишком много времени"
    if r["exit_code"] != 0:
        return clip((r["stdout"] + r["stderr"]).strip() or "Ошибка компиляции")
    return None


def typecheck_ts(src_path: str, cwd: str) -> str | None:
    tsc = os.path.join(NODE_MODULES, "typescript", "bin", "tsc")
    if not os.path.exists(tsc):
        return None
    cmd = [NODE, tsc, "--noEmit", "--strict", "--target", "ES2022", "--lib", "ES2022,DOM", "--module", "esnext",
           "--moduleResolution", "bundler", "--skipLibCheck", "--pretty", "false", src_path]
    r = run_process(cmd, timeout=30, cwd=cwd)
    if r["timed_out"]:
        return "Проверка типов заняла слишком много времени"
    if r["exit_code"] != 0:
        text = (r["stdout"] + r["stderr"]).strip()
        text = text.replace(os.path.dirname(src_path) + os.sep, "")
        return clip(text or "Ошибка проверки типов")
    return None


# --------------------------------------------------------------------------- function / class tests


class ChildChannel:
    """Reads newline-delimited JSON messages from a child through a private pipe."""

    def __init__(self, fd: int):
        self.fd = fd
        self.buf = b""

    def read(self, timeout: float) -> dict | None | str:
        deadline = time.monotonic() + timeout
        while b"\n" not in self.buf:
            left = deadline - time.monotonic()
            if left <= 0:
                return "timeout"
            ready, _, _ = select.select([self.fd], [], [], left)
            if not ready:
                return "timeout"
            chunk = os.read(self.fd, 65536)
            if not chunk:
                return None  # child exited
            self.buf += chunk
            if len(self.buf) > 8 * 1024 * 1024:
                return None
        line, self.buf = self.buf.split(b"\n", 1)
        try:
            return json.loads(line.decode("utf-8", "replace"))
        except ValueError:
            return None


def run_child_cases(job: dict, cmd_prefix: list[str], payload: dict, cases: list[dict], cwd: str,
                    load_timeout: float, case_timeout: float) -> tuple[list[dict], str | None, str]:
    """Start a child, feed it inputs, collect one result per case. Returns (results, load_error, stderr)."""
    r_fd, w_fd = os.pipe()
    err_file = tempfile.TemporaryFile()
    proc = subprocess.Popen(
        cmd_prefix + [str(w_fd)], cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=err_file,
        env=child_env(), pass_fds=(w_fd,), start_new_session=True,
    )
    os.close(w_fd)
    chan = ChildChannel(r_fd)
    results: list[dict] = []
    load_error: str | None = None
    try:
        try:
            proc.stdin.write((json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8"))
            proc.stdin.close()
        except BrokenPipeError:
            pass
        msg = chan.read(load_timeout)
        if msg == "timeout":
            load_error = "Код загружается слишком долго (возможно, бесконечный цикл на верхнем уровне файла)"
        elif msg is None:
            load_error = "Процесс проверки завершился аварийно при загрузке кода"
        elif msg.get("type") == "load_error":
            load_error = msg.get("error") or "Ошибка загрузки кода"
            if msg.get("stdout"):
                load_error += "\n\nВывод программы:\n" + clip(msg["stdout"], 1500)
        if load_error is None:
            for i, _case in enumerate(cases):
                res = chan.read(case_timeout + 1.0)
                if res == "timeout":
                    results.append({"i": i, "ok": False, "timeout": True,
                                    "error": f"Превышено время выполнения ({int(case_timeout * 1000)} мс). "
                                             "Возможно, бесконечный цикл или слишком медленный алгоритм."})
                    break
                if res is None:
                    results.append({"i": i, "ok": False, "crashed": True,
                                    "error": "Процесс аварийно завершился (возможно, не хватило памяти или "
                                             "слишком глубокая рекурсия)."})
                    break
                if res.get("type") != "result":
                    continue
                if res.get("ms", 0) > case_timeout * 1000:
                    res = {**res, "ok": False, "timeout": True,
                           "error": f"Превышено время выполнения: {res.get('ms')} мс при лимите {int(case_timeout * 1000)} мс"}
                results.append(res)
    finally:
        kill_group(proc)
        os.close(r_fd)
        err_file.seek(0)
        stderr = err_file.read(MAX_TEXT).decode("utf-8", "replace")
        err_file.close()
    return results, load_error, stderr


def judge_callable(job: dict, ws: str) -> dict:
    language = job["language"]
    spec = job.get("spec", {})
    mode = spec.get("mode", "function")
    cases = job.get("cases", [])
    name = spec.get("function") if mode == "function" else spec.get("class")
    if mode == "render":
        name = None
    how = spec.get("compare", "exact")
    tol = float(spec.get("tolerance", 1e-6))
    case_timeout = float(spec.get("time_limit_ms", 2000)) / 1000.0
    src = os.path.join(ws, FILENAMES[language])

    if language == "python":
        cmd = [PYTHON, "-I", "-X", "utf8", os.path.join(HERE, "py_child.py")]
        load_timeout = 10.0
    else:
        if language == "typescript" and spec.get("typecheck", True):
            err = typecheck_ts(src, ws)
            if err:
                return {"status": "compile_error", "compile_output": err, "passed": 0, "total": len(cases), "tests": []}
        exports = [n for n in ([name] if name else []) + list(spec.get("exports", [])) if n]
        if mode == "render":
            exports += sorted({c.get("component", spec.get("component", "App")) for c in cases})
        compiled = os.path.join(tempfile.mkdtemp(prefix="itl-"), "solution.cjs")
        err = compile_js(language, src, compiled, exports, ws)
        if err:
            return {"status": "compile_error", "compile_output": err, "passed": 0, "total": len(cases), "tests": []}
        src = compiled
        cmd = [NODE, "--enable-source-maps", "--stack-size=4000", os.path.join(HERE, "js_child.cjs")]
        load_timeout = 15.0

    payload = {
        "file": src,
        "mode": mode,
        "name": name,
        "arg_types": spec.get("arg_types", []),
        "return_type": spec.get("return_type"),
        "cases": [],
    }
    for c in cases:
        if mode == "class":
            payload["cases"].append({"ops": c["ops"]})
        elif mode == "render":
            payload["cases"].append({"component": c.get("component", spec.get("component", "App")),
                                     "props": c.get("props", {}), "events": c.get("events", [])})
        else:
            payload["cases"].append({"args": case_args(c)})

    results, load_error, stderr = run_child_cases(job, cmd, payload, cases, ws, load_timeout, case_timeout)
    if load_error:
        return {"status": "error", "message": load_error, "passed": 0, "total": len(cases), "tests": [],
                "stderr": clip(stderr, 1500)}

    tests = []
    for i, case in enumerate(cases):
        res = next((r for r in results if r.get("i") == i), None)
        item: dict[str, Any] = {"index": i, "name": case.get("name") or f"Тест {i + 1}", "hidden": bool(case.get("hidden"))}
        if mode == "class":
            item["input"] = show(case["ops"])
        elif mode == "render":
            item["input"] = show({"props": case.get("props", {}), "events": case.get("events", [])})
        else:
            item["input"] = clip(", ".join(show(a) for a in case_args(case)) if "args_expr" not in case
                                 else f"(большой ввод) {case['args_expr']}", 600)
        if res is None:
            item.update(passed=False, skipped=True, error="Не выполнен: проверка остановлена на предыдущем тесте")
            tests.append(item)
            continue
        item["time_ms"] = res.get("ms")
        if res.get("stdout"):
            item["stdout"] = clip(res["stdout"], 1500)
        if not res.get("ok"):
            item.update(passed=False, error=clip(res.get("error"), 2000))
            if res.get("timeout"):
                item["timeout"] = True
            tests.append(item)
            continue
        actual = res.get("value")
        if mode == "render":
            item["actual"] = clip(actual or "", 1500)
            failed = dom_checks(actual or "", case.get("checks", []))
            item["passed"] = not failed
            if failed:
                item["error"] = "\n".join(failed)
        else:
            expected = case_expected(case)
            item["expected"] = show(expected)
            item["actual"] = show(actual)
            item["passed"] = compare(actual, expected, case.get("compare", how), tol)
        tests.append(item)
    return summarize(tests)


def summarize(tests: list[dict], **extra) -> dict:
    passed = sum(1 for t in tests if t.get("passed"))
    total = len(tests)
    status = "passed" if total and passed == total else "failed"
    if status == "failed" and any(t.get("timeout") for t in tests):
        status = "timeout"
    return {"status": status, "passed": passed, "total": total, "tests": tests, **extra}


# --------------------------------------------------------------------------- stdin/stdout programs


def prepare_program(job: dict, ws: str) -> tuple[list[str] | None, str | None]:
    language = job["language"]
    src = os.path.join(ws, FILENAMES[language])
    if language == "python":
        return [PYTHON, "-I", "-X", "utf8", src], None
    if language == "typescript" and job.get("spec", {}).get("typecheck", True) and job.get("kind") != "run":
        err = typecheck_ts(src, ws)
        if err:
            return None, err
    compiled = os.path.join(tempfile.mkdtemp(prefix="itl-"), "solution.cjs")
    err = compile_js(language, src, compiled, [], ws)
    if err:
        return None, err
    return [NODE, "--enable-source-maps", "--stack-size=4000", compiled], None


def judge_io(job: dict, ws: str) -> dict:
    spec = job.get("spec", {})
    cases = job.get("cases", [])
    timeout = float(spec.get("time_limit_ms", 2000)) / 1000.0 + 0.5
    cmd, err = prepare_program(job, ws)
    if err:
        return {"status": "compile_error", "compile_output": err, "passed": 0, "total": len(cases), "tests": []}
    tests = []
    for i, case in enumerate(cases):
        r = run_process(cmd, stdin=case.get("stdin", ""), timeout=timeout, cwd=ws)
        item = {"index": i, "name": case.get("name") or f"Тест {i + 1}", "hidden": bool(case.get("hidden")),
                "input": clip(case.get("stdin", ""), 600), "expected": clip(case.get("expected_stdout", ""), 1500),
                "actual": clip(r["stdout"], 1500), "time_ms": r["ms"]}
        if r["timed_out"]:
            item.update(passed=False, timeout=True, error=f"Превышено время выполнения ({int(timeout * 1000)} мс)")
        elif r["exit_code"] != 0:
            item.update(passed=False, error=clip(clean_trace(r["stderr"]) or f"Программа завершилась с кодом {r['exit_code']}", 2000))
        else:
            ok = norm_text(r["stdout"]) == norm_text(case.get("expected_stdout", ""))
            item["passed"] = ok
            if r["stderr"].strip():
                item["stderr"] = clip(r["stderr"], 1000)
        tests.append(item)
    return summarize(tests)


def clean_trace(text: str) -> str:
    text = text.replace(os.getcwd() + os.sep, "")
    return re.sub(r'File "[^"]*/(solution\.py)"', r'File "\1"', text).strip()


def run_program(job: dict, ws: str) -> dict:
    """Playground: just run the program with stdin."""
    timeout = float(job.get("timeout", 10))
    cmd, err = prepare_program(job, ws)
    if err:
        return {"status": "compile_error", "compile_output": err}
    r = run_process(cmd, stdin=job.get("stdin", ""), timeout=timeout, cwd=ws)
    return {
        "status": "timeout" if r["timed_out"] else ("ok" if r["exit_code"] == 0 else "error"),
        "stdout": clip(r["stdout"], MAX_STDOUT),
        "stderr": clip(clean_trace(r["stderr"]), MAX_TEXT),
        "exit_code": r["exit_code"],
        "time_ms": r["ms"],
    }


# --------------------------------------------------------------------------- HTML / DOM checks


def soup_of(html: str):
    from bs4 import BeautifulSoup

    return BeautifulSoup(html, "html.parser")


def ws_norm(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def dom_checks(html: str, checks: list[dict]) -> list[str]:
    """Returns failed check messages (empty = all passed)."""
    soup = soup_of(html)
    failed = []
    for chk in checks:
        ok, why = dom_check(soup, chk)
        if not ok:
            failed.append(f"✗ {chk.get('message') or why}")
    return failed


def dom_check(soup, chk: dict) -> tuple[bool, str]:
    sel = chk.get("selector")
    if sel is None:
        text = ws_norm(soup.get_text(" "))
        if "text_contains" in chk:
            return chk["text_contains"].lower() in text.lower(), f"Страница должна содержать текст «{chk['text_contains']}»"
        if "text_not_contains" in chk:
            return chk["text_not_contains"].lower() not in text.lower(), f"Страница не должна содержать «{chk['text_not_contains']}»"
        return False, "Неверная проверка (нет selector)"
    try:
        found = soup.select(sel)
    except Exception:  # noqa: BLE001
        return False, f"Неверный селектор в проверке: {sel}"
    n = len(found)
    if "exists" in chk:
        want = bool(chk["exists"])
        return (n > 0) == want, (f"На странице должен быть элемент `{sel}`" if want else f"На странице не должно быть `{sel}`")
    if "count" in chk:
        return n == chk["count"], f"Ожидается элементов `{sel}`: {chk['count']}, найдено: {n}"
    if "min" in chk or "max" in chk:
        lo, hi = chk.get("min", 0), chk.get("max", 10**9)
        return lo <= n <= hi, f"Количество `{sel}` должно быть от {lo}" + (f" до {hi}" if "max" in chk else "") + f", найдено: {n}"
    if n == 0:
        return False, f"Не найден элемент `{sel}`"
    el = found[chk.get("index", 0)] if chk.get("index", 0) < n else found[0]
    text = ws_norm(el.get_text(" "))
    if "text" in chk:
        return text == ws_norm(chk["text"]), f"Текст `{sel}` должен быть «{chk['text']}», сейчас «{clip(text, 120)}»"
    if "text_contains" in chk:
        return chk["text_contains"].lower() in text.lower(), f"`{sel}` должен содержать «{chk['text_contains']}», сейчас «{clip(text, 120)}»"
    if "text_regex" in chk:
        return re.search(chk["text_regex"], text) is not None, f"Текст `{sel}` не соответствует ожидаемому формату"
    if "attr" in chk:
        val = el.get(chk["attr"])
        if isinstance(val, list):
            val = " ".join(val)
        if "equals" in chk:
            return val is not None and str(val).strip() == str(chk["equals"]), f"У `{sel}` атрибут {chk['attr']} должен быть «{chk['equals']}»"
        if "contains" in chk:
            return val is not None and str(chk["contains"]) in str(val), f"У `{sel}` атрибут {chk['attr']} должен содержать «{chk['contains']}»"
        return val is not None, f"У `{sel}` должен быть атрибут {chk['attr']}"
    if "has_class" in chk:
        return chk["has_class"] in (el.get("class") or []), f"У `{sel}` должен быть класс {chk['has_class']}"
    return True, ""


def judge_html(job: dict, ws: str) -> dict:
    with open(os.path.join(ws, FILENAMES["html"]), encoding="utf-8", errors="replace") as f:
        html = f.read()
    return checks_report(job, lambda chk: dom_check(soup_of(html), chk))


def checks_report(job: dict, run_check) -> dict:
    """HTML/CSS jobs: every case is a group of checks; each check becomes one line in the report."""
    tests = []
    for i, case in enumerate(job.get("cases", [])):
        lines, ok_all = [], True
        for chk in case.get("checks", []):
            ok, why = run_check(chk)
            ok_all &= ok
            lines.append(("✓ " if ok else "✗ ") + (chk.get("message") or why or "проверка"))
        tests.append({"index": i, "name": case.get("name") or f"Проверка {i + 1}", "hidden": bool(case.get("hidden")),
                      "passed": ok_all, "details": lines,
                      **({} if ok_all else {"error": "\n".join(x for x in lines if x.startswith("✗"))})})
    return summarize(tests)


# --------------------------------------------------------------------------- CSS checks


def norm_selector(sel: str) -> str:
    sel = re.sub(r"\s*([>+~,])\s*", r"\1", sel.strip())
    return re.sub(r"\s+", " ", sel).lower()


def norm_value(val: str) -> str:
    val = val.strip().lower().replace("!important", "").strip()
    val = re.sub(r"\s*,\s*", ", ", val)
    val = re.sub(r"\s*/\s*", " / ", val)
    val = re.sub(r"\s+", " ", val)
    val = re.sub(r"(?<![\d.])(\d+)\.0+(?![\d])", r"\1", val)  # 1.0em -> 1em
    val = re.sub(r"(?<![\d.])0(px|rem|em|%)(?![\w%])", "0", val)
    val = re.sub(r"(?<![\d.])0\.(\d)", r".\1", val)
    return val


def parse_css(css: str) -> list[dict]:
    """Flat list of rules: {selectors: [...], media: str, decls: {prop: [values]}}."""
    import tinycss2

    out: list[dict] = []

    def walk(nodes, media: str) -> None:
        for node in nodes:
            if node.type == "qualified-rule":
                prelude = tinycss2.serialize(node.prelude)
                decls: dict[str, list[str]] = {}
                for d in tinycss2.parse_declaration_list(node.content, skip_comments=True, skip_whitespace=True):
                    if d.type == "declaration":
                        decls.setdefault(d.lower_name, []).append(norm_value(tinycss2.serialize(d.value)))
                out.append({"selectors": [norm_selector(s) for s in prelude.split(",") if s.strip()],
                            "media": media, "decls": decls})
            elif node.type == "at-rule" and node.lower_at_keyword in ("media", "supports", "container", "layer") and node.content:
                inner = tinycss2.parse_rule_list(node.content, skip_comments=True, skip_whitespace=True)
                walk(inner, (media + " " if media else "") + ws_norm(tinycss2.serialize(node.prelude)).lower())
            elif node.type == "at-rule" and node.lower_at_keyword == "keyframes":
                out.append({"selectors": ["@keyframes " + ws_norm(tinycss2.serialize(node.prelude)).lower()], "media": media, "decls": {}})

    walk(tinycss2.parse_stylesheet(css, skip_comments=True, skip_whitespace=True), "")
    return out


def css_check(rules: list[dict], chk: dict) -> tuple[bool, str]:
    sel = norm_selector(chk["selector"]) if chk.get("selector") else None
    media = ws_norm(chk.get("media", "")).lower()
    media_n = re.sub(r"\s+", "", media)

    def rule_ok(rule: dict) -> bool:
        if sel is not None and sel not in rule["selectors"]:
            return False
        if media:
            return media_n in re.sub(r"\s+", "", rule["media"])
        return not chk.get("media_only") or bool(rule["media"])

    candidates = [r for r in rules if rule_ok(r)]
    where = f"`{chk['selector']}`" if sel else "стилях"
    if media:
        where += f" внутри @media {chk['media']}"
    if "property" not in chk:
        return bool(candidates), f"Нужно правило для {where}"
    prop = chk["property"].lower()
    values = [v for r in candidates for v in r["decls"].get(prop, [])]
    if chk.get("exists", True) is False:
        return not values, f"В {where} не должно быть свойства {prop}"
    if not values:
        return False, f"В {where} нужно свойство {prop}"
    if "value" in chk or "values" in chk:
        wanted = [norm_value(str(v)) for v in (chk.get("values") or [chk["value"]])]
        return any(v in wanted for v in values), f"{prop} в {where} должно быть: {' или '.join(chk.get('values') or [str(chk['value'])])}"
    if "contains" in chk:
        return any(norm_value(str(chk["contains"])) in v for v in values), f"{prop} в {where} должно содержать «{chk['contains']}»"
    if "regex" in chk:
        return any(re.search(chk["regex"], v) for v in values), f"Значение {prop} в {where} не подходит"
    return True, ""


def judge_css(job: dict, ws: str) -> dict:
    with open(os.path.join(ws, FILENAMES["css"]), encoding="utf-8", errors="replace") as f:
        css = f.read()
    try:
        rules = parse_css(css)
    except Exception as exc:  # noqa: BLE001
        return {"status": "compile_error", "compile_output": f"Не удалось разобрать CSS: {exc}", "passed": 0,
                "total": len(job.get("cases", [])), "tests": []}
    html = job.get("spec", {}).get("html", "")
    soup = soup_of(html) if html else None

    def check(chk: dict) -> tuple[bool, str]:
        if chk.get("dom") and soup is not None:
            return dom_check(soup, chk)
        return css_check(rules, chk)

    return checks_report(job, check)


# --------------------------------------------------------------------------- SQL


def split_sql(script: str) -> list[str]:
    """Split a script into statements (semicolons inside strings/comments are respected)."""
    out, start = [], 0
    for i, ch in enumerate(script):
        if ch == ";" and sqlite3.complete_statement(script[start:i + 1]):
            stmt = script[start:i + 1].strip()
            if strip_sql_comments(stmt).strip(";").strip():
                out.append(stmt)
            start = i + 1
    rest = script[start:].strip()
    if strip_sql_comments(rest):
        out.append(rest)
    return out


def strip_sql_comments(stmt: str) -> str:
    return re.sub(r"--[^\n]*|/\*.*?\*/", "", stmt, flags=re.S).strip()


def sql_conn(deadline: float) -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    denied = {sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH}

    def auth(action, *_):
        return sqlite3.SQLITE_DENY if action in denied else sqlite3.SQLITE_OK

    conn.set_authorizer(auth)
    conn.set_progress_handler(lambda: 1 if time.monotonic() > deadline else 0, 2000)
    try:
        conn.enable_load_extension(False)
    except AttributeError:
        pass
    return conn


def run_sql(conn: sqlite3.Connection, script: str) -> tuple[list[str], list[list]] | None:
    """Executes statements; returns (columns, rows) of the last statement that produced rows."""
    last = None
    for stmt in split_sql(script):
        if not strip_sql_comments(stmt):
            continue
        cur = conn.execute(stmt)
        if cur.description:
            last = ([d[0] for d in cur.description], [list(r) for r in cur.fetchmany(1001)])
    conn.commit()
    return last


def sql_error(exc: Exception) -> str:
    text = str(exc)
    if "interrupted" in text:
        return "Запрос выполнялся слишком долго"
    if "not authorized" in text:
        return "Эта команда запрещена в песочнице"
    return f"Ошибка SQL: {text}"


def judge_sql(job: dict, ws: str) -> dict:
    with open(os.path.join(ws, FILENAMES["sql"]), encoding="utf-8", errors="replace") as f:
        user_sql = f.read()
    spec = job.get("spec", {})
    limit = float(spec.get("time_limit_ms", 3000)) / 1000.0
    tests = []
    for i, case in enumerate(job.get("cases", [])):
        item: dict[str, Any] = {"index": i, "name": case.get("name") or f"Тест {i + 1}", "hidden": bool(case.get("hidden"))}
        started = time.perf_counter()
        conn = sql_conn(time.monotonic() + limit + 2)
        try:
            conn.executescript(spec.get("setup", "") + "\n" + case.get("setup", ""))
        except sqlite3.Error as exc:
            conn.close()
            return {"status": "error", "message": f"Ошибка в подготовке данных задачи: {exc}", "passed": 0, "total": 0, "tests": []}
        conn.set_progress_handler(lambda d=time.monotonic() + limit: 1 if time.monotonic() > d else 0, 2000)
        try:
            got = run_sql(conn, user_sql)
            if case.get("check"):
                got = run_sql(conn, case["check"])
        except (sqlite3.Error, sqlite3.Warning, ValueError) as exc:
            item.update(passed=False, error=sql_error(exc))
            tests.append(item)
            conn.close()
            continue
        finally:
            item["time_ms"] = int((time.perf_counter() - started) * 1000)
        conn.close()
        exp = case.get("expected", {})
        exp_rows = exp.get("rows", [])
        exp_cols = exp.get("columns")
        item["expected"] = table_text(exp_cols or [], exp_rows)
        if got is None:
            item.update(passed=False, error="Запрос не вернул ни одной строки-таблицы. Нужен SELECT.")
            tests.append(item)
            continue
        cols, rows = got
        item["actual"] = table_text(cols, rows)
        ok = True
        why = ""
        if exp_cols is not None and [c.lower() for c in cols] != [c.lower() for c in exp_cols]:
            ok, why = False, f"Ожидаются столбцы {exp_cols}, получены {cols}"
        elif len(rows) != len(exp_rows):
            ok, why = False, f"Ожидается строк: {len(exp_rows)}, получено: {len(rows)}"
        else:
            ordered = case.get("ordered", spec.get("ordered", False))
            a = rows if ordered else canon(rows, False)
            e = exp_rows if ordered else canon(exp_rows, False)
            if not equal(a, e, float(spec.get("tolerance", 0.01))):
                ok, why = False, "Данные в строках не совпадают" + (" (важен порядок строк — проверьте ORDER BY)" if ordered else "")
        item["passed"] = ok
        if not ok:
            item["error"] = why
        tests.append(item)
    return summarize(tests)


def table_text(cols: list[str], rows: list[list]) -> str:
    lines = [" | ".join(str(c) for c in cols)] if cols else []
    for r in rows[:50]:
        lines.append(" | ".join("NULL" if v is None else str(v) for v in r))
    if len(rows) > 50:
        lines.append(f"… ещё {len(rows) - 50} строк")
    return clip("\n".join(lines), 2500)


def run_sql_playground(job: dict, ws: str) -> dict:
    with open(os.path.join(ws, FILENAMES["sql"]), encoding="utf-8", errors="replace") as f:
        script = f.read()
    conn = sql_conn(time.monotonic() + float(job.get("timeout", 5)))
    results = []
    started = time.perf_counter()
    try:
        if job.get("setup"):
            conn.executescript(job["setup"])
        for stmt in split_sql(script):
            if not strip_sql_comments(stmt):
                continue
            cur = conn.execute(stmt)
            if cur.description:
                rows = [list(r) for r in cur.fetchmany(201)]
                results.append({"columns": [d[0] for d in cur.description], "rows": rows[:200], "truncated": len(rows) > 200})
            else:
                results.append({"message": f"OK, изменено строк: {cur.rowcount}" if cur.rowcount >= 0 else "OK"})
        conn.commit()
        status, err = "ok", ""
    except (sqlite3.Error, sqlite3.Warning, ValueError) as exc:
        status, err = "error", sql_error(exc)
    conn.close()
    return {"status": status, "tables": results, "stderr": err, "time_ms": int((time.perf_counter() - started) * 1000)}


# --------------------------------------------------------------------------- git / shell


def git_env(home: str) -> dict:
    cfg = os.path.join(home, ".gitconfig")
    if not os.path.exists(cfg):
        with open(cfg, "w") as f:
            f.write("[user]\n\tname = Learner\n\temail = learner@itlearn.local\n[init]\n\tdefaultBranch = main\n"
                    "[advice]\n\tdetachedHead = false\n[core]\n\tpager = cat\n")
    return child_env({"HOME": home, "GIT_CONFIG_GLOBAL": cfg, "GIT_CONFIG_NOSYSTEM": "1", "GIT_PAGER": "cat",
                      "GIT_TERMINAL_PROMPT": "0", "EDITOR": "true", "GIT_EDITOR": "true",
                      "GIT_AUTHOR_DATE": "2026-01-01T10:00:00", "GIT_COMMITTER_DATE": "2026-01-01T10:00:00"})


def judge_git(job: dict, ws: str) -> dict:
    spec = job.get("spec", {})
    script = os.path.join(ws, FILENAMES["git"])
    timeout = float(spec.get("time_limit_ms", 10000)) / 1000.0
    tests = []
    for i, case in enumerate(job.get("cases", [])):
        home = tempfile.mkdtemp(prefix="itl-home-")
        repo = tempfile.mkdtemp(prefix="itl-repo-")
        env = git_env(home)
        item: dict[str, Any] = {"index": i, "name": case.get("name") or f"Проверка {i + 1}", "hidden": bool(case.get("hidden"))}
        setup = (spec.get("setup", "") + "\n" + case.get("setup", "")).strip()
        if setup:
            r = run_process(["bash", "-e", "-c", setup], timeout=20, cwd=repo, env=env)
            if r["exit_code"] != 0:
                return {"status": "error", "message": "Ошибка подготовки задачи: " + clip(r["stderr"], 800),
                        "passed": 0, "total": 0, "tests": []}
        r = run_process(["bash", script], timeout=timeout, cwd=repo, env=env)
        item["stdout"] = clip((r["stdout"] + ("\n" + r["stderr"] if r["stderr"] else "")).strip(), 2500)
        item["time_ms"] = r["ms"]
        if r["timed_out"]:
            item.update(passed=False, timeout=True, error="Скрипт выполнялся слишком долго (команда ждёт ввода?)")
            tests.append(item)
            continue
        lines, ok_all = [], True
        for chk in case.get("checks", []):
            cr = run_process(["bash", "-c", chk["cmd"]], timeout=10, cwd=repo, env=env)
            out = cr["stdout"].strip()
            ok = cr["exit_code"] is not None
            if "exit_code" in chk:
                ok = ok and cr["exit_code"] == chk["exit_code"]
            if "expected" in chk:
                ok = ok and norm_text(out) == norm_text(str(chk["expected"]).strip())
            if "contains" in chk:
                ok = ok and str(chk["contains"]) in out
            if "not_contains" in chk:
                ok = ok and str(chk["not_contains"]) not in out
            if "regex" in chk:
                ok = ok and re.search(chk["regex"], out, re.M) is not None
            ok_all &= ok
            lines.append(("✓ " if ok else "✗ ") + (chk.get("message") or chk["cmd"]) + ("" if ok else f" (получено: «{clip(out, 200)}»)"))
        item["passed"] = ok_all
        item["details"] = lines
        if not ok_all:
            item["error"] = "\n".join(x for x in lines if x.startswith("✗"))
        tests.append(item)
    return summarize(tests)


def run_git_playground(job: dict, ws: str) -> dict:
    home = tempfile.mkdtemp(prefix="itl-home-")
    repo = tempfile.mkdtemp(prefix="itl-repo-")
    r = run_process(["bash", os.path.join(ws, FILENAMES["git"])], stdin=job.get("stdin", ""),
                    timeout=float(job.get("timeout", 10)), cwd=repo, env=git_env(home))
    return {"status": "timeout" if r["timed_out"] else ("ok" if r["exit_code"] == 0 else "error"),
            "stdout": clip(r["stdout"], MAX_STDOUT), "stderr": clip(r["stderr"], MAX_TEXT),
            "exit_code": r["exit_code"], "time_ms": r["ms"]}


# --------------------------------------------------------------------------- entry point


def run_job(job: dict, ws: str) -> dict:
    language = job.get("language")
    if language not in FILENAMES:
        return {"status": "error", "message": f"Неизвестный язык: {language}"}
    started = time.perf_counter()
    if job.get("kind") == "run":
        if language == "sql":
            result = run_sql_playground(job, ws)
        elif language == "git":
            result = run_git_playground(job, ws)
        elif language in ("html", "css"):
            result = {"status": "error", "stderr": "HTML и CSS запускаются в предпросмотре браузера"}
        else:
            result = run_program(job, ws)
    else:
        mode = job.get("spec", {}).get("mode", "function")
        if language in ("python", "javascript", "typescript", "react"):
            result = judge_io(job, ws) if mode == "io" else judge_callable(job, ws)
        elif language == "html":
            result = judge_html(job, ws)
        elif language == "css":
            result = judge_css(job, ws)
        elif language == "sql":
            result = judge_sql(job, ws)
        else:
            result = judge_git(job, ws)
    result["duration_ms"] = int((time.perf_counter() - started) * 1000)
    return result


def main() -> None:
    ws = os.getcwd()
    spec_path = os.path.join(ws, "spec.json")
    try:
        with open(spec_path, encoding="utf-8") as f:
            job = json.load(f)
    finally:
        try:
            os.remove(spec_path)
        except FileNotFoundError:
            pass
    nonce = str(job.get("nonce", ""))
    try:
        result = run_job(job, ws)
    except Exception as exc:  # noqa: BLE001
        result = {"status": "error", "message": f"Внутренняя ошибка проверки: {type(exc).__name__}: {exc}"}
    sys.stdout.write("\n" + MARK + nonce + " " + json.dumps(result, ensure_ascii=False) + "\n")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
