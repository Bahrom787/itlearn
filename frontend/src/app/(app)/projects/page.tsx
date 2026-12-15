"use client";

import { ArrowRight, CheckCircle2, FolderKanban, Layers, Trophy } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import * as React from "react";

import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Page, PageHeader } from "@/components/layout/app-shell";
import { LanguageBadge, XpBadge } from "@/components/task/badges";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { ProjectSummary } from "@/lib/practice-types";
import { LEVEL_LABELS } from "@/lib/practice/format";
import { useApiGet } from "@/lib/practice/hooks";
import { cn, plural } from "@/lib/utils";

type Filter = "all" | "in_progress" | "completed" | "new";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "in_progress", label: "В процессе" },
  { value: "new", label: "Новые" },
  { value: "completed", label: "Завершённые" },
];

function ProjectCard({ p, index }: { p: ProjectSummary; index: number }) {
  const reduce = useReducedMotion();
  const color = p.color || "var(--primary)";
  const pct = p.steps ? Math.round((p.completed_steps / p.steps) * 100) : 0;
  const cta = p.status === "completed" ? "Открыть" : p.status === "in_progress" ? "Продолжить" : "Начать проект";
  return (
    <motion.li initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * 0.04 }}>
      <Link
        href={`/projects/${p.slug}`}
        className="group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
      >
        <span className="absolute inset-x-0 top-0 h-1" style={{ background: color }} aria-hidden />
        <div className="flex items-start gap-3">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-xl"
            style={{ backgroundColor: `color-mix(in oklch, ${color} 16%, transparent)`, color }}
            aria-hidden
          >
            <FolderKanban className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold leading-tight group-hover:text-primary">{p.title}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <LanguageBadge language={p.language} />
              <span>{LEVEL_LABELS[p.level] ?? p.level}</span>
            </div>
          </div>
          {p.status === "completed" && <CheckCircle2 className="size-5 shrink-0 text-success" aria-label="Проект завершён" />}
        </div>
        <p className="mt-3 line-clamp-3 flex-1 text-sm text-muted-foreground">{p.summary}</p>
        {p.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {p.tags.slice(0, 4).map((t) => (
              <span key={t} className="rounded bg-muted px-1.5 py-px text-[11px] text-muted-foreground">
                {t}
              </span>
            ))}
          </div>
        )}
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Layers className="size-3.5" aria-hidden />
              {p.completed_steps} из {p.steps} {plural(p.steps, ["шага", "шагов", "шагов"])}
            </span>
            <span className="tabular-nums text-muted-foreground">{pct}%</span>
          </div>
          <Progress value={pct} className="h-1.5" indicatorClassName={p.status === "completed" ? "bg-success" : undefined} aria-label={`Прогресс проекта ${pct}%`} />
        </div>
        <div className="mt-4 flex items-center justify-between">
          <XpBadge xp={p.xp_bonus} prefix="бонус " />
          <span className={cn("inline-flex items-center gap-1 text-sm font-medium", p.status === "completed" ? "text-muted-foreground" : "text-primary")}>
            {cta}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </div>
      </Link>
    </motion.li>
  );
}

export default function ProjectsPage() {
  const { data, error, initialLoading, reload } = useApiGet<ProjectSummary[]>("/projects");
  const [filter, setFilter] = React.useState<Filter>("all");
  const items = (data ?? []).filter((p) => filter === "all" || p.status === filter);
  const completed = (data ?? []).filter((p) => p.status === "completed").length;

  return (
    <Page>
      <PageHeader
        title="Мини-проекты"
        description="Соберите небольшое приложение шаг за шагом: каждый шаг проверяется тестами, а за завершение проекта начисляется бонус."
        actions={
          data && data.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm text-muted-foreground">
              <Trophy className="size-4 text-xp" aria-hidden />
              Завершено {completed} из {data.length}
            </span>
          ) : undefined
        }
      />
      {error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : initialLoading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy aria-label="Загружаем проекты">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-64 rounded-2xl" />
          ))}
        </div>
      ) : !data.length ? (
        <EmptyState icon={FolderKanban} title="Проектов пока нет" description="Скоро здесь появятся мини-проекты для практики." />
      ) : (
        <div className="space-y-5">
          <div role="group" aria-label="Фильтр проектов" className="inline-flex flex-wrap rounded-lg bg-muted p-0.5">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  filter === f.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          {items.length ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((p, i) => (
                <ProjectCard key={p.slug} p={p} index={i} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={FolderKanban} title="В этой категории пусто" description="Выберите другой фильтр." className="py-10" />
          )}
        </div>
      )}
    </Page>
  );
}
