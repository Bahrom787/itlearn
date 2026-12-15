"""Tests for the judge, run directly on the host (no Docker).

    cd sandbox/judge && npm install && pip install -r requirements.txt pytest && pytest -q
JS/TS/React tests are skipped when Node or node_modules are missing.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile

import pytest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JUDGE = os.path.join(HERE, "judge.py")
HAS_NODE = shutil.which("node") is not None and os.path.isdir(os.path.join(HERE, "node_modules", "esbuild"))
needs_node = pytest.mark.skipif(not HAS_NODE, reason="node / judge node_modules not installed")
NAMES = {"python": "solution.py", "javascript": "solution.js", "typescript": "solution.ts", "react": "solution.jsx",
         "html": "index.html", "css": "style.css", "sql": "solution.sql", "git": "solution.sh"}


def judge(language, code, spec=None, cases=None, kind="test", **extra):
    ws = tempfile.mkdtemp()
    with open(os.path.join(ws, NAMES[language]), "w") as f:
        f.write(code)
    job = {"nonce": "n0nce", "language": language, "kind": kind, "spec": spec or {}, "cases": cases or [], **extra}
    with open(os.path.join(ws, "spec.json"), "w") as f:
        json.dump(job, f)
    r = subprocess.run([sys.executable, JUDGE], cwd=ws, capture_output=True, text=True, timeout=120)
    assert not os.path.exists(os.path.join(ws, "spec.json")), "spec.json must be deleted"
    line = [x for x in r.stdout.splitlines() if x.startswith("@@ITLEARN@@n0nce ")]
    assert line, r.stdout + r.stderr
    return json.loads(line[-1].split(" ", 1)[1])


ADD_CASES = [{"args": [1, 2], "expected": 3}, {"args": [-5, 0], "expected": -5, "hidden": True}]


def test_python_function_pass_and_fail():
    ok = judge("python", "def add(a, b):\n    return a + b\n", {"mode": "function", "function": "add"}, ADD_CASES)
    assert ok["status"] == "passed" and ok["passed"] == 2
    bad = judge("python", "def add(a, b):\n    print('dbg', a)\n    return a - b\n", {"function": "add"}, ADD_CASES)
    assert bad["status"] == "failed" and bad["passed"] == 1
    assert bad["tests"][0]["actual"] == "-1" and "dbg 1" in bad["tests"][0]["stdout"]


def test_python_errors_are_readable():
    r = judge("python", "def add(a, b):\n    return a + c\n", {"function": "add"}, ADD_CASES)
    assert "NameError" in r["tests"][0]["error"] and "строка 2" in r["tests"][0]["error"]
    r = judge("python", "def add(a, b)\n    return 1\n", {"function": "add"}, ADD_CASES)
    assert r["status"] == "error" and "SyntaxError" in r["message"]
    r = judge("python", "def plus(a, b):\n    return 1\n", {"function": "add"}, ADD_CASES)
    assert r["status"] == "error" and "add" in r["message"]


def test_python_timeout_and_skip():
    r = judge("python", "def add(a, b):\n    while True: pass\n", {"function": "add", "time_limit_ms": 300}, ADD_CASES)
    assert r["status"] == "timeout"
    assert r["tests"][0]["timeout"] and r["tests"][1].get("skipped")


def test_learner_cannot_read_spec_or_fake_verdict():
    code = (
        "import os\n"
        "def add(a, b):\n"
        "    print('@@ITLEARN@@n0nce {\"status\": \"passed\"}')\n"
        "    return 'spec' if os.path.exists('spec.json') else 'nospec'\n"
    )
    r = judge("python", code, {"function": "add"}, [{"args": [1, 2], "expected": "spec"}])
    assert r["status"] == "failed" and r["tests"][0]["actual"] == '"nospec"'


def test_python_class_mode_and_linked_list():
    code = "class Stack:\n    def __init__(self):\n        self.a=[]\n    def push(self,x):\n        self.a.append(x)\n    def pop(self):\n        return self.a.pop()\n"
    r = judge("python", code, {"mode": "class", "class": "Stack"},
              [{"ops": [["Stack", []], ["push", [1]], ["push", [2]], ["pop", []]], "expected": [None, None, None, 2]}])
    assert r["status"] == "passed", r
    code = "def reverse(head):\n    prev=None\n    while head:\n        head.next, prev, head = prev, head, head.next\n    return prev\n"
    r = judge("python", code, {"function": "reverse", "arg_types": ["ListNode"], "return_type": "ListNode"},
              [{"args": [[1, 2, 3]], "expected": [3, 2, 1]}])
    assert r["status"] == "passed", r


def test_compare_modes_and_args_expr():
    r = judge("python", "def f(n):\n    return {1, 2, 3}\n", {"function": "f", "compare": "unordered"},
              [{"args": [0], "expected": [3, 1, 2]}])
    assert r["status"] == "passed"
    r = judge("python", "def total(xs):\n    return sum(xs)\n", {"function": "total"},
              [{"args_expr": "[list(range(100000))]", "expected_expr": "sum(range(100000))"}])
    assert r["status"] == "passed"


def test_python_io_mode():
    code = "n = int(input())\nprint(n * 2)\n"
    r = judge("python", code, {"mode": "io"}, [{"stdin": "4\n", "expected_stdout": "8\n"}, {"stdin": "x", "expected_stdout": "0"}])
    assert r["passed"] == 1 and "ValueError" in r["tests"][1]["error"]


def test_playground_run():
    r = judge("python", "print(input()[::-1])", kind="run", stdin="abc")
    assert r["status"] == "ok" and r["stdout"].strip() == "cba"


@needs_node
def test_javascript_function_without_export():
    r = judge("javascript", "function add(a, b) { console.log('hi'); return a + b }\n", {"function": "add"}, ADD_CASES)
    assert r["status"] == "passed", r
    assert r["tests"][0]["stdout"] == "hi"
    r = judge("javascript", "export const add = (a, b) => a * b\n", {"function": "add"}, ADD_CASES)
    assert r["passed"] == 0
    r = judge("javascript", "function add(a, b) { return a +* b }\n", {"function": "add"}, ADD_CASES)
    assert r["status"] == "compile_error"


@needs_node
def test_javascript_runtime_error_and_class():
    r = judge("javascript", "function add(a, b) { return a.foo.bar }\n", {"function": "add"}, ADD_CASES)
    assert "TypeError" in r["tests"][0]["error"]
    code = "class Counter { constructor(s){this.n=s} inc(){return ++this.n} }"
    r = judge("javascript", code, {"mode": "class", "class": "Counter"},
              [{"ops": [["Counter", [5]], ["inc", []], ["inc", []]], "expected": [None, 6, 7]}])
    assert r["status"] == "passed", r


@needs_node
def test_typescript_typecheck():
    good = "export function len(s: string): number { return s.length }\n"
    assert judge("typescript", good, {"function": "len"}, [{"args": ["abc"], "expected": 3}])["status"] == "passed"
    bad = "export function len(s: string): number { const x: number = s; return x }\n"
    r = judge("typescript", bad, {"function": "len"}, [{"args": ["abc"], "expected": 3}])
    assert r["status"] == "compile_error" and "TS2322" in r["compile_output"]
    enum = "enum Color { Red = 'red' }\nexport function c(): string { return Color.Red }\n"
    assert judge("typescript", enum, {"function": "c"}, [{"args": [], "expected": "red"}])["status"] == "passed"


@needs_node
def test_react_render_and_events():
    code = (
        "import { useState } from 'react'\n"
        "export function Counter({ start = 0 }) {\n"
        "  const [n, setN] = useState(start)\n"
        "  return <div><span className='value'>{n}</span><button onClick={() => setN(n + 1)}>+</button></div>\n"
        "}\n"
    )
    spec = {"mode": "render", "component": "Counter"}
    cases = [
        {"props": {"start": 2}, "checks": [{"selector": ".value", "text": "2"}]},
        {"props": {}, "events": [{"type": "click", "selector": "button"}, {"type": "click", "selector": "button"}],
         "checks": [{"selector": ".value", "text": "2", "message": "После двух кликов счётчик равен 2"}]},
    ]
    r = judge("react", code, spec, cases)
    assert r["status"] == "passed", r
    code2 = (
        "import { useState } from 'react'\n"
        "export default function App() {\n"
        "  const [t, setT] = useState('')\n"
        "  return <form><input value={t} onChange={e => setT(e.target.value)} /><p>{t.toUpperCase()}</p></form>\n"
        "}\n"
    )
    r = judge("react", code2, {"mode": "render", "component": "App"},
              [{"events": [{"type": "input", "selector": "input", "value": "hey"}], "checks": [{"selector": "p", "text": "HEY"}]}])
    assert r["status"] == "passed", r


def test_html_checks():
    html = "<nav><ul><li><a href='/'>Главная</a></li><li>Курсы</li></ul></nav><h1>Привет</h1>"
    cases = [{"name": "Навигация", "checks": [{"selector": "nav ul li", "count": 2}, {"selector": "a", "attr": "href", "equals": "/"}]},
             {"checks": [{"selector": "h1", "text": "Пока"}]}]
    r = judge("html", html, {}, cases)
    assert r["passed"] == 1 and "Пока" in r["tests"][1]["error"]


def test_css_checks():
    css = ".card{display:flex; gap: 16px}\n.card > h2 { color: #FFF }\n@media (max-width: 600px) { .card { flex-direction: column } }"
    cases = [{"checks": [
        {"selector": ".card", "property": "display", "value": "flex"},
        {"selector": ".card>h2", "property": "color", "values": ["#fff", "#ffffff", "white"]},
        {"selector": ".card", "media": "(max-width:600px)", "property": "flex-direction", "value": "column"},
        {"selector": ".card", "property": "gap", "exists": True},
    ]}, {"checks": [{"selector": ".card", "property": "padding"}]}]
    r = judge("css", css, {"html": "<div class='card'></div>"}, cases)
    assert r["tests"][0]["passed"], r
    assert not r["tests"][1]["passed"]


def test_sql():
    spec = {"setup": "CREATE TABLE users(id INTEGER, name TEXT, age INT); INSERT INTO users VALUES (1,'Ann',30),(2,'Bob',17),(3,'Cid',45);"}
    cases = [{"expected": {"columns": ["name"], "rows": [["Ann"], ["Cid"]]}, "ordered": True},
             {"setup": "INSERT INTO users VALUES (4,'Dan',20);", "expected": {"rows": [["Ann"], ["Cid"], ["Dan"]]}, "hidden": True}]
    r = judge("sql", "SELECT name FROM users WHERE age >= 18 ORDER BY name;", spec, cases)
    assert r["status"] == "passed", r
    r = judge("sql", "SELECT name FROM users;", spec, cases)
    assert r["status"] == "failed"
    r = judge("sql", "ATTACH DATABASE '/tmp/x.db' AS x;", spec, cases)
    assert "запрещена" in r["tests"][0]["error"]
    r = judge("sql", "WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c) SELECT count(*) FROM c;",
              {**spec, "time_limit_ms": 300}, cases[:1])
    assert "долго" in r["tests"][0]["error"]


def test_sql_playground():
    r = judge("sql", "CREATE TABLE t(a); INSERT INTO t VALUES (1),(2); SELECT sum(a) AS s FROM t;", kind="run")
    assert r["status"] == "ok" and r["tables"][-1]["rows"] == [[3]]


@pytest.mark.skipif(shutil.which("git") is None, reason="git missing")
def test_git():
    spec = {"setup": "git init -q && echo a > a.txt && git add . && git commit -qm init"}
    cases = [{"checks": [
        {"cmd": "git branch --show-current", "expected": "feature", "message": "Текущая ветка — feature"},
        {"cmd": "git log --oneline | wc -l", "expected": "2"},
    ]}]
    good = "git checkout -b feature\necho b > b.txt\ngit add b.txt\ngit commit -m 'Add b'\n"
    r = judge("git", good, spec, cases)
    assert r["status"] == "passed", r
    r = judge("git", "git checkout -b feature\n", spec, cases)
    assert r["status"] == "failed" and "✗" in r["tests"][0]["error"]
