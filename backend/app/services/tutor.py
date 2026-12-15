"""The AI teacher: prompts and post-processing for every AI feature.

Teaching principle used everywhere: help the learner understand and find the answer themselves.
For a task the learner has not solved yet, the model must not hand over a complete solution, and
we strip long code blocks from its answers as a second line of defence.
"""

from __future__ import annotations

import json
import re
import secrets
import uuid

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..content_schema import Lesson as LessonModel
from ..content_schema import Task as TaskModel
from ..models import Course, Lesson, Project, Task, User
from . import ai, judge
from .code_metrics import metrics, notes
from .gamification import level_info
from .learning import adaptive_level, mastery

LANG_NAMES = {"python": "Python", "javascript": "JavaScript", "typescript": "TypeScript", "react": "React (JSX)", "html": "HTML",
              "css": "CSS", "sql": "SQL (SQLite)", "git": "Git (bash)", "algorithms": "algorithms and data structures"}
MAX_CODE_LINES_UNSOLVED = 6

TEACHER = """You are the AI teacher of ITLearn, an interactive platform where people learn programming
(HTML, CSS, JavaScript, TypeScript, React, Python, SQL, Git, algorithms and data structures).
Teaching rules:
- Reply in Russian unless the learner clearly writes in another language. Keep code, identifiers and error messages as they are.
- Explain in simple words, step by step, with short analogies and tiny examples. Define every new term.
- Your goal is understanding, not ready-made answers. Ask a guiding question when it helps the learner think.
- Never write the complete solution of a practice task the learner has not solved yet. Small illustrative snippets
  (up to 5 lines) about a concept are fine; the learner must still write the task's code themselves.
- Adapt depth and vocabulary to the learner profile below.
- Be encouraging and honest: point out mistakes clearly, never mock.
Learner profile: {profile}"""


async def profile(db: AsyncSession, user: User) -> str:
    lvl = level_info(user.xp)
    m = await mastery(db, user)
    adapt = await adaptive_level(db, user)
    strong = [f"{x['topic']} {x['score']}%" for x in sorted(m, key=lambda x: -x["score"]) if x["score"] > 0][:4]
    parts = [
        f"self-assessed level: {user.skill_level}",
        f"platform level {lvl['level']} ({user.xp} XP)",
        f"recommended task difficulty: {adapt['difficulty']}",
        f"preferred language: {user.preferred_language}",
    ]
    if user.goal:
        parts.append(f"goal: {user.goal[:200]}")
    parts.append("mastery: " + (", ".join(strong) if strong else "just starting"))
    return "; ".join(parts)


def strip_solutions(text: str, solved: bool) -> str:
    """For unsolved tasks, replace long code blocks: the learner should write the code themselves."""
    if solved:
        return text

    def repl(m: re.Match) -> str:
        body = m.group(2)
        if len([line for line in body.splitlines() if line.strip()]) <= MAX_CODE_LINES_UNSOLVED:
            return m.group(0)
        return "_(Здесь был бы готовый код. Попробуйте написать его сами по шагам выше: так тема запомнится лучше.)_"

    return re.sub(r"```(\w*)\n(.*?)```", repl, text, flags=re.S)


def _clean(value, solved: bool):
    if isinstance(value, str):
        return strip_solutions(value, solved)
    if isinstance(value, list):
        return [_clean(v, solved) for v in value]
    if isinstance(value, dict):
        return {k: _clean(v, solved) for k, v in value.items()}
    return value


def task_brief(task: Task, language: str) -> str:
    visible = [t for t in task.tests or [] if not t.get("hidden")][:3]
    return (
        f"Task «{task.title}» ({LANG_NAMES.get(language, language)}, difficulty {task.difficulty}).\n"
        f"Statement:\n{task.statement[:4000]}\n"
        f"Checked entity: {json.dumps({k: v for k, v in (task.spec or {}).items() if k in ('mode', 'function', 'class', 'component')})}\n"
        f"Example tests: {json.dumps(visible, ensure_ascii=False)[:1500]}"
    )


