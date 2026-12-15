import { ApiError } from "@/lib/api";
import type { Difficulty } from "@/lib/types";
import { DIFFICULTY_LABELS, LANGUAGE_LABELS } from "@/lib/utils";

import type { PublicTest, RunStatus } from "../practice-types";

export const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

export function difficultyLabel(d: string): string {
  return DIFFICULTY_LABELS[d as Difficulty] ?? d;
}

/** Tailwind classes for the difficulty badge / text. */
export const DIFFICULTY_TONE: Record<string, string> = {
  easy: "bg-success/12 text-success ring-success/25",
  medium: "bg-warning/15 text-highlight-foreground ring-warning/30 dark:text-warning",
  hard: "bg-destructive/12 text-destructive ring-destructive/25",
};

export function languageLabel(lang: string): string {
  return LANGUAGE_LABELS[lang] ?? lang;
}

const CATEGORY_LABELS: Record<string, string> = {
  basics: "Основы",
  arrays: "Массивы",
  strings: "Строки",
  hash: "Хеш-таблицы",
  hashing: "Хеш-таблицы",
  "hash-tables": "Хеш-таблицы",
  "two-pointers": "Два указателя",
  "sliding-window": "Скользящее окно",
  stack: "Стек",
  queue: "Очередь",
  "linked-list": "Связные списки",
  "linked-lists": "Связные списки",
  trees: "Деревья",
  tree: "Деревья",
  graphs: "Графы",
  graph: "Графы",
  dp: "Динамическое программирование",
  "dynamic-programming": "Динамическое программирование",
  greedy: "Жадные алгоритмы",
  sorting: "Сортировка",
  search: "Поиск",
  "binary-search": "Бинарный поиск",
  recursion: "Рекурсия",
  math: "Математика",
  bits: "Битовые операции",
  sql: "SQL",
  web: "Веб",
  html: "HTML",
  css: "CSS",
  react: "React",
  dom: "DOM",
  async: "Асинхронность",
  oop: "ООП",
  classes: "Классы",
  "data-structures": "Структуры данных",
  git: "Git",
  other: "Другое",
};

export function categoryLabel(slug: string | null | undefined): string {
  if (!slug) return "Без категории";
  return CATEGORY_LABELS[slug] ?? slug.replace(/[-_]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export type RunStatusMeta = { label: string; tone: "success" | "destructive" | "warning" | "muted" };

export function runStatusMeta(status: RunStatus): RunStatusMeta {
  switch (status) {
    case "passed":
      return { label: "Все тесты пройдены", tone: "success" };
    case "failed":
      return { label: "Есть непройденные тесты", tone: "destructive" };
    case "timeout":
      return { label: "Превышено время", tone: "warning" };
    case "compile_error":
      return { label: "Ошибка компиляции", tone: "destructive" };
    case "error":
      return { label: "Ошибка выполнения", tone: "destructive" };
    default:
      return { label: status, tone: "muted" };
  }
}

export function shortStatus(status: RunStatus): string {
  switch (status) {
    case "passed":
      return "Принято";
    case "failed":
      return "Неверно";
    case "timeout":
      return "Время";
    case "compile_error":
      return "Компиляция";
    case "error":
      return "Ошибка";
    default:
      return status;
  }
}

/** JSON-ish rendering of a test value, like the judge does. */
export function show(value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return JSON.stringify(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function tableText(v: unknown): string | null {
  if (!v || typeof v !== "object" || !("rows" in v)) return null;
  const t = v as { rows?: unknown[][]; columns?: string[] };
  const lines: string[] = [];
  if (t.columns?.length) lines.push(t.columns.join(" | "));
  for (const r of t.rows ?? []) lines.push((Array.isArray(r) ? r : [r]).map((c) => (c === null ? "NULL" : String(c))).join(" | "));
  return lines.join("\n");
}

/** Input / expected of a public test as text rows for the "tests" preview. */
export function describeTest(t: PublicTest): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (t.args) rows.push({ label: "Аргументы", value: t.args.map((a) => show(a)).join(", ") });
  if (t.args_expr) rows.push({ label: "Аргументы", value: `(большой ввод) ${t.args_expr}` });
  if (t.ops) rows.push({ label: "Операции", value: show(t.ops) });
  if (t.props || t.events) rows.push({ label: "Пропсы и события", value: show({ props: t.props ?? {}, events: t.events ?? [] }) });
  if (t.stdin !== undefined) rows.push({ label: "Ввод (stdin)", value: t.stdin || "(пусто)" });
  if (t.expected !== undefined) rows.push({ label: "Ожидается", value: tableText(t.expected) ?? show(t.expected) });
  if (t.expected_expr) rows.push({ label: "Ожидается", value: t.expected_expr });
  if (t.expected_stdout !== undefined) rows.push({ label: "Ожидаемый вывод", value: t.expected_stdout || "(пусто)" });
  return rows;
}

/** Friendly text for any thrown value. */
export function errorText(e: unknown, fallback = "Что-то пошло не так"): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error && e.message) return e.message.includes("fetch") ? "Нет связи с сервером. Проверьте подключение." : e.message;
  return fallback;
}

/** True for errors that mean "AI is not configured / unavailable" (503) or the model failed (502). */
export function isAiUnavailable(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 503 || e.status === 502);
}

export const HINT_PENALTY = 0.15;
export const MIN_REWARD_SHARE = 0.4;

/** Estimated reward after `hintsUsed` hints (mirrors services/tasks.py task_reward; the server value wins). */
export function estimateReward(xp: number, hintsUsed: number): number {
  return Math.round(xp * Math.max(MIN_REWARD_SHARE, 1 - HINT_PENALTY * hintsUsed));
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms} мс`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} с`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Languages the AI exercise generator accepts (routers/tutor.py ExerciseIn). */
export const GENERATOR_LANGUAGES = ["python", "javascript", "typescript", "sql"] as const;

export const LEVEL_LABELS: Record<string, string> = { beginner: "Для начинающих", intermediate: "Средний уровень", advanced: "Продвинутый" };
