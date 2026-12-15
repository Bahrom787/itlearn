"use client";

import { AlertTriangle, ArrowDown, ArrowUp, FileText, PenLine, Plus, X } from "lucide-react";
import * as React from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ContentSource, CourseLanguage } from "@/lib/admin-types";
import type { Language, SkillLevel } from "@/lib/types";
import { cn, LANGUAGE_LABELS } from "@/lib/utils";

export const LANGUAGES: Language[] = ["python", "javascript", "typescript", "react", "html", "css", "sql", "git"];
export const COURSE_LANGUAGES: CourseLanguage[] = [...LANGUAGES, "algorithms"];
export const LEVEL_LABELS: Record<SkillLevel, string> = { beginner: "Начальный", intermediate: "Средний", advanced: "Продвинутый" };
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const FEATURE_LABELS: Record<string, string> = {
  tutor: "Чат с преподавателем",
  hint: "Подсказки",
  review: "Разбор кода",
  explain: "Объяснения",
  analyze: "Анализ ошибок",
  generate: "Генерация задач",
  roadmap: "Дорожная карта",
  draft: "Черновики уроков",
  interview: "Собеседования",
};

export function featureLabel(feature: string): string {
  return FEATURE_LABELS[feature] ?? feature;
}

export function languageLabel(lang: string): string {
  return lang === "algorithms" ? "Алгоритмы" : (LANGUAGE_LABELS[lang] ?? lang);
}

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n",
  о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "",
  э: "e", ю: "yu", я: "ya",
};

/** "Циклы for и while" → "tsikly-for-i-while" (valid content slug). */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .split("")
    .map((ch) => TRANSLIT[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export function downloadText(filename: string, text: string, type = "text/yaml;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// ------------------------------------------------------------------ badges

export function SourceBadge({ source }: { source: ContentSource }) {
  const file = source === "file";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className="gap-1 font-normal text-muted-foreground">
          {file ? <FileText className="size-3" /> : <PenLine className="size-3" />}
          {file ? "из файлов" : "админка"}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        {file
          ? "Загружено из backend/app/content. Удалить нельзя (вернётся при следующей загрузке контента) — можно снять с публикации."
          : "Создано или изменено в админ-панели. Повторная загрузка файлов контента эту запись не перезапишет."}
      </TooltipContent>
    </Tooltip>
  );
}

export function PublishedBadge({ published }: { published: boolean }) {
  return published ? <Badge variant="success">опубликовано</Badge> : <Badge variant="secondary">черновик</Badge>;
}

const DIFF_VARIANT = { easy: "success", medium: "warning", hard: "destructive" } as const;
const DIFF_LABEL = { easy: "Лёгкая", medium: "Средняя", hard: "Сложная" } as const;

export function DifficultyBadge({ difficulty }: { difficulty: keyof typeof DIFF_LABEL }) {
  return <Badge variant={DIFF_VARIANT[difficulty] ?? "secondary"}>{DIFF_LABEL[difficulty] ?? difficulty}</Badge>;
}

// ------------------------------------------------------------------ form helpers

export function Field({
  label,
  htmlFor,
  error,
  hint,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  error?: string | null;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Numeric input that keeps an empty string while typing; reports numbers (or null when empty). */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  placeholder,
  id,
  className,
  invalid,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  placeholder?: string;
  id?: string;
  className?: string;
  invalid?: boolean;
}) {
  return (
    <Input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      placeholder={placeholder}
      value={value ?? ""}
      aria-invalid={invalid || undefined}
      className={cn("tabular-nums", className)}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === "") return onChange(null);
        const n = Number(raw);
        if (Number.isFinite(n)) onChange(Math.trunc(n));
      }}
    />
  );
}

export function ErrorsAlert({ title = "Исправьте ошибки", errors, className }: { title?: string; errors: string[]; className?: string }) {
  if (!errors.length) return null;
  return (
    <Alert variant="destructive" className={className}>
      <AlertTriangle />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {errors.slice(0, 20).map((e, i) => (
            <li key={i} className="break-words">
              {e}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** Chips input: Enter or comma adds a value, Backspace on empty input removes the last one. */
export function TagInput({
  value,
  onChange,
  placeholder = "Добавьте и нажмите Enter",
  suggestions,
  id,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  id?: string;
}) {
  const [draft, setDraft] = React.useState("");
  const listId = React.useId();
  function add(raw: string) {
    const items = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((s) => !value.includes(s));
    if (items.length) onChange([...value, ...items]);
    setDraft("");
  }
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5 text-sm shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30">
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
          {t}
          <button type="button" aria-label={`Удалить ${t}`} className="text-muted-foreground hover:text-foreground" onClick={() => onChange(value.filter((x) => x !== t))}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        list={suggestions?.length ? listId : undefined}
        className="min-w-28 flex-1 bg-transparent px-1 outline-none placeholder:text-muted-foreground"
        value={draft}
        placeholder={value.length ? "" : placeholder}
        onChange={(e) => {
          if (e.target.value.endsWith(",")) add(e.target.value);
          else setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => draft && add(draft)}
      />
      {suggestions?.length ? (
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      ) : null}
    </div>
  );
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Ordered list of text items (hints, outcomes): edit, reorder, remove, add. */
export function StringListEditor({
  value,
  onChange,
  placeholder,
  addLabel = "Добавить",
  max,
  multiline,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  addLabel?: string;
  max?: number;
  multiline?: boolean;
}) {
  const full = max !== undefined && value.length >= max;
  return (
    <div className="space-y-2">
      {value.map((item, i) => (
        <div key={i} className="flex items-start gap-2">
          <span className="mt-2 w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{i + 1}.</span>
          {multiline ? (
            <Textarea
              className="min-h-16 flex-1 resize-y"
              value={item}
              placeholder={placeholder}
              onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))}
            />
          ) : (
            <Input value={item} placeholder={placeholder} onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))} />
          )}
          <div className="flex shrink-0 gap-0.5">
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Выше" disabled={i === 0} onClick={() => onChange(moveItem(value, i, i - 1))}>
              <ArrowUp />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Ниже" disabled={i === value.length - 1} onClick={() => onChange(moveItem(value, i, i + 1))}>
              <ArrowDown />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Удалить" onClick={() => onChange(value.filter((_, j) => j !== i))}>
              <X />
            </Button>
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" disabled={full} onClick={() => onChange([...value, ""])}>
        <Plus />
        {addLabel}
        {max !== undefined && <span className="text-muted-foreground">({value.length}/{max})</span>}
      </Button>
    </div>
  );
}

export function TableSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-2 rounded-2xl border bg-card p-4", className)}>
      <Skeleton className="h-8 w-full" />
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full opacity-70" />
      ))}
    </div>
  );
}

/** Warns before leaving the page with unsaved changes (browser navigation, reload, tab close). */
export function useUnsavedWarning(dirty: boolean) {
  React.useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}