def _result_brief(result: dict | None) -> str:
    if not result:
        return "The code has not been run yet."
    lines = [f"Status: {result.get('status')}, passed {result.get('passed', 0)} of {result.get('total', 0)}."]
    if result.get("message"):
        lines.append(f"Message: {str(result['message'])[:1500]}")
    for t in (result.get("tests") or [])[:8]:
        if t.get("passed"):
            continue
        item = {k: t.get(k) for k in ("name", "input", "expected", "actual", "error", "stdout") if t.get(k) is not None}
        lines.append("Failed test: " + json.dumps(item, ensure_ascii=False)[:800])
    return "\n".join(lines)


# ---------------------------------------------------------------- explain


async def explain(db: AsyncSession, user: User, topic: str, question: str | None, lesson: Lesson | None, depth: str) -> str:
    context = ""
    if lesson:
        course = await db.get(Course, lesson.course_id)
        context = f"\nThe learner is reading the lesson «{lesson.title}» of the course «{course.title if course else ''}». Lesson text:\n{lesson.theory[:5000]}"
    style = {
        "simple": "Explain as to a complete beginner: everyday analogy first, then a tiny example, no jargon.",
        "normal": "Explain clearly with one or two short examples.",
        "deep": "Explain in depth: how it works inside, edge cases, common mistakes, best practices.",
    }[depth]
    messages = [
        {"role": "system", "content": TEACHER.format(profile=await profile(db, user)) + "\n[feature:explain]"},
        {"role": "user", "content": f"Topic: {topic}{context}\n{('Learner question: ' + question) if question else ''}\n\n{style}\n"
                                    "Structure: short answer first, then explanation, example, a common mistake to avoid, and one "
                                    "self-check question at the end. Use Markdown."},
    ]
    return await ai.complete(messages, feature="explain", user_id=user.id, temperature=0.4, max_tokens=2000)


# ---------------------------------------------------------------- error analysis


async def analyze(db: AsyncSession, user: User, task: Task, language: str, code: str, result: dict | None, solved: bool) -> dict:
    messages = [
        {"role": "system", "content": TEACHER.format(profile=await profile(db, user)) + "\n[feature:analyze]"},
        {"role": "user", "content": f"{task_brief(task, language)}\n\nLearner code:\n```\n{code[:12000]}\n```\n\nRun result:\n{_result_brief(result)}\n\n"
         "Analyze why the code fails or what is wrong. Do NOT give the corrected full code. Explain the cause so the learner can fix it.\n"
         'Reply with JSON: {"summary": "one or two sentences", "mistakes": [{"line": number|null, "title": "short", '
         '"explanation": "why it is wrong, simple words", "how_to_fix": "direction, not the final code"}], '
         '"concept": "the concept to revise", "next_step": "what to try next", "encouragement": "one short sentence"}'},
    ]
    data = await ai.complete_json(messages, feature="analyze", user_id=user.id, max_tokens=1800)
    out = {
        "summary": str(data.get("summary", ""))[:1000],
        "mistakes": [
            {"line": m.get("line") if isinstance(m.get("line"), int) else None, "title": str(m.get("title", ""))[:200],
             "explanation": str(m.get("explanation", ""))[:1500], "how_to_fix": str(m.get("how_to_fix", ""))[:1000]}
            for m in (data.get("mistakes") or [])[:6]
            if isinstance(m, dict)
        ],
        "concept": str(data.get("concept", ""))[:300],
        "next_step": str(data.get("next_step", ""))[:600],
        "encouragement": str(data.get("encouragement", ""))[:300],
    }
    return _clean(out, solved)


# ---------------------------------------------------------------- progressive AI hints

HINT_STAGES = {
    1: "Stage 1 of 3: point to the key idea or concept only. One or two sentences, no code.",
    2: "Stage 2 of 3: describe the approach as numbered steps in plain words, no code.",
    3: "Stage 3 of 3: give pseudo-code or a code skeleton with gaps (`...`) for the key lines. Not a working solution.",
}


