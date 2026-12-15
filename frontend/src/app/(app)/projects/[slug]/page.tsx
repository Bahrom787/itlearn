"use client";

import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, ChevronRight, FolderKanban, Lock, PartyPopper, Trophy } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import * as React from "react";

import { ErrorAlert } from "@/components/blocks/error-alert";
import { Markdown } from "@/components/blocks/markdown";
import { DifficultyBadge, LanguageBadge, XpBadge } from "@/components/task/badges";
import { TaskWorkspace } from "@/components/task/task-workspace";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { ProjectDetail, ProjectStep } from "@/lib/practice-types";
import { LEVEL_LABELS, formatDateTime } from "@/lib/practice/format";
import { useApiGet } from "@/lib/practice/hooks";
import { cn } from "@/lib/utils";

/** The step to show by default: the first open unsolved step, else the last one. */
function currentStep(steps: ProjectStep[]): ProjectStep | null {
  return steps.find((s) => !s.locked && s.status !== "solved") ?? steps[steps.length - 1] ?? null;
}

function StepList({ steps, selected, onSelect, color }: { steps: ProjectStep[]; selected: string | null; onSelect: (slug: string) => void; color: string }) {
  return (
    <ol className="relative space-y-1" aria-label="Шаги проекта">
      {steps.map((s, i) => {
        const active = s.slug === selected;
        const solved = s.status === "solved";
        return (
          <li key={s.slug} className="relative">
            {i < steps.length - 1 && (
              <span
                className={cn("absolute left-[1.15rem] top-10 h-[calc(100%-1.75rem)] w-px", solved ? "bg-success/50" : "bg-border")}
                aria-hidden
              />
            )}
            <button
              type="button"
              onClick={() => onSelect(s.slug)}
              disabled={s.locked}
              aria-current={active ? "step" : undefined}
              className={cn(
                "relative flex w-full items-start gap-3 rounded-xl px-2 py-2 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
                active ? "bg-primary/8 ring-1 ring-inset ring-primary/25" : "hover:bg-accent/50",
                s.locked && "cursor-not-allowed opacity-60 hover:bg-transparent",
              )}
            >
              <span
                className={cn(
                  "z-10 grid size-7 shrink-0 place-items-center rounded-full border-2 bg-card text-xs font-semibold tabular-nums",
                  solved ? "border-success bg-success text-white dark:text-background" : active ? "border-current" : "border-border text-muted-foreground",
                )}
                style={active && !solved ? { color } : undefined}
              >
                {solved ? <CheckCircle2 className="size-4" aria-hidden /> : s.locked ? <Lock className="size-3.5" aria-hidden /> : s.step}
              </span>
              <span className="min-w-0 flex-1 pt-0.5">
                <span className="block text-xs text-muted-foreground">Шаг {s.step}</span>
                <span className={cn("block font-medium leading-snug", s.locked && "text-muted-foreground")}>{s.step_title}</span>
                <span className="sr-only">{solved ? "выполнен" : s.locked ? "закрыт до выполнения предыдущего шага" : "открыт"}</span>
              </span>
              {active && <ChevronRight className="mt-1.5 size-4 text-primary" aria-hidden />}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6" aria-busy aria-label="Загружаем проект">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-36 w-full rounded-2xl" />
      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-[60dvh] rounded-2xl" />
      </div>
    </div>
  );
}

export default function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = React.use(params);
  const { data: project, error, initialLoading, reload } = useApiGet<ProjectDetail>(`/projects/${encodeURIComponent(slug)}`);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = React.useState(true);
  const reduce = useReducedMotion();

  if (error && !project) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <ErrorAlert title="Не удалось загрузить проект" message={error} onRetry={reload} />
        <Button variant="ghost" asChild className="mt-4">
          <Link href="/projects">
            <ArrowLeft />
            Все проекты
          </Link>
        </Button>
      </div>
    );
  }
  if (initialLoading || !project) return <DetailSkeleton />;

  const color = project.color || "var(--primary)";
  const steps = project.steps;
  const pickedStep = steps.find((s) => s.slug === picked && !s.locked);
  const step = pickedStep ?? currentStep(steps);
  const solvedCount = steps.filter((s) => s.status === "solved").length;
  const pct = steps.length ? Math.round((solvedCount / steps.length) * 100) : 0;
  const stepIndex = step ? steps.findIndex((s) => s.slug === step.slug) : -1;
  const nextStep = stepIndex >= 0 ? steps[stepIndex + 1] : undefined;
  const showNext = step?.status === "solved" && nextStep && !nextStep.locked;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <nav aria-label="Навигация">
        <ol className="flex items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link href="/projects" className="hover:text-foreground">
              Мини-проекты
            </Link>
          </li>
          <ChevronRight className="size-3.5" aria-hidden />
          <li className="truncate text-foreground" aria-current="page">
            {project.title}
          </li>
        </ol>
      </nav>

      <header className="relative overflow-hidden rounded-3xl border bg-card p-6 shadow-sm sm:p-7">
        <span className="pointer-events-none absolute inset-0 opacity-60" style={{ background: `radial-gradient(ellipse at top right, color-mix(in oklch, ${color} 18%, transparent), transparent 60%)` }} aria-hidden />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-center">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl" style={{ backgroundColor: `color-mix(in oklch, ${color} 18%, transparent)`, color }} aria-hidden>
            <FolderKanban className="size-7" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl font-semibold tracking-tight">{project.title}</h1>
            <p className="mt-1 text-muted-foreground">{project.summary}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <LanguageBadge language={project.language} />
              <span className="text-muted-foreground">{LEVEL_LABELS[project.level] ?? project.level}</span>
              <XpBadge xp={project.xp_bonus} prefix={project.completed ? "получено " : "бонус "} />
              {project.tags.map((t) => (
                <span key={t} className="rounded bg-muted px-1.5 py-px text-[11px] text-muted-foreground">
                  {t}
                </span>
              ))}
            </div>
          </div>
          <div className="w-full shrink-0 md:w-56">
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-muted-foreground">Прогресс</span>
              <span className="font-display text-xl font-semibold tabular-nums">{pct}%</span>
            </div>
            <Progress value={pct} className="mt-2 h-2" indicatorClassName={project.completed ? "bg-success" : undefined} aria-label={`Выполнено ${solvedCount} из ${steps.length} шагов`} />
            <div className="mt-1.5 text-xs text-muted-foreground">
              Шагов выполнено: {solvedCount} из {steps.length}
            </div>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {project.completed && (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-wrap items-center gap-4 rounded-2xl border border-success/30 bg-gradient-to-r from-success/12 via-card to-xp/10 p-5"
            role="status"
          >
            <div className="grid size-12 place-items-center rounded-2xl bg-success/15 text-success">
              <PartyPopper className="size-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg font-semibold">Проект завершён!</div>
              <p className="text-sm text-muted-foreground">
                Все шаги выполнены, бонус +{project.xp_bonus} XP начислен{project.completed_at ? ` · ${formatDateTime(project.completed_at)}` : ""}.
              </p>
            </div>
            <Button variant="outline" asChild>
              <Link href="/projects">
                <Trophy />
                Другие проекты
              </Link>
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="space-y-4">
          <section className="rounded-2xl border bg-card p-4 shadow-sm">
            <h2 className="mb-3 px-2 text-sm font-semibold">Шаги</h2>
            {steps.length ? (
              <StepList steps={steps} selected={step?.slug ?? null} onSelect={setPicked} color={color} />
            ) : (
              <p className="px-2 text-sm text-muted-foreground">В проекте пока нет шагов.</p>
            )}
          </section>
        </aside>

        <div className="min-w-0 space-y-4">
          {project.description && (
            <section className="rounded-2xl border bg-card shadow-sm">
              <button
                type="button"
                className="flex w-full items-center justify-between px-5 py-4 text-left font-semibold"
                onClick={() => setAboutOpen((o) => !o)}
                aria-expanded={aboutOpen}
                aria-controls="project-about"
              >
                О проекте
                <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", aboutOpen && "rotate-180")} aria-hidden />
              </button>
              {aboutOpen && (
                <div id="project-about" className="border-t px-5 py-4">
                  <Markdown>{project.description}</Markdown>
                </div>
              )}
            </section>
          )}

          {step && (
            <section aria-labelledby="step-title" className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-muted-foreground">
                    Шаг {step.step} из {steps.length}
                  </div>
                  <h2 id="step-title" className="font-display text-xl font-semibold">
                    {step.step_title}
                  </h2>
                </div>
                <DifficultyBadge difficulty={step.difficulty} />
                <XpBadge xp={step.xp} />
                {showNext && nextStep && (
                  <Button onClick={() => setPicked(nextStep.slug)}>
                    Следующий шаг
                    <ArrowRight />
                  </Button>
                )}
              </div>
              <div className="-mx-2 overflow-hidden rounded-2xl border bg-background/50 sm:mx-0">
                <TaskWorkspace
                  key={step.slug}
                  slug={step.slug}
                  variant="embedded"
                  onSolved={() => {
                    // Stay on the solved step (keep its result and celebration); "Следующий шаг" appears after the reload.
                    setPicked(step.slug);
                    reload();
                  }}
                />
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
