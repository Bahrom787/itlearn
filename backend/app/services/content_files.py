"""Loads the YAML learning content from backend/app/content (format: docs/CONTENT.md)."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import yaml
from pydantic import ValidationError

from ..content_schema import Course, InterviewTrack, PathFile, Problem, ProblemFile, Project, Task, task_slug
from ..content_schema import Path as LearningPath

CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"


class ContentError(Exception):
    pass


@dataclass
class ContentBundle:
    courses: list[Course] = field(default_factory=list)
    problems: list[Problem] = field(default_factory=list)
    projects: list[Project] = field(default_factory=list)
    interview: list[InterviewTrack] = field(default_factory=list)
    paths: list[LearningPath] = field(default_factory=list)

    def all_tasks(self) -> list[tuple[str, str, Task]]:
        """(slug, where, task) for every task in the bundle."""
        out: list[tuple[str, str, Task]] = []
        for c in self.courses:
            for m in c.modules:
                for lesson in m.lessons:
                    if lesson.task:
                        out.append((lesson.task.slug or task_slug(c.slug, lesson.slug), f"курс {c.slug} / {lesson.slug}", lesson.task))
        for p in self.problems:
            out.append((p.slug, f"задача {p.slug}", p))
        for pr in self.projects:
            for i, step in enumerate(pr.steps):
                out.append((step.task.slug or f"{pr.slug}-step-{i + 1}", f"проект {pr.slug} / шаг {i + 1}", step.task))
        return out


def _read(path: Path) -> dict:
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        raise ContentError(f"{path.name}: ошибка YAML: {exc}") from exc
    if not isinstance(data, dict):
        raise ContentError(f"{path.name}: ожидается словарь верхнего уровня")
    return data


def _fmt(path: Path, exc: ValidationError) -> str:
    lines = [f"{path.relative_to(CONTENT_DIR.parent)}:"]
    for e in exc.errors()[:15]:
        loc = ".".join(str(x) for x in e["loc"])
        lines.append(f"  {loc}: {e['msg']}")
    return "\n".join(lines)


def load_bundle(root: Path = CONTENT_DIR, only_files: list[Path] | None = None) -> ContentBundle:
    """Load all content. With only_files, load just those files (partial check, used by authors)."""
    bundle = ContentBundle()
    errors: list[str] = []
    wanted = {p.resolve() for p in only_files} if only_files else None

    def load(sub: str, model, target: list, many_key: str | None = None) -> None:
        for path in sorted((root / sub).glob("*.y*ml")):
            if wanted is not None and path.resolve() not in wanted:
                continue
            try:
                data = _read(path)
                if many_key:
                    target.extend(getattr(model.model_validate(data), many_key))
                else:
                    target.append(model.model_validate(data))
            except ValidationError as exc:
                errors.append(_fmt(path, exc))
            except ContentError as exc:
                errors.append(str(exc))

    load("courses", Course, bundle.courses)
    load("problems", ProblemFile, bundle.problems, "problems")
    load("projects", Project, bundle.projects)
    load("interview", InterviewTrack, bundle.interview)
    paths_file = root / "paths.yaml"
    if paths_file.exists() and (wanted is None or paths_file.resolve() in wanted):
        try:
            bundle.paths = PathFile.model_validate(_read(paths_file)).paths
        except ValidationError as exc:
            errors.append(_fmt(paths_file, exc))
    if errors:
        raise ContentError("\n".join(errors))
    cross_check(bundle, partial=wanted is not None)
    return bundle


def cross_check(bundle: ContentBundle, partial: bool = False) -> None:
    errors: list[str] = []
    seen: dict[str, str] = {}
    for slug, where, _ in bundle.all_tasks():
        if slug in seen:
            errors.append(f"Повторяющийся slug задачи «{slug}»: {seen[slug]} и {where}")
        seen[slug] = where
    course_slugs = {c.slug for c in bundle.courses}
    if len(course_slugs) != len(bundle.courses):
        errors.append("Повторяющиеся slug курсов")
    for c in bundle.courses:
        lesson_slugs = [lesson.slug for m in c.modules for lesson in m.lessons]
        if len(set(lesson_slugs)) != len(lesson_slugs):
            errors.append(f"Курс {c.slug}: повторяющиеся slug уроков")
        for pre in c.prerequisites:
            if pre not in course_slugs and not partial:
                errors.append(f"Курс {c.slug}: неизвестный prerequisite «{pre}»")
    problem_slugs = {p.slug for p in bundle.problems}
    for t in bundle.interview:
        for p in t.problems:
            if p not in problem_slugs and not partial:
                errors.append(f"Собеседование {t.slug}: неизвестная задача «{p}»")
    for p in bundle.paths:
        for c in p.courses:
            if c not in course_slugs and not partial:
                errors.append(f"Путь {p.slug}: неизвестный курс «{c}»")
    if len({p.slug for p in bundle.projects}) != len(bundle.projects):
        errors.append("Повторяющиеся slug проектов")
    if errors:
        raise ContentError("\n".join(errors))


def task_record(task: Task, language: str | None = None) -> dict:
    """The parts of a task the judge needs (as stored in the database), optionally for a variant language."""
    spec = task.spec.model_dump(by_alias=True, exclude_none=True)
    lang = language or task.language
    if lang != task.language:
        v = task.variants[lang]
        if v.function:
            spec["function"] = v.function
        if v.class_:
            spec["class"] = v.class_
    return {"language": lang, "spec": spec, "tests": [t.model_dump(exclude_unset=True) for t in task.tests]}


_slug_cache: dict = {}


def file_slugs(root: Path = CONTENT_DIR) -> dict[str, set[str]]:
    """Slugs that exist in the content files: courses, "course/lesson" pairs and standalone problems.

    Used by the admin panel so that a record which still lives in the files cannot be deleted
    (it would come back on the next seed), even after it was edited in the admin panel.
    Cached until any content file changes.
    """
    files = sorted(root.rglob("*.y*ml"))
    key = tuple((str(p), p.stat().st_mtime_ns) for p in files)
    if _slug_cache.get("key") != key:
        out: dict[str, set[str]] = {"courses": set(), "lessons": set(), "problems": set()}
        for path in files:
            try:
                data = _read(path)
            except Exception:  # noqa: BLE001 - a broken file must not break the admin panel
                continue
            sub = path.parent.name
            if sub == "courses" and isinstance(data, dict):
                out["courses"].add(str(data.get("slug")))
                for m in data.get("modules") or []:
                    for lesson in (m or {}).get("lessons") or []:
                        out["lessons"].add(f"{data.get('slug')}/{lesson.get('slug')}")
            elif sub == "problems":
                items = data.get("problems", []) if isinstance(data, dict) else data or []
                out["problems"].update(str(p.get("slug")) for p in items if isinstance(p, dict))
        _slug_cache.update(key=key, value=out)
    return _slug_cache["value"]
