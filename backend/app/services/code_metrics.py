"""Cheap static metrics shown next to the AI code review (no model call needed)."""

from __future__ import annotations

import ast
import re

LONG_LINE = 100


def _common(code: str) -> dict:
    lines = code.splitlines()
    non_empty = [line for line in lines if line.strip()]
    return {
        "lines": len(lines),
        "code_lines": len(non_empty),
        "long_lines": [i + 1 for i, line in enumerate(lines) if len(line) > LONG_LINE][:10],
        "trailing_whitespace": sum(1 for line in lines if line != line.rstrip()),
    }


class _Py(ast.NodeVisitor):
    BRANCH = (ast.If, ast.For, ast.While, ast.Try, ast.With, ast.BoolOp, ast.IfExp, ast.comprehension, ast.Match)

    def __init__(self) -> None:
        self.depth = 0
        self.max_depth = 0
        self.branches = 0
        self.functions: list[dict] = []
        self.short_names: set[str] = set()

    def generic_visit(self, node):
        nested = isinstance(node, (ast.If, ast.For, ast.While, ast.Try, ast.With, ast.Match))
        if isinstance(node, self.BRANCH):
            self.branches += 1
        if nested:
            self.depth += 1
            self.max_depth = max(self.max_depth, self.depth)
        super().generic_visit(node)
        if nested:
            self.depth -= 1

    def visit_FunctionDef(self, node):  # noqa: N802
        end = getattr(node, "end_lineno", node.lineno)
        self.functions.append({"name": node.name, "lines": end - node.lineno + 1, "args": len(node.args.args)})
        self.generic_visit(node)

    visit_AsyncFunctionDef = visit_FunctionDef

    def visit_Name(self, node):  # noqa: N802
        if isinstance(node.ctx, ast.Store) and len(node.id) == 1 and node.id not in {"i", "j", "k", "n", "x", "y", "_"}:
            self.short_names.add(node.id)


def python_metrics(code: str) -> dict:
    out = _common(code)
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return {**out, "syntax_error": f"строка {exc.lineno}: {exc.msg}"}
    v = _Py()
    v.visit(tree)
    out.update(
        {
            "functions": v.functions,
            "max_nesting": v.max_depth,
            "complexity": 1 + v.branches,
            "longest_function": max((f["lines"] for f in v.functions), default=0),
            "short_names": sorted(v.short_names),
        }
    )
    return out


def js_metrics(code: str) -> dict:
    out = _common(code)
    depth = max_depth = 0
    stripped = re.sub(r"(['\"`])(?:\\.|(?!\1).)*\1", "''", code)
    stripped = re.sub(r"//.*|/\*.*?\*/", "", stripped, flags=re.S)
    for ch in stripped:
        if ch == "{":
            depth += 1
            max_depth = max(max_depth, depth)
        elif ch == "}":
            depth = max(0, depth - 1)
    branches = len(re.findall(r"\b(if|for|while|case|catch)\b|&&|\|\||\?", stripped))
    functions = re.findall(r"function\s+(\w+)|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>", stripped)
    out.update(
        {
            "functions": [{"name": a or b} for a, b in functions],
            "max_nesting": max(0, max_depth - 1),
            "complexity": 1 + branches,
            "uses_var": bool(re.search(r"\bvar\s", stripped)),
            "loose_equality": len(re.findall(r"[^=!]==[^=]|!=[^=]", stripped)),
        }
    )
    return out


def metrics(language: str, code: str) -> dict:
    if language == "python":
        return python_metrics(code)
    if language in ("javascript", "typescript", "react"):
        return js_metrics(code)
    return _common(code)


def notes(language: str, m: dict) -> list[str]:
    """Plain-language observations from the metrics."""
    out: list[str] = []
    if m.get("syntax_error"):
        out.append(f"Синтаксическая ошибка: {m['syntax_error']}")
    if m.get("max_nesting", 0) >= 4:
        out.append(f"Глубокая вложенность ({m['max_nesting']} уровня): попробуйте ранний return или вынесите часть в функцию.")
    if m.get("longest_function", 0) > 40:
        out.append(f"Самая длинная функция занимает {m['longest_function']} строк: её стоит разбить на части.")
    if m.get("long_lines"):
        out.append(f"Длинные строки (больше {LONG_LINE} символов): {', '.join(map(str, m['long_lines']))}.")
    if m.get("short_names"):
        out.append(f"Однобуквенные имена переменных: {', '.join(m['short_names'])}. Понятные имена облегчают чтение.")
    if m.get("uses_var"):
        out.append("Используется var: в современном JavaScript лучше const и let.")
    if m.get("loose_equality"):
        out.append("Есть сравнение через == или !=: надёжнее === и !==.")
    if m.get("complexity", 0) > 12:
        out.append(f"Много ветвлений (цикломатическая сложность ≈ {m['complexity']}): логику можно упростить.")
    return out
