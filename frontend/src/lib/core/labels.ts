import type { CourseStatus, LessonStatus } from "@/lib/core-types";
import type { SkillLevel } from "@/lib/types";

/** The nine learning directions of the platform (key = CourseIcon icon / course.language). */
export const DIRECTIONS: { key: string; label: string; color: string; blurb: string }[] = [
  { key: "html", label: "HTML", color: "#f97316", blurb: "Разметка и семантика страниц" },
  { key: "css", label: "CSS", color: "#3b82f6", blurb: "Сетки, flexbox и адаптивность" },
  { key: "javascript", label: "JavaScript", color: "#eab308", blurb: "Логика, DOM и асинхронность" },
  { key: "typescript", label: "TypeScript", color: "#2563eb", blurb: "Типы, которые ловят ошибки заранее" },
  { key: "react", label: "React", color: "#06b6d4", blurb: "Компоненты, состояние и хуки" },
  { key: "python", label: "Python", color: "#22c55e", blurb: "Синтаксис, функции и структуры данных" },
  { key: "sql", label: "SQL", color: "#a855f7", blurb: "Запросы, JOIN и агрегаты" },
  { key: "git", label: "Git", color: "#ef4444", blurb: "Коммиты, ветки и слияния" },
  { key: "algorithms", label: "Алгоритмы", color: "#ec4899", blurb: "Сложность, сортировки и поиск" },
];

export const DIRECTION_LABELS: Record<string, string> = Object.fromEntries(DIRECTIONS.map((d) => [d.key, d.label]));
export const DIRECTION_COLORS: Record<string, string> = Object.fromEntries(DIRECTIONS.map((d) => [d.key, d.color]));

const ICON_KEYS = new Set(DIRECTIONS.map((d) => d.key));

/** Icon key for CourseIcon: the course's own icon when known, else its language. */
export function courseIconKey(c: { icon?: string | null; language?: string | null }): string {
  if (c.icon && ICON_KEYS.has(c.icon)) return c.icon;
  return c.language ?? "code";
}

export const SKILL_LABELS: Record<SkillLevel, string> = {
  beginner: "Начальный",
  intermediate: "Средний",
  advanced: "Продвинутый",
};

export const COURSE_STATUS: Record<CourseStatus, { label: string; variant: "success" | "default" | "secondary" | "outline" }> = {
  completed: { label: "Пройден", variant: "success" },
  in_progress: { label: "В процессе", variant: "default" },
  available: { label: "Доступен", variant: "secondary" },
  locked: { label: "Закрыт", variant: "outline" },
};

export const LESSON_STATUS: Record<LessonStatus, string> = {
  completed: "Пройден",
  in_progress: "Начат",
  new: "Не начат",
};

/** Tailwind classes for difficulty chips. */
export const DIFFICULTY_TONE: Record<string, string> = {
  easy: "bg-success/15 text-success",
  medium: "bg-warning/20 text-highlight-foreground dark:text-warning",
  hard: "bg-destructive/15 text-destructive",
};

/** Lesson page URL (built by another part of the app). */
export const lessonHref = (course: string, lesson: string) => `/courses/${course}/lessons/${lesson}`;
export const problemHref = (slug: string) => `/problems/${slug}`;
