"use client";

import { Clock, Code2, Search, Shuffle, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Page, PageHeader } from "@/components/layout/app-shell";
import { DifficultyBadge, InterviewBadge, LanguageBadge, TaskStatusIcon, XpBadge } from "@/components/task/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ProblemList, TaskStatus, TaskSummary } from "@/lib/practice-types";
import { DIFFICULTIES, DIFFICULTY_TONE, categoryLabel, difficultyLabel, languageLabel } from "@/lib/practice/format";
import { useApiGet } from "@/lib/practice/hooks";
import { cn } from "@/lib/utils";

type Filters = {
  q: string;
  difficulty: string;
  category: string;
  language: string;
  status: string;
  interview: boolean;
  sort: "default" | "title" | "xp";
};

const ALL = "all";
const DEFAULT_FILTERS: Filters = { q: "", difficulty: ALL, category: ALL, language: ALL, status: ALL, interview: false, sort: "default" };
const STATUS_OPTIONS: { value: TaskStatus | typeof ALL; label: string }[] = [
  { value: ALL, label: "Любой статус" },
  { value: "new", label: "Новые" },
  { value: "attempted", label: "Есть попытки" },
  { value: "solved", label: "Решённые" },
];
const DIFF_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (k: string) => {
    const v = sp[k];
    return typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined;
  };
  const sort = one("sort");
  return {
    q: one("q") ?? "",
    difficulty: one("difficulty") ?? ALL,
    category: one("category") ?? ALL,
    language: one("language") ?? ALL,
    status: one("status") ?? ALL,
    interview: one("interview") === "1",
    sort: sort === "title" || sort === "xp" ? sort : "default",
  };
}

function toQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  for (const k of ["difficulty", "category", "language", "status"] as const) if (f[k] !== ALL) p.set(k, f[k]);
  if (f.interview) p.set("interview", "1");
  if (f.sort !== "default") p.set("sort", f.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}

function applyFilters(items: TaskSummary[], f: Filters): TaskSummary[] {
  const q = f.q.trim().toLowerCase();
  const out = items.filter(
    (t) =>
      (f.difficulty === ALL || t.difficulty === f.difficulty) &&
      (f.category === ALL || (t.category ?? "other") === f.category) &&
      (f.language === ALL || t.languages.includes(f.language)) &&
      (f.status === ALL || t.status === f.status) &&
      (!f.interview || t.interview) &&
      (!q || t.title.toLowerCase().includes(q) || t.slug.includes(q) || t.tags.some((tag) => tag.toLowerCase().includes(q))),
  );
  if (f.sort === "title") out.sort((a, b) => a.title.localeCompare(b.title, "ru"));
  else if (f.sort === "xp") out.sort((a, b) => b.xp - a.xp);
  else out.sort((a, b) => (DIFF_ORDER[a.difficulty] ?? 1) - (DIFF_ORDER[b.difficulty] ?? 1) || a.title.localeCompare(b.title, "ru"));
  return out;
}

function ProgressSummary({ items }: { items: TaskSummary[] }) {
  const solved = items.filter((t) => t.status === "solved").length;
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <div className="rounded-2xl border bg-card p-4 shadow-sm">
        <div className="text-sm text-muted-foreground">Решено</div>
        <div className="mt-1 font-display text-2xl font-semibold tabular-nums">
          {solved}
          <span className="text-base font-normal text-muted-foreground"> / {items.length}</span>
        </div>
        <Progress value={items.length ? (solved / items.length) * 100 : 0} className="mt-2 h-1.5" aria-label="Доля решённых задач" />
      </div>
      {DIFFICULTIES.map((d) => {
        const all = items.filter((t) => t.difficulty === d);
        const done = all.filter((t) => t.status === "solved").length;
        return (
          <div key={d} className="rounded-2xl border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", DIFFICULTY_TONE[d])}>{difficultyLabel(d)}</span>
              <span className="text-sm tabular-nums text-muted-foreground">
                {done} / {all.length}
              </span>
            </div>
            <Progress
              value={all.length ? (done / all.length) * 100 : 0}
              className="mt-3 h-1.5"
              indicatorClassName={d === "easy" ? "bg-success" : d === "medium" ? "bg-warning" : "bg-destructive"}
              aria-label={`Решено задач уровня «${difficultyLabel(d)}»`}
            />
          </div>
        );
      })}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-2" aria-busy aria-label="Загружаем задачи">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-xl" />
      ))}
    </div>
  );
}

