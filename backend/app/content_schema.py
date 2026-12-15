"""Schema of the learning content kept in backend/app/content/**/*.yaml (see docs/CONTENT.md).

The same models validate content created in the admin panel, so an admin cannot save a task
that the judge cannot run.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Language = Literal["python", "javascript", "typescript", "react", "html", "css", "sql", "git"]
Difficulty = Literal["easy", "medium", "hard"]
Level = Literal["beginner", "intermediate", "advanced"]
SLUG = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"

LANGUAGES: tuple[str, ...] = ("python", "javascript", "typescript", "react", "html", "css", "sql", "git")
DEFAULT_MODE = {"python": "function", "javascript": "function", "typescript": "function", "react": "render",
                "html": "checks", "css": "checks", "sql": "query", "git": "shell"}
ALLOWED_MODES = {
    "python": {"function", "class", "io"},
    "javascript": {"function", "class", "io"},
    "typescript": {"function", "class", "io"},
    "react": {"render", "function"},
    "html": {"checks"},
    "css": {"checks"},
    "sql": {"query"},
    "git": {"shell"},
}
XP_BY_DIFFICULTY = {"easy": 20, "medium": 40, "hard": 80}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class TaskSpec(Strict):
    mode: str | None = None
    function: str | None = None
    class_: str | None = Field(default=None, alias="class")
    component: str | None = None
    exports: list[str] = Field(default_factory=list)
    arg_types: list[str | None] = Field(default_factory=list)
    return_type: str | None = None
    compare: Literal["exact", "unordered", "unordered_deep", "text"] = "exact"
    tolerance: float | None = None
    time_limit_ms: int | None = Field(default=None, ge=100, le=15000)
    typecheck: bool = True
    html: str | None = None  # CSS tasks: fixed markup for checks and preview
    setup: str | None = None  # SQL: schema + data; git: shell commands before the learner script
    ordered: bool | None = None  # SQL: row order matters


class TestCase(Strict):
    name: str | None = None
    hidden: bool = False
    # function mode
    args: list[Any] | None = None
    args_expr: str | None = None
    expected: Any = None
    expected_expr: str | None = None
    compare: Literal["exact", "unordered", "unordered_deep", "text"] | None = None
    # class mode
    ops: list[list[Any]] | None = None
    # io mode
    stdin: str | None = None
    expected_stdout: str | None = None
    # react render mode
    component: str | None = None
    props: dict[str, Any] | None = None
    events: list[dict[str, Any]] | None = None
    # html/css/react checks, git checks
    checks: list[dict[str, Any]] | None = None
    # sql / git
    setup: str | None = None
    check: str | None = None
    ordered: bool | None = None


class QuizQuestion(Strict):
    question: str = Field(min_length=3)
    options: list[str] = Field(min_length=2, max_length=6)
    answer: int = Field(ge=0)
    explanation: str = ""

    @model_validator(mode="after")
    def _answer_in_range(self):
        if self.answer >= len(self.options):
            raise ValueError("answer: индекс правильного варианта вне списка options")
        return self


class Variant(Strict):
    """The same task in another language (function/class/io tasks only): same tests, own starter/solution."""

    starter: str = ""
    solution: str = Field(min_length=1)
    function: str | None = None  # defaults to spec.function (e.g. twoSum instead of two_sum)
    class_: str | None = Field(default=None, alias="class")


class Task(Strict):
    slug: str | None = Field(default=None, pattern=SLUG)
    title: str = Field(min_length=2, max_length=200)
    language: Language
    difficulty: Difficulty = "easy"
    statement: str = Field(min_length=10)
    starter: str = ""
    solution: str = Field(min_length=1)
    hints: list[str] = Field(default_factory=list, max_length=6)
    tags: list[str] = Field(default_factory=list)
    xp: int | None = Field(default=None, ge=0, le=500)
    minutes: int = Field(default=15, ge=1, le=240)
    spec: TaskSpec = Field(default_factory=TaskSpec)
    tests: list[TestCase] = Field(min_length=1, max_length=60)
    variants: dict[Literal["python", "javascript", "typescript"], Variant] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _check_spec(self):
        mode = self.spec.mode or DEFAULT_MODE[self.language]
        if mode not in ALLOWED_MODES[self.language]:
            raise ValueError(f"mode «{mode}» недоступен для языка {self.language}")
        self.spec.mode = mode
        if mode == "function" and not self.spec.function:
            raise ValueError("spec.function: укажите имя проверяемой функции")
        if mode == "class" and not self.spec.class_:
            raise ValueError("spec.class: укажите имя проверяемого класса")
        if self.language == "css" and not self.spec.html:
            raise ValueError("spec.html: для CSS-задачи нужна разметка для предпросмотра")
        if self.language == "sql" and not self.spec.setup:
            raise ValueError("spec.setup: для SQL-задачи нужны таблицы и данные")
        for i, t in enumerate(self.tests):
            where = f"tests[{i}]"
            if mode == "function" and t.args is None and t.args_expr is None:
                raise ValueError(f"{where}: нужен args или args_expr")
            if mode == "function" and t.expected is None and t.expected_expr is None and "expected" not in t.model_fields_set:
                raise ValueError(f"{where}: нужен expected")
            if mode == "class" and (not t.ops or not isinstance(t.expected, list) or len(t.expected) != len(t.ops)):
                raise ValueError(f"{where}: для class нужны ops и expected той же длины")
            if mode == "io" and t.expected_stdout is None:
                raise ValueError(f"{where}: нужен expected_stdout")
            if mode in ("render", "checks", "shell") and not t.checks:
                raise ValueError(f"{where}: нужен непустой checks")
            if mode == "query" and not isinstance(t.expected, dict):
                raise ValueError(f"{where}: для SQL нужен expected: {{columns?, rows}}")
        if self.variants:
            if mode not in ("function", "class", "io") or self.language not in ("python", "javascript", "typescript"):
                raise ValueError("variants: другие языки возможны только для задач-функций, классов и ввода/вывода")
            if self.language in self.variants:
                raise ValueError("variants: не дублируйте основной язык задачи")
        if not any(not t.hidden for t in self.tests):
            raise ValueError("Хотя бы один тест должен быть открытым (hidden: false)")
        return self

    def reward(self) -> int:
        return self.xp if self.xp is not None else XP_BY_DIFFICULTY[self.difficulty]


class Lesson(Strict):
    slug: str = Field(pattern=SLUG)
    title: str = Field(min_length=2, max_length=200)
    minutes: int = Field(default=10, ge=1, le=240)
    xp: int = Field(default=10, ge=0, le=200)
    theory: str = Field(min_length=20)
    quiz: list[QuizQuestion] = Field(default_factory=list)
    task: Task | None = None


class Module(Strict):
    title: str = Field(min_length=2)
    description: str = ""
    lessons: list[Lesson] = Field(min_length=1)


class Course(Strict):
    slug: str = Field(pattern=SLUG)
    title: str = Field(min_length=2, max_length=120)
    short: str = Field(min_length=5, max_length=300)
    description: str = ""
    language: Language | Literal["algorithms"]
    level: Level = "beginner"
    color: str = Field(default="#6366f1", pattern=r"^#[0-9a-fA-F]{6}$")
    icon: str = ""  # empty: the course language is used
    order: int = 100
    prerequisites: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    outcomes: list[str] = Field(default_factory=list)
    modules: list[Module] = Field(min_length=1)

    @model_validator(mode="after")
    def _default_icon(self):
        if not self.icon:
            self.icon = self.language
        return self


class Problem(Task):
    slug: str = Field(pattern=SLUG)  # required for standalone problems
    category: str = Field(default="algorithms", pattern=SLUG)
    interview: bool = False


class ProblemFile(Strict):
    problems: list[Problem] = Field(min_length=1)


class ProjectStep(Strict):
    title: str = Field(min_length=2)
    task: Task


class Project(Strict):
    slug: str = Field(pattern=SLUG)
    title: str = Field(min_length=2, max_length=120)
    summary: str = Field(min_length=5, max_length=300)
    description: str = Field(min_length=20)
    language: Language
    level: Level = "beginner"
    color: str = Field(default="#0ea5e9", pattern=r"^#[0-9a-fA-F]{6}$")
    tags: list[str] = Field(default_factory=list)
    xp_bonus: int = Field(default=100, ge=0, le=1000)
    steps: list[ProjectStep] = Field(min_length=2, max_length=12)


class InterviewQuestion(Strict):
    question: str = Field(min_length=5)
    answer: str = Field(min_length=10)
    tags: list[str] = Field(default_factory=list)
    level: Level = "beginner"


class InterviewTrack(Strict):
    slug: str = Field(pattern=SLUG)
    title: str = Field(min_length=2)
    description: str = Field(min_length=10)
    topic: str = Field(pattern=SLUG)
    level: Level = "intermediate"
    order: int = 100
    tips: str = ""
    questions: list[InterviewQuestion] = Field(default_factory=list)
    problems: list[str] = Field(default_factory=list)  # problem slugs


class Path(Strict):
    slug: str = Field(pattern=SLUG)
    title: str
    description: str
    courses: list[str] = Field(min_length=1)


class PathFile(Strict):
    paths: list[Path] = Field(min_length=1)


def task_slug(course_slug: str, lesson_slug: str) -> str:
    return f"{course_slug}-{lesson_slug}"