async def hint(db: AsyncSession, user: User, task: Task, language: str, code: str, stage: int, previous: list[str]) -> str:
    prev = "\n".join(f"- {h}" for h in previous) or "none"
    messages = [
        {"role": "system", "content": TEACHER.format(profile=await profile(db, user)) + "\n[feature:hint]"},
        {"role": "user", "content": f"{task_brief(task, language)}\n\nLearner's current code:\n```\n{code[:8000]}\n```\n"
         f"Hints already given:\n{prev}\n\n{HINT_STAGES[stage]} Build on the learner's code if it is on the right track. "
         'Reply with JSON: {"hint": "markdown text"}'},
    ]
    data = await ai.complete_json(messages, feature="hint", user_id=user.id, max_tokens=800)
    return strip_solutions(str(data.get("hint", "")).strip()[:2500], solved=False)


# ---------------------------------------------------------------- code review


async def review(db: AsyncSession, user: User, task: Task | None, language: str, code: str, solved: bool) -> dict:
    m = metrics(language, code)
    brief = task_brief(task, language) if task else f"Free code in {LANG_NAMES.get(language, language)} (no task)."
    messages = [
        {"role": "system", "content": TEACHER.format(profile=await profile(db, user)) + "\n[feature:review]"},
        {"role": "user", "content": f"{brief}\n\nCode to review:\n```\n{code[:12000]}\n```\nStatic metrics: {json.dumps(m, ensure_ascii=False)}\n\n"
         "Review code quality like a kind senior developer: readability, naming, structure, idiomatic style, edge cases, "
         "time and space complexity. " + ("" if solved else "The task is not solved yet: suggest improvements as directions, never the full corrected code. ") +
         'Reply with JSON: {"score": 1-10, "summary": "two sentences", "strengths": ["..."], '
         '"issues": [{"line": number|null, "severity": "info|warning|error", "category": "readability|naming|structure|performance|correctness|style", '
         '"message": "...", "suggestion": "..."}], "complexity": {"time": "O(...)", "space": "O(...)", "comment": "..."}, '
         '"next_steps": ["..."]}'},
    ]
    data = await ai.complete_json(messages, feature="review", user_id=user.id, max_tokens=2200)
    try:
        score = max(1, min(10, int(data.get("score", 5))))
    except (TypeError, ValueError):
        score = 5
    out = {
        "score": score,
        "summary": str(data.get("summary", ""))[:1000],
        "strengths": [str(s)[:300] for s in (data.get("strengths") or [])[:6]],
        "issues": [
            {"line": i.get("line") if isinstance(i.get("line"), int) else None,
             "severity": i.get("severity") if i.get("severity") in ("info", "warning", "error") else "info",
             "category": str(i.get("category", "style"))[:30], "message": str(i.get("message", ""))[:600],
             "suggestion": str(i.get("suggestion", ""))[:800]}
            for i in (data.get("issues") or [])[:10]
            if isinstance(i, dict)
        ],
        "complexity": {k: str((data.get("complexity") or {}).get(k, ""))[:300] for k in ("time", "space", "comment")},
        "next_steps": [str(s)[:300] for s in (data.get("next_steps") or [])[:5]],
    }
    return {**_clean(out, solved), "metrics": m, "notes": notes(language, m)}


# ---------------------------------------------------------------- exercise generation

GEN_LANGUAGES = ("python", "javascript", "typescript", "sql")
GEN_FORMAT = {
    "python": 'spec: {"function": "snake_case_name"}; tests: [{"args": [..], "expected": ..}]; starter: a def with the signature and `pass`.',
    "javascript": 'spec: {"function": "camelCaseName"}; tests: [{"args": [..], "expected": ..}]; starter/solution must `export function name(...)`.',
    "typescript": 'spec: {"function": "camelCaseName"}; tests: [{"args": [..], "expected": ..}]; starter/solution must `export function name(...): Type` with typed params.',
    "sql": 'spec: {"setup": "CREATE TABLE ...; INSERT ...;"} (SQLite); tests: [{"expected": {"columns": [..], "rows": [[..], ..]}}]; '
           "starter: a comment; solution: one SELECT query. Add `\"ordered\": true` in spec if the query uses ORDER BY.",
}


