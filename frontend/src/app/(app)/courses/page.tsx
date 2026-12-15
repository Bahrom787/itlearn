"use client";

import { BookOpen, CheckCircle2, Clock3, Lock, Search, SearchX } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { CourseIcon } from "@/components/blocks/course-icon";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Reveal } from "@/components/dashboard/reveal";
import { Page, PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { CourseStatus, CourseSummary } from "@/lib/core-types";
import { COURSE_STATUS, DIRECTIONS, DIRECTION_LABELS, SKILL_LABELS, courseIconKey } from "@/lib/core/labels";
import { useApi } from "@/lib/core/use-api";
import { cn, plural } from "@/lib/utils";

const STATUS_FILTERS: { value: "all" | CourseStatus; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "in_progress", label: "В процессе" },
  { value: "available", label: "Доступны" },
  { value: "completed", label: "Пройдены" },
  { value: "locked", label: "Закрыты" },
];

function CourseCard({ c, titles }: { c: CourseSummary; titles: Record<string, string> }) {
  const locked = c.status === "locked";
  const st = COURSE_STATUS[c.status];
  return (
    <Link
      href={`/courses/${c.slug}`}
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
        locked && "opacity-80",
      )}
      style={{ "--c": c.color } as React.CSSProperties}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 opacity-90 transition-opacity group-hover:opacity-100"
        style={{ background: `linear-gradient(160deg, color-mix(in oklch, ${c.color} 22%, transparent), transparent 75%)` }}
        aria-hidden
      />
      <div className="relative flex items-start justify-between gap-3">
        <CourseIcon icon={courseIconKey(c)} color={c.color} size="lg" />
        <Badge variant={st.variant} className="mt-1">
          {c.status === "completed" && <CheckCircle2 />}
          {locked && <Lock />}
          {st.label}
        </Badge>
      </div>
      <h3 className="relative mt-4 font-display text-lg font-semibold leading-snug">{c.title}</h3>
      <p className="relative mt-1 line-clamp-2 text-sm text-muted-foreground">{c.short}</p>
      <div className="relative mt-3 flex flex-wrap gap-1.5 text-xs">
        <Badge variant="outline">{DIRECTION_LABELS[c.language] ?? c.language}</Badge>
        <Badge variant="outline">{SKILL_LABELS[c.level] ?? c.level}</Badge>
        <Badge variant="outline">
          {c.lessons} {plural(c.lessons, ["урок", "урока", "уроков"])}
        </Badge>
      </div>
      <div className="relative mt-auto pt-5">
        {locked ? (
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <Lock className="mt-0.5 size-3.5 shrink-0" />
            <span>Сначала пройдите: {c.missing_prerequisites.map((s) => titles[s] ?? s).join(", ")}</span>
          </p>
        ) : (
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <Progress value={c.percent} className="h-1.5 flex-1" indicatorClassName="bg-[var(--c)]" aria-label={`Пройдено ${c.percent}%`} />
            <span className="tabular-nums">{c.percent}%</span>
          </div>
        )}
      </div>
    </Link>
  );
}

export default function CoursesPage() {
  const { data, error, reload } = useApi<CourseSummary[]>("/courses");
  const [direction, setDirection] = React.useState("all");
  const [level, setLevel] = React.useState("all");
  const [status, setStatus] = React.useState<"all" | CourseStatus>("all");
  const [query, setQuery] = React.useState("");

  const titles = React.useMemo(() => Object.fromEntries((data ?? []).map((c) => [c.slug, c.title])), [data]);
  const present = React.useMemo(() => new Set((data ?? []).map((c) => c.language)), [data]);
  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? []).filter(
      (c) =>
        (direction === "all" || c.language === direction) &&
        (level === "all" || c.level === level) &&
        (status === "all" || c.status === status) &&
        (!q || `${c.title} ${c.short} ${c.tags.join(" ")}`.toLowerCase().includes(q)),
    );
  }, [data, direction, level, status, query]);

  const counts = React.useMemo(() => {
    const out: Record<string, number> = { all: data?.length ?? 0 };
    for (const c of data ?? []) out[c.status] = (out[c.status] ?? 0) + 1;
    return out;
  }, [data]);

  const reset = () => {
    setDirection("all");
    setLevel("all");
    setStatus("all");
    setQuery("");
  };

  return (
    <Page>
      <PageHeader
        title="Курсы"
        description="Короткая теория, задания в редакторе и автоматическая проверка. Курсы открываются по мере прохождения предыдущих."
      />

      {error && !data ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : (
        <>
          <div className="space-y-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по курсам" aria-label="Поиск по курсам" className="h-10 pl-9" />
              </div>
              <Select value={level} onValueChange={setLevel}>
                <SelectTrigger className="h-10 md:w-48" aria-label="Уровень">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Любой уровень</SelectItem>
                  {Object.entries(SKILL_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Направление">
              <FilterChip active={direction === "all"} onClick={() => setDirection("all")}>
                Все направления
              </FilterChip>
              {DIRECTIONS.filter((d) => present.has(d.key) || !data).map((d) => (
                <FilterChip key={d.key} active={direction === d.key} onClick={() => setDirection(d.key)}>
                  <span className="size-2 rounded-full" style={{ background: d.color }} />
                  {d.label}
                </FilterChip>
              ))}
            </div>

            <div className="flex flex-wrap gap-1 rounded-xl bg-muted p-1 sm:w-fit" role="group" aria-label="Статус">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={status === f.value}
                  onClick={() => setStatus(f.value)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                    status === f.value && "bg-card text-foreground shadow-sm",
                  )}
                >
                  {f.label}
                  {data && <span className="ml-1.5 text-xs tabular-nums opacity-70">{counts[f.value] ?? 0}</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            {!data ? (
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }, (_, i) => (
                  <Skeleton key={i} className="h-64 rounded-2xl" />
                ))}
              </div>
            ) : data.length === 0 ? (
              <EmptyState icon={BookOpen} title="Курсов пока нет" description="Команда платформы скоро опубликует первые курсы." />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title="Ничего не нашлось"
                description="Попробуйте другое направление или сбросьте фильтры."
                action={
                  <Button variant="outline" onClick={reset}>
                    Сбросить фильтры
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {filtered.map((c, i) => (
                  <Reveal key={c.slug} index={i}>
                    <CourseCard c={c} titles={titles} />
                  </Reveal>
                ))}
              </div>
            )}
          </div>
          {data && data.length > 0 && (
            <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
              <Clock3 className="size-4" />
              Урок засчитывается, когда прочитана теория, сдан тест и решено практическое задание.
            </p>
          )}
        </>
      )}
    </Page>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors hover:bg-accent",
        active ? "border-primary bg-primary/10 text-primary" : "bg-card text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}
