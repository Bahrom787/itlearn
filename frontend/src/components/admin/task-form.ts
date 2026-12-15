/**
 * Form state of the task editor and its conversion to the admin API payload
 * (content_schema.Task / Problem). Client-side checks mirror content_schema so most
 * mistakes are caught before the request; the backend stays the source of truth.
 */

import type { ProblemContent, TaskContent, TaskMode, TaskSpec, TestCase } from "@/lib/admin-types";
import type { Difficulty, Language } from "@/lib/types";

import { SLUG_RE } from "./shared";
import { ALLOWED_MODES, DEFAULT_MODE, TEMPLATES } from "./task-templates";

export const XP_BY_DIFFICULTY: Record<Difficulty, number> = { easy: 20, medium: 40, hard: 80 };
export const VARIANT_LANGUAGES = ["python", "javascript", "typescript"] as const;

export type TaskForm = {
  /** Problems only (lesson tasks get <course>-<lesson>). */
  slug: string;
  category: string;
  interview: boolean;
  title: string;
  language: Language;
  difficulty: Difficulty;
  statement: string;
  starter: string;
  solution: string;
  hints: string[];
  tags: string[];
  /** null: by difficulty (20/40/80) */
  xp: number | null;
  minutes: number | null;
  /** JSON texts edited in the code editor */
  specText: string;
  testsText: string;
  variantsText: string;
};

export type TaskFieldErrors = Partial<Record<"slug" | "category" | "title" | "statement" | "solution" | "hints" | "xp" | "minutes" | "spec" | "tests" | "variants" | "starter", string>>;

const json = (v: unknown) => JSON.stringify(v, null, 2);

export function emptyTaskForm(language: Language = "python", withTemplate = true): TaskForm {
  const t = withTemplate ? TEMPLATES[language][0] : undefined;
  return {
    slug: "",
    category: "algorithms",
    interview: false,
    title: "",
    language,
    difficulty: "easy",
    statement: "",
    starter: t?.starter ?? "",
    solution: t?.solution ?? "",
    hints: [],
    tags: [],
    xp: null,
    minutes: 15,
    specText: json(t?.spec ?? {}),
    testsText: json(t?.tests ?? []),
    variantsText: "{}",
  };
}

/** Drops spec keys equal to their schema defaults so the JSON stays short. */
export function compactSpec(spec: TaskSpec): TaskSpec {
  const out: TaskSpec = {};
  for (const [k, v] of Object.entries(spec ?? {})) {
    if (v === null || v === undefined) continue;
    if ((k === "exports" || k === "arg_types") && Array.isArray(v) && v.length === 0) continue;
    if (k === "typecheck" && v === true) continue;
    if (k === "compare" && v === "exact") continue;
    out[k] = v;
  }
  return out;
}

export function taskFormFromContent(t: Partial<TaskContent> & Partial<Pick<ProblemContent, "slug" | "category" | "interview">>): TaskForm {
  const language = (t.language ?? "python") as Language;
  const difficulty = (t.difficulty ?? "easy") as Difficulty;
  const xp = typeof t.xp === "number" && t.xp !== XP_BY_DIFFICULTY[difficulty] ? t.xp : null;
  return {
    slug: t.slug ?? "",
    category: t.category ?? "algorithms",
    interview: Boolean(t.interview),
    title: t.title ?? "",
    language,
    difficulty,
    statement: t.statement ?? "",
    starter: t.starter ?? "",
    solution: t.solution ?? "",
    hints: [...(t.hints ?? [])],
    tags: [...(t.tags ?? [])],
    xp,
    minutes: t.minutes ?? 15,
    specText: json(compactSpec(t.spec ?? {})),
    testsText: json(t.tests ?? []),
    variantsText: json(t.variants ?? {}),
  };
}

type Parsed<T> = { value?: T; error?: string };

export function parseJson<T>(text: string, what: string): Parsed<T> {
  if (!text.trim()) return { error: `${what}: пусто` };
  try {
    return { value: JSON.parse(text) as T };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { error: `${what}: неверный JSON — ${msg}` };
  }
}

export function parseSpec(text: string): Parsed<TaskSpec> {
  const r = parseJson<TaskSpec>(text, "spec");
  if (r.value !== undefined && (typeof r.value !== "object" || r.value === null || Array.isArray(r.value))) return { error: "spec: должен быть объект { … }" };
  return r;
}

export function parseTests(text: string): Parsed<TestCase[]> {
  const r = parseJson<TestCase[]>(text, "tests");
  if (r.value !== undefined && !Array.isArray(r.value)) return { error: "tests: должен быть массив [ … ]" };
  if (r.value && r.value.some((t) => typeof t !== "object" || t === null || Array.isArray(t))) return { error: "tests: каждый тест — объект { … }" };
  return r;
}

export function effectiveMode(language: Language, spec: TaskSpec | undefined): TaskMode {
  return (spec?.mode as TaskMode | undefined) ?? DEFAULT_MODE[language];
}