function TagList({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {tags.slice(0, 4).map((t) => (
        <span key={t} className="rounded bg-muted px-1.5 py-px text-[11px] text-muted-foreground">
          {t}
        </span>
      ))}
      {tags.length > 4 && <span className="text-[11px] text-muted-foreground">+{tags.length - 4}</span>}
    </div>
  );
}

export default function ProblemsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const initial = parseFilters(React.use(searchParams));
  const [filters, setFilters] = React.useState<Filters>(initial);
  const router = useRouter();
  const { data, error, initialLoading, reload } = useApiGet<ProblemList>("/problems");

  React.useEffect(() => {
    const url = `${window.location.pathname}${toQuery(filters)}`;
    window.history.replaceState(window.history.state, "", url);
  }, [filters]);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setFilters((f) => ({ ...f, [k]: v }));
  const items = React.useMemo(() => data?.items ?? [], [data]);
  const visible = React.useMemo(() => applyFilters(items, filters), [items, filters]);
  const languages = React.useMemo(() => [...new Set(items.flatMap((t) => t.languages))].sort(), [items]);
  const categories = data?.categories ?? [];
  const active = JSON.stringify({ ...filters, sort: "default" }) !== JSON.stringify({ ...DEFAULT_FILTERS });

  function randomTask() {
    const pool = visible.filter((t) => t.status !== "solved");
    const list = pool.length ? pool : visible;
    if (!list.length) return;
    const pick = list[Math.floor(Math.random() * list.length)];
    router.push(`/problems/${pick.slug}`);
  }

  return (
    <Page>
      <PageHeader
        title="Задачи"
        description="Тренируйте алгоритмы, SQL и веб на задачах с автопроверкой. Подсказки и ИИ-разбор помогут, если застряли."
        actions={
          <Button variant="outline" onClick={randomTask} disabled={!visible.length}>
            <Shuffle />
            Случайная задача
          </Button>
        }
      />

      {error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : initialLoading || !data ? (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-24 rounded-2xl" />
            ))}
          </div>
          <ListSkeleton />
        </div>
      ) : (
        <div className="space-y-6">
          <ProgressSummary items={items} />

          <section aria-label="Фильтры" className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  value={filters.q}
                  onChange={(e) => set("q", e.target.value)}
                  placeholder="Поиск по названию или тегу"
                  className="pl-9"
                  aria-label="Поиск задач"
                  maxLength={100}
                />
              </div>
              <div role="group" aria-label="Сложность" className="inline-flex rounded-lg bg-muted p-0.5">
                {[ALL, ...DIFFICULTIES].map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={filters.difficulty === d}
                    onClick={() => set("difficulty", d)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                      filters.difficulty === d ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {d === ALL ? "Все" : difficultyLabel(d)}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:flex lg:flex-wrap lg:items-center">
              <Select value={filters.category} onValueChange={(v) => set("category", v)}>
                <SelectTrigger className="lg:w-52" aria-label="Категория">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Все категории</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.slug} value={c.slug}>
                      {categoryLabel(c.slug)} ({c.count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filters.language} onValueChange={(v) => set("language", v)}>
                <SelectTrigger className="lg:w-44" aria-label="Язык">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Все языки</SelectItem>
                  {languages.map((l) => (
                    <SelectItem key={l} value={l}>
                      {languageLabel(l)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filters.status} onValueChange={(v) => set("status", v)}>
                <SelectTrigger className="lg:w-44" aria-label="Статус">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filters.sort} onValueChange={(v) => set("sort", v as Filters["sort"])}>
                <SelectTrigger className="lg:w-48" aria-label="Сортировка">
                  <SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">По сложности</SelectItem>
                  <SelectItem value="title">По названию</SelectItem>
                  <SelectItem value="xp">Сначала дорогие</SelectItem>
                </SelectContent>
              </Select>
              <div className="col-span-2 flex items-center gap-2 md:col-span-1">
                <Switch id="interview-only" checked={filters.interview} onCheckedChange={(v) => set("interview", v)} />
                <Label htmlFor="interview-only" className="cursor-pointer text-sm font-normal">
                  Только для собеседований
                </Label>
              </div>
              {active && (
                <Button variant="ghost" size="sm" className="lg:ml-auto" onClick={() => setFilters({ ...DEFAULT_FILTERS, sort: filters.sort })}>
                  <X />
                  Сбросить фильтры
                </Button>
              )}
            </div>
          </section>

          <div className="flex items-center justify-between text-sm text-muted-foreground" aria-live="polite">
            <span>
              Показано {visible.length} из {items.length}
            </span>
          </div>

          {!items.length ? (
            <EmptyState icon={Code2} title="Задач пока нет" description="Как только авторы добавят задачи, они появятся здесь." />
          ) : !visible.length ? (
            <EmptyState
              icon={Search}
              title="Ничего не нашлось"
              description="Попробуйте изменить фильтры или поисковый запрос."
              action={
                <Button variant="outline" onClick={() => setFilters(DEFAULT_FILTERS)}>
                  Сбросить фильтры
                </Button>
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-hidden rounded-2xl border bg-card shadow-sm md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-12 pl-4">
                        <span className="sr-only">Статус</span>
                      </TableHead>
                      <TableHead>Задача</TableHead>
                      <TableHead className="hidden lg:table-cell">Категория</TableHead>
                      <TableHead>Сложность</TableHead>
                      <TableHead className="hidden lg:table-cell">Языки</TableHead>
                      <TableHead className="text-right">Награда</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((t) => (
                      <TableRow key={t.slug} className="group cursor-pointer" onClick={() => router.push(`/problems/${t.slug}`)}>
                        <TableCell className="pl-4">
                          <TaskStatusIcon status={t.status} />
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/problems/${t.slug}`}
                              className="font-medium transition-colors group-hover:text-primary focus-visible:underline focus-visible:outline-none"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {t.title}
                            </Link>
                            {t.interview && <InterviewBadge />}
                          </div>
                          <TagList tags={t.tags} />
                        </TableCell>
                        <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{categoryLabel(t.category)}</TableCell>
                        <TableCell>
                          <DifficultyBadge difficulty={t.difficulty} />
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          <div className="flex flex-wrap gap-1">
                            {t.languages.map((l) => (
                              <LanguageBadge key={l} language={l} />
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-col items-end gap-1">
                            <XpBadge xp={t.xp} />
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <Clock className="size-3" aria-hidden />~{t.minutes} мин
                            </span>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile cards */}
              <ul className="space-y-2 md:hidden">
                {visible.map((t) => (
                  <li key={t.slug}>
                    <Link
                      href={`/problems/${t.slug}`}
                      className="flex items-start gap-3 rounded-xl border bg-card p-3.5 shadow-sm transition-colors hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
                    >
                      <TaskStatusIcon status={t.status} className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{t.title}</div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <DifficultyBadge difficulty={t.difficulty} />
                          <XpBadge xp={t.xp} />
                          {t.languages.map((l) => (
                            <LanguageBadge key={l} language={l} />
                          ))}
                          {t.interview && <InterviewBadge />}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">{categoryLabel(t.category)}</div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Page>
  );
}