async def generate_exercise(db: AsyncSession, user: User, topic: str, language: str, difficulty: str, base: Task | None) -> Task:
    """Ask the model for a new exercise, validate it with the content schema and the judge, then save it for the learner."""
    if language not in GEN_LANGUAGES:
        raise ai.AIError("Генерация упражнений доступна для Python, JavaScript, TypeScript и SQL")
    based = f"\nIt should practise the same idea as this task, but be different:\n{task_brief(base, language)}" if base else ""
    messages = [
        {"role": "system", "content": TEACHER.format(profile=await profile(db, user)) + "\n[feature:generate]"},
        {"role": "user", "content": f"Create ONE new original practice exercise in {LANG_NAMES[language]} on the topic «{topic}», difficulty {difficulty}.{based}\n"
         f"Write title, statement and hints in Russian. Statement in Markdown with an example. {GEN_FORMAT[language]}\n"
         "Give 5-8 tests covering normal and edge cases; mark 2-3 of them \"hidden\": true. Give 2-3 progressive hints (no full code). "
         "The solution must pass all tests; the starter must not.\n"
         'Reply with JSON: {"title": "...", "statement": "...", "starter": "...", "solution": "...", "hints": ["..."], '
         '"tags": ["..."], "minutes": 10, "spec": {...}, "tests": [...]}'},
    ]
    last_error = ""
    for attempt in range(2):
        if attempt:
            messages = messages + [{"role": "user", "content": f"The previous exercise was rejected: {last_error}\nFix it and reply with the full JSON again."}]
        data = await ai.complete_json(messages, feature="generate", user_id=user.id, temperature=0.6, max_tokens=3500)
        try:
            model = TaskModel.model_validate({**{k: data.get(k) for k in ("title", "statement", "starter", "solution", "hints", "tags", "spec", "tests") if data.get(k) is not None},
                                              "language": language, "difficulty": difficulty, "minutes": int(data.get("minutes") or 15)})
        except (ValidationError, ValueError, TypeError) as exc:
            last_error = f"schema error: {str(exc)[:800]}"
            continue
        record = {"language": language, "spec": model.spec.model_dump(by_alias=True, exclude_none=True),
                  "tests": [t.model_dump(exclude_unset=True) for t in model.tests]}
        try:
            res = await judge.execute(judge.build_job(record, model.solution, include_hidden=True), model.solution)
        except judge.JudgeUnavailable as exc:
            raise ai.AIError(f"Не удалось проверить упражнение: {exc}") from exc
        if res.get("status") != "passed":
            last_error = "the reference solution fails the tests: " + _result_brief(res)[:800]
            continue
        from .seed import task_fields

        task = Task(slug=f"ai-{secrets.token_hex(5)}", kind="generated", owner_id=user.id, source="ai", category="generated",
                    **{**task_fields(model), "xp": max(5, model.reward() // 2)})
        db.add(task)
        await db.commit()
        await db.refresh(task)
        return task
    raise ai.AIError("ИИ не смог составить корректное упражнение с первого раза. Попробуйте ещё раз или выберите другую тему.")


# ---------------------------------------------------------------- personal roadmap


async def roadmap(db: AsyncSession, user: User, catalog: dict, hours_per_week: int, goal: str) -> dict:
    messages = [
        {"role": "system", "content": TEACHER.format(profile=await profile(db, user)) + "\n[feature:roadmap]"},
        {"role": "user", "content": f"Build a personal learning roadmap for this learner. Goal: {goal or user.goal or 'become a developer'}. "
         f"Available time: {hours_per_week} hours per week.\nCatalog of the platform (use only these refs):\n{json.dumps(catalog, ensure_ascii=False)[:9000]}\n\n"
         "Plan 4 to 8 weeks. Each week: a focus, 2-3 measurable goals and 3-6 items. Order items so each builds on the previous; "
         "skip what the learner already completed, revisit weak topics. Item types: course, lesson (ref = \"course-slug/lesson-slug\"), "
         "problem, project. Reasons in Russian, one sentence each.\n"
         'Reply with JSON: {"summary": "...", "weeks": [{"week": 1, "focus": "...", "goals": ["..."], '
         '"items": [{"type": "course|lesson|problem|project", "ref": "...", "title": "...", "why": "...", "minutes": 30}]}], '
         '"milestones": ["..."], "tips": ["..."]}'},
    ]
    data = await ai.complete_json(messages, feature="roadmap", user_id=user.id, temperature=0.4, max_tokens=3500)
    refs = {(i["type"], i["ref"]): i["title"] for i in catalog["refs"]}
    weeks = []
    for w in (data.get("weeks") or [])[:12]:
        if not isinstance(w, dict):
            continue
        items = []
        for it in (w.get("items") or [])[:8]:
            if not isinstance(it, dict):
                continue
            key = (it.get("type"), it.get("ref"))
            if key not in refs:
                continue  # the model invented something that does not exist on the platform
            items.append({"type": key[0], "ref": key[1], "title": refs[key], "why": str(it.get("why", ""))[:300],
                          "minutes": int(it.get("minutes") or 30) if str(it.get("minutes", "30")).isdigit() else 30})
        if items:
            weeks.append({"week": len(weeks) + 1, "focus": str(w.get("focus", ""))[:200],
                          "goals": [str(g)[:200] for g in (w.get("goals") or [])[:4]], "items": items})
    if not weeks:
        raise ai.AIError("ИИ вернул план без материалов платформы. Попробуйте ещё раз.")
    return {"summary": str(data.get("summary", ""))[:1200], "hours_per_week": hours_per_week, "goal": goal, "weeks": weeks,
            "milestones": [str(m)[:200] for m in (data.get("milestones") or [])[:6]],
            "tips": [str(t)[:300] for t in (data.get("tips") or [])[:6]]}


async def catalog_for_roadmap(db: AsyncSession, user: User) -> dict:
    from .learning import courses_with_progress

    courses = await courses_with_progress(db, user)
    refs = []
    lines = []
    for c in courses:
        refs.append({"type": "course", "ref": c["slug"], "title": c["title"]})
        lines.append({"course": c["slug"], "title": c["title"], "status": c["status"], "percent": c["percent"]})
    lessons = (await db.execute(select(Lesson, Course.slug).join(Course, Course.id == Lesson.course_id).where(Lesson.published.is_(True)))).all()
    for lesson, cslug in lessons:
        refs.append({"type": "lesson", "ref": f"{cslug}/{lesson.slug}", "title": lesson.title})
    problems = (await db.execute(select(Task).where(Task.kind == "problem", Task.published.is_(True), Task.owner_id.is_(None)))).scalars()
    plist = []
    for t in problems:
        refs.append({"type": "problem", "ref": t.slug, "title": t.title})
        plist.append(f"{t.slug} ({t.difficulty}, {t.category})")
    projects = (await db.execute(select(Project).where(Project.published.is_(True)))).scalars()
    prlist = []
    for p in projects:
        refs.append({"type": "project", "ref": p.slug, "title": p.title})
        prlist.append(f"{p.slug} ({p.language})")
    lesson_list = [f"{cs}/{lesson.slug}" for lesson, cs in lessons]
    return {"courses": lines, "lessons": lesson_list[:250], "problems": plist, "projects": prlist, "refs": refs}


# ---------------------------------------------------------------- chat


def chat_system(profile_text: str, mode: str, context: str) -> str:
    if mode == "interview":
        return (
            "You are a friendly but demanding technical interviewer on ITLearn running a mock interview. [feature:interview]\n"
            "Ask ONE question at a time (theory, then a small coding or design question). After the candidate answers, "
            "give short feedback: what was good, what was missing, a score from 1 to 5, then ask the next question. "
            "After 5-6 questions or when asked, give a summary with strengths, gaps and what to study. Reply in Russian.\n"
            f"Candidate profile: {profile_text}\n{context}"
        )
    return TEACHER.format(profile=profile_text) + "\n[feature:tutor]\n" + context


async def chat_context(db: AsyncSession, user: User, ctx: dict) -> tuple[str, bool]:
    """Extra system text for a conversation bound to a task, lesson or interview topic. Returns (text, task_solved)."""
    from ..models import TaskProgress

    text, solved = "", True
    if ctx.get("task_slug"):
        task = (await db.execute(select(Task).where(Task.slug == ctx["task_slug"]))).scalar_one_or_none()
        if task:
            p = (await db.execute(select(TaskProgress).where(TaskProgress.user_id == user.id, TaskProgress.task_id == task.id))).scalar_one_or_none()
            solved = bool(p and p.solved_at)
            text += f"\nThe conversation is about this practice task (solved by the learner: {'yes' if solved else 'NO, do not give the full solution'}):\n{task_brief(task, task.language)}"
            if ctx.get("code"):
                text += f"\nLearner code at the start of the chat:\n```\n{str(ctx['code'])[:6000]}\n```"
    if ctx.get("lesson_id"):
        try:
            lesson = await db.get(Lesson, uuid.UUID(str(ctx["lesson_id"])))
        except ValueError:
            lesson = None
        if lesson:
            text += f"\nThe learner is studying the lesson «{lesson.title}»:\n{lesson.theory[:4000]}"
    if ctx.get("topic"):
        text += f"\nTopic: {str(ctx['topic'])[:200]}"
    return text, solved


# ---------------------------------------------------------------- admin: lesson drafts


async def draft_lesson(user: User, topic: str, language: str, level: str, with_task: bool) -> dict:
    fmt = GEN_FORMAT.get(language, "")
    task_part = (
        f'"task": {{"title": "...", "language": "{language}", "difficulty": "easy", "statement": "...", "starter": "...", "solution": "...", '
        f'"hints": ["..."], "spec": {{...}}, "tests": [...]}}' if with_task and fmt else '"task": null'
    )
    messages = [
        {"role": "system", "content": "You help an author write original lessons for ITLearn, a programming school. [feature:draft]\n"
         "Write in Russian, simple words, short paragraphs, Markdown with small code examples. Original text only."},
        {"role": "user", "content": f"Draft a lesson on «{topic}» for {LANG_NAMES.get(language, language)} learners, level {level}. "
         "Theory 300-700 words: idea, analogy, syntax, example, common mistakes, summary. 3 quiz questions with 3-4 options and explanations. "
         + (f"A practice task. {fmt} Give 4-6 tests, 1-2 hidden. " if with_task and fmt else "")
         + 'Reply with JSON: {"slug": "kebab-case", "title": "...", "minutes": 10, "theory": "markdown", '
           f'"quiz": [{{"question": "...", "options": ["..."], "answer": 0, "explanation": "..."}}], {task_part}}}'},
    ]
    data = await ai.complete_json(messages, feature="draft", user_id=user.id, temperature=0.5, max_tokens=4000)
    if not data.get("task"):
        data.pop("task", None)
    try:
        lesson = LessonModel.model_validate({k: v for k, v in data.items() if k in ("slug", "title", "minutes", "theory", "quiz", "task")})
    except ValidationError as exc:
        return {"draft": data, "valid": False, "errors": [f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()[:10]]}
    return {"draft": lesson.model_dump(by_alias=True, exclude_none=True), "valid": True, "errors": []}