/** Mirrors content_schema.Task._check_spec and field limits. */
export function validateTaskForm(f: TaskForm, opts: { problem?: boolean } = {}): TaskFieldErrors {
  const e: TaskFieldErrors = {};
  if (opts.problem) {
    if (!f.slug) e.slug = "Укажите slug";
    else if (!SLUG_RE.test(f.slug)) e.slug = "Только латиница в нижнем регистре, цифры и дефисы";
    if (!f.category) e.category = "Укажите категорию";
    else if (!SLUG_RE.test(f.category)) e.category = "Категория — slug: латиница, цифры, дефисы";
  }
  if (f.title.trim().length < 2) e.title = "Название — от 2 символов";
  else if (f.title.length > 200) e.title = "Название — до 200 символов";
  if (f.statement.trim().length < 10) e.statement = "Условие — от 10 символов";
  if (!f.solution.trim()) e.solution = "Нужно эталонное решение";
  if (f.hints.length > 6) e.hints = "Не больше 6 подсказок";
  else if (f.hints.some((h) => !h.trim())) e.hints = "Удалите пустые подсказки";
  if (f.xp !== null && (f.xp < 0 || f.xp > 500)) e.xp = "XP от 0 до 500";
  if (f.minutes === null || f.minutes < 1 || f.minutes > 240) e.minutes = "От 1 до 240 минут";

  const spec = parseSpec(f.specText);
  const tests = parseTests(f.testsText);
  if (spec.error) e.spec = spec.error;
  if (tests.error) e.tests = tests.error;
  const mode = effectiveMode(f.language, spec.value);
  if (spec.value) {
    if (!ALLOWED_MODES[f.language].includes(mode)) e.spec = `mode «${mode}» недоступен для ${f.language}: ${ALLOWED_MODES[f.language].join(", ")}`;
    else if (mode === "function" && !spec.value.function) e.spec = "spec.function: укажите имя проверяемой функции";
    else if (mode === "class" && !spec.value.class) e.spec = "spec.class: укажите имя проверяемого класса";
    else if (f.language === "css" && !spec.value.html) e.spec = "spec.html: для CSS-задачи нужна разметка";
    else if (f.language === "sql" && !spec.value.setup) e.spec = "spec.setup: для SQL-задачи нужны таблицы и данные";
  }
  if (tests.value && !e.tests) {
    const list = tests.value;
    if (!list.length) e.tests = "Нужен хотя бы один тест";
    else if (list.length > 60) e.tests = "Не больше 60 тестов";
    else if (!list.some((t) => !t.hidden)) e.tests = "Хотя бы один тест должен быть открытым (hidden: false)";
    else {
      for (let i = 0; i < list.length && !e.tests; i++) {
        const t = list[i];
        const where = `Тест ${i + 1}`;
        if (mode === "function" && t.args === undefined && t.args_expr === undefined) e.tests = `${where}: нужен args или args_expr`;
        else if (mode === "function" && !("expected" in t) && t.expected_expr === undefined) e.tests = `${where}: нужен expected`;
        else if (mode === "class" && (!Array.isArray(t.ops) || !t.ops.length || !Array.isArray(t.expected) || (t.expected as unknown[]).length !== t.ops.length))
          e.tests = `${where}: для class нужны ops и expected той же длины`;
        else if (mode === "io" && typeof t.expected_stdout !== "string") e.tests = `${where}: нужен expected_stdout`;
        else if ((mode === "render" || mode === "checks" || mode === "shell") && (!Array.isArray(t.checks) || !t.checks.length)) e.tests = `${where}: нужен непустой checks`;
        else if (mode === "query" && (typeof t.expected !== "object" || t.expected === null || Array.isArray(t.expected))) e.tests = `${where}: для SQL нужен expected: {columns?, rows}`;
      }
    }
  }
  const variants = parseJson<Record<string, unknown>>(f.variantsText || "{}", "variants");
  if (variants.error) e.variants = variants.error;
  else if (variants.value && Object.keys(variants.value).length) {
    const v = variants.value;
    if (typeof v !== "object" || Array.isArray(v)) e.variants = "variants: должен быть объект { язык: {…} }";
    else if (!["function", "class", "io"].includes(mode) || !(VARIANT_LANGUAGES as readonly string[]).includes(f.language))
      e.variants = "Другие языки возможны только для задач-функций, классов и ввода/вывода на Python/JS/TS";
    else if (f.language in v) e.variants = "Не дублируйте основной язык задачи в variants";
    else if (Object.keys(v).some((k) => !(VARIANT_LANGUAGES as readonly string[]).includes(k))) e.variants = "variants: допустимы только python, javascript, typescript";
    else if (Object.values(v).some((x) => !x || typeof x !== "object" || !(x as { solution?: string }).solution)) e.variants = "variants: у каждого языка нужно solution";
  }
  return e;
}

/** Payload for the API. Call after validateTaskForm returned no errors (JSON is parsed again here). */
export function taskFormToContent(f: TaskForm): TaskContent {
  const spec = parseSpec(f.specText).value ?? {};
  const tests = parseTests(f.testsText).value ?? [];
  const variants = parseJson<TaskContent["variants"]>(f.variantsText || "{}", "variants").value ?? {};
  const out: TaskContent = {
    title: f.title.trim(),
    language: f.language,
    difficulty: f.difficulty,
    statement: f.statement,
    starter: f.starter,
    solution: f.solution,
    hints: f.hints.map((h) => h.trim()).filter(Boolean),
    tags: f.tags,
    minutes: f.minutes ?? 15,
    spec,
    tests,
  };
  if (f.xp !== null) out.xp = f.xp;
  if (variants && Object.keys(variants).length) out.variants = variants;
  return out;
}

export function taskFormToProblem(f: TaskForm): ProblemContent {
  return { ...taskFormToContent(f), slug: f.slug, category: f.category, interview: f.interview };
}

export const hasErrors = (e: object) => Object.values(e).some(Boolean);
