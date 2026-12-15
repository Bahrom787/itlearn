"""Runs learner Python code for function/class tests. Started by judge.py.

Receives one JSON line on stdin: {"file", "mode", "name", "cases", "arg_types", "return_type"}.
Writes JSON lines to the file descriptor given as argv[1]: "loaded"/"load_error", then one "result" per case.
It never sees expected values.
"""

import builtins
import contextlib
import copy
import importlib.util
import io
import json
import math
import os
import sys
import time
import traceback


class ListNode:
    """Singly linked list node (available to learner code without import)."""

    def __init__(self, val=0, next=None):  # noqa: A002
        self.val = val
        self.next = next

    def __repr__(self):
        return f"ListNode({self.val})"


class TreeNode:
    """Binary tree node (available to learner code without import)."""

    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right

    def __repr__(self):
        return f"TreeNode({self.val})"


def build_list(values):
    head = None
    for v in reversed(values or []):
        head = ListNode(v, head)
    return head


def list_values(node):
    out, seen = [], 0
    while node is not None and seen < 100000:
        out.append(node.val)
        node = node.next
        seen += 1
    return out


def build_tree(values):
    if not values or values[0] is None:
        return None
    nodes = [None if v is None else TreeNode(v) for v in values]
    kids = iter(nodes[1:])
    for node in nodes:
        if node is None:
            continue
        node.left = next(kids, None)
        node.right = next(kids, None)
    return nodes[0]


def tree_values(root):
    out, queue = [], [root]
    while queue:
        node = queue.pop(0)
        if node is None:
            out.append(None)
            continue
        out.append(node.val)
        queue.append(node.left)
        queue.append(node.right)
    while out and out[-1] is None:
        out.pop()
    return out


def convert_in(value, kind):
    if kind == "ListNode":
        return build_list(value)
    if kind == "TreeNode":
        return build_tree(value)
    return value


def to_json(value, kind=None, depth=0):
    if depth > 50:
        return "…"
    if kind == "ListNode" or isinstance(value, ListNode):
        return list_values(value)
    if kind == "TreeNode" or isinstance(value, TreeNode):
        return tree_values(value)
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return str(value)
        return value
    if isinstance(value, (list, tuple)):
        return [to_json(v, None, depth + 1) for v in value]
    if isinstance(value, (set, frozenset)):
        items = [to_json(v, None, depth + 1) for v in value]
        return sorted(items, key=lambda x: json.dumps(x, sort_keys=True, ensure_ascii=False))
    if isinstance(value, dict):
        return {str(k): to_json(v, None, depth + 1) for k, v in value.items()}
    return repr(value)


def format_error(exc: BaseException, path: str) -> str:
    """Traceback limited to frames in the learner's file."""
    if isinstance(exc, RecursionError):
        return "RecursionError: слишком глубокая рекурсия (проверьте базовый случай)"
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if os.path.abspath(f.filename) == path]
    lines = [f"  строка {f.lineno}, в {f.name}: {(f.line or '').strip()}" for f in frames[-5:]]
    head = f"{type(exc).__name__}: {exc}"
    return head + ("\n" + "\n".join(lines) if lines else "")


def main() -> None:
    out = os.fdopen(int(sys.argv[1]), "w", buffering=1, encoding="utf-8")

    def send(obj):
        out.write(json.dumps(obj, ensure_ascii=False) + "\n")
        out.flush()

    job = json.loads(sys.stdin.readline())
    path = os.path.abspath(job["file"])
    sys.setrecursionlimit(10000)
    builtins.ListNode = ListNode
    builtins.TreeNode = TreeNode
    sys.path.insert(0, os.path.dirname(path))

    buf = io.StringIO()
    try:
        spec = importlib.util.spec_from_file_location("solution", path)
        module = importlib.util.module_from_spec(spec)
        sys.modules["solution"] = module
        with contextlib.redirect_stdout(buf):
            spec.loader.exec_module(module)
    except SyntaxError as exc:
        send({"type": "load_error", "error": f"SyntaxError: {exc.msg} (строка {exc.lineno})\n  {(exc.text or '').rstrip()}",
              "stdout": buf.getvalue()[:4000]})
        return
    except BaseException as exc:  # noqa: BLE001
        send({"type": "load_error", "error": format_error(exc, path), "stdout": buf.getvalue()[:4000]})
        return

    name = job.get("name")
    target = getattr(module, name, None) if name else None
    if target is None:
        what = "Класс" if job["mode"] == "class" else "Функция"
        send({"type": "load_error", "error": f"{what} `{name}` не найдена. Не меняйте её имя из заготовки."})
        return
    send({"type": "loaded"})

    arg_types = job.get("arg_types") or []
    ret_type = job.get("return_type")
    for i, case in enumerate(job["cases"]):
        buf = io.StringIO()
        started = time.perf_counter()
        try:
            with contextlib.redirect_stdout(buf):
                if job["mode"] == "class":
                    ops = case["ops"]
                    obj = target(*copy.deepcopy(ops[0][1] if len(ops[0]) > 1 else []))
                    values = [None]
                    for op in ops[1:]:
                        method = getattr(obj, op[0], None)
                        if method is None:
                            raise AttributeError(f"у объекта нет метода {op[0]}()")
                        values.append(to_json(method(*copy.deepcopy(op[1] if len(op) > 1 else []))))
                    value = values
                else:
                    args = [convert_in(copy.deepcopy(a), arg_types[k] if k < len(arg_types) else None)
                            for k, a in enumerate(case["args"])]
                    value = to_json(target(*args), ret_type)
            ms = int((time.perf_counter() - started) * 1000)
            send({"type": "result", "i": i, "ok": True, "value": value, "stdout": buf.getvalue()[:4000], "ms": ms})
        except BaseException as exc:  # noqa: BLE001
            ms = int((time.perf_counter() - started) * 1000)
            send({"type": "result", "i": i, "ok": False, "error": format_error(exc, path),
                  "stdout": buf.getvalue()[:4000], "ms": ms})


if __name__ == "__main__":
    main()
