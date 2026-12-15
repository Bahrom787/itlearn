"use client";

import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Circle,
  CircleDot,
  Clock3,
  Code2,
  ListChecks,
  Lock,
  PlayCircle,
  RotateCcw,
  Sparkles,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import * as React from "react";

import { CourseIcon } from "@/components/blocks/course-icon";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Markdown } from "@/components/blocks/markdown";
import { ProgressRing } from "@/components/dashboard/level-ring";
import { Page } from "@/components/layout/app-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CourseDetail, CourseLessonRow, CourseSummary } from "@/lib/core-types";
import { COURSE_STATUS, DIRECTION_LABELS, LESSON_STATUS, SKILL_LABELS, courseIconKey, lessonHref } from "@/lib/core/labels";
import { useApi } from "@/lib/core/use-api";
import { cn, plural } from "@/lib/utils";

function LessonIcon({ status }: { status: CourseLessonRow["status"] }) {
  if (status === "completed") return <CheckCircle2 className="size-5 text-success" aria-label={LESSON_STATUS.completed} />;
  if (status === "in_progress") return <CircleDot className="size-5 text-primary" aria-label={LESSON_STATUS.in_progress} />;
  return <Circle className="size-5 text-muted-foreground/60" aria-label={LESSON_STATUS.new} />;
}

/** The lesson to open with "continue": the first started one, else the first not completed. */
function nextLesson(course: CourseDetail): CourseLessonRow | null {
  const all = course.modules.flatMap((m) => m.lessons);
  return all.find((l) => l.status === "in_progress") ?? all.find((l) => l.status !== "completed") ?? null;
}

function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-56 rounded-2xl" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  );
}

export default function CourseDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = React.use(params);
  const { data: course, error, reload } = useApi<CourseDetail>(`/courses/${encodeURIComponent(slug)}`);
  const { data: all } = useApi<CourseSummary[]>("/courses");
  const [openOverride, setOpenOverride] = React.useState<Record<number, boolean>>({});
  const reduce = useReducedMotion();

  if (error && !course) {
    return (
      <Page>
        {error === "Курс не найден" || error === "Не найдено" ? (
          <EmptyState
            icon={Lock}
            title="Курс не найден"
            description="Возможно, он ещё не опубликован или ссылка устарела."
            action={
              <Button asChild>
                <Link href="/courses">К каталогу</Link>
              </Button>
            }
          />
        ) : (
          <ErrorAlert message={error} onRetry={reload} />
        )}
      </Page>
    );
  }
  if (!course) {
    return (
      <Page>
        <DetailSkeleton />
      </Page>
    );
  }

  const titles = Object.fromEntries((all ?? []).map((c) => [c.slug, c]));
  const lessons = course.modules.flatMap((m) => m.lessons);
  const totalMinutes = lessons.reduce((a, l) => a + l.minutes, 0);
  const totalXp = lessons.reduce((a, l) => a + l.xp, 0);
  const next = nextLesson(course);
  const nextModule = next ? course.modules.findIndex((m) => m.lessons.some((l) => l.slug === next.slug)) : 0;
  const isOpen = (i: number) => openOverride[i] ?? i === nextModule;
  const status = course.status ? COURSE_STATUS[course.status] : null;
  const color = course.color || "var(--primary)";
  const started = lessons.some((l) => l.status !== "new");

  return (
    <Page className="space-y-6">
      <Link href="/courses" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Все курсы
      </Link>

      <section
        className="relative overflow-hidden rounded-2xl border p-6 shadow-sm sm:p-8"
        style={{ background: `linear-gradient(135deg, color-mix(in oklch, ${color} 20%, var(--card)), var(--card) 65%)` }}
      >
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_60%)]" aria-hidden />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center">
          <CourseIcon icon={courseIconKey(course)} color={color} size="lg" className="size-20 [&_svg]:size-10" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-1.5">
              {status && <Badge variant={status.variant}>{status.label}</Badge>}
              <Badge variant="outline">{DIRECTION_LABELS[course.language] ?? course.language}</Badge>
              <Badge variant="outline">{SKILL_LABELS[course.level] ?? course.level}</Badge>
            </div>
            <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">{course.title}</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">{course.short}</p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <ListChecks className="size-4" /> {lessons.length} {plural(lessons.length, ["урок", "урока", "уроков"])}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock3 className="size-4" /> ≈ {Math.max(1, Math.round(totalMinutes / 60))} ч
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="size-4 text-xp" /> {totalXp} XP
              </span>
            </div>
          </div>
          <div className="flex items-center gap-5 md:flex-col md:items-end">
            <ProgressRing value={(course.percent ?? 0) / 100} size={96} stroke={9} gradient={[color, "var(--primary)"]} label={`Курс пройден на ${course.percent ?? 0}%`}>
              <div>
                <div className="font-display text-2xl font-bold tabular-nums">{course.percent ?? 0}%</div>
                <div className="text-[11px] text-muted-foreground">
                  {course.completed ?? 0}/{lessons.length}
                </div>
              </div>
            </ProgressRing>
            {next ? (
              <Button asChild size="lg">
                <Link href={lessonHref(course.slug, next.slug)}>
                  <PlayCircle /> {started ? "Продолжить" : "Начать курс"}
                </Link>
              </Button>
            ) : lessons[0] ? (
              <Button asChild size="lg" variant="outline">
                <Link href={lessonHref(course.slug, lessons[0].slug)}>
                  <RotateCcw /> Повторить
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      {course.status === "locked" && course.missing_prerequisites.length > 0 && (
        <Alert>
          <Lock />
          <AlertTitle>Рекомендуем сначала пройти другие курсы</AlertTitle>
          <AlertDescription>
            <span>
              Этот курс опирается на материал из{" "}
              {course.missing_prerequisites.map((s, i) => (
                <React.Fragment key={s}>
                  {i > 0 && ", "}
                  <Link href={`/courses/${s}`} className="font-medium text-primary hover:underline">
                    {titles[s]?.title ?? s}
                  </Link>
                </React.Fragment>
              ))}
              . Уроки открыты, но без этой базы будет сложнее.
            </span>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <h2 className="font-display text-xl font-semibold">Программа курса</h2>
          {course.modules.length === 0 && <p className="text-sm text-muted-foreground">Уроки этого курса ещё готовятся.</p>}
          {course.modules.map((m, i) => {
            const done = m.lessons.filter((l) => l.status === "completed").length;
            const open = isOpen(i);
            const panelId = `module-${i}`;
            return (
              <div key={i} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => setOpenOverride((o) => ({ ...o, [i]: !open }))}
                  className="flex w-full items-center gap-4 p-5 text-left transition-colors hover:bg-accent/40"
                >
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-xl font-display text-sm font-bold",
                      done === m.lessons.length ? "bg-success/15 text-success" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {done === m.lessons.length ? <CheckCircle2 className="size-5" /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{m.title}</span>
                    {m.description && <span className="mt-0.5 line-clamp-1 block text-sm text-muted-foreground">{m.description}</span>}
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {done}/{m.lessons.length}
                  </span>
                  <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
                </button>
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      id={panelId}
                      initial={reduce ? false : { height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={reduce ? undefined : { height: 0, opacity: 0 }}
                      transition={{ duration: 0.25, ease: "easeOut" }}
                    >
                      <ol className="border-t">
                        {m.lessons.map((l) => (
                          <li key={l.slug}>
                            <Link
                              href={lessonHref(course.slug, l.slug)}
                              className={cn(
                                "flex items-center gap-3 border-b px-5 py-3.5 text-sm transition-colors last:border-0 hover:bg-accent/40",
                                next?.slug === l.slug && "bg-primary/5",
                              )}
                            >
                              <LessonIcon status={l.status} />
                              <span className="min-w-0 flex-1">
                                <span className={cn("block truncate font-medium", l.status === "completed" && "text-muted-foreground")}>{l.title}</span>
                                {next?.slug === l.slug && <span className="text-xs font-medium text-primary">Следующий урок</span>}
                              </span>
                              <span className="hidden items-center gap-1.5 sm:flex">
                                {l.has_quiz && (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span className="grid size-6 place-items-center rounded-md bg-muted text-muted-foreground" aria-label="Есть тест">
                                        <ListChecks className="size-3.5" />
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent>Тест по теории</TooltipContent>
                                  </Tooltip>
                                )}
                                {l.has_task && (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span className="grid size-6 place-items-center rounded-md bg-muted text-muted-foreground" aria-label="Есть задание с кодом">
                                        <Code2 className="size-3.5" />
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent>Практика в редакторе</TooltipContent>
                                  </Tooltip>
                                )}
                              </span>
                              <span className="w-14 text-right text-xs text-muted-foreground tabular-nums">{l.minutes} мин</span>
                              <span className="w-14 text-right text-xs font-semibold text-highlight-foreground tabular-nums dark:text-xp">+{l.xp} XP</span>
                            </Link>
                          </li>
                        ))}
                      </ol>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>

        <aside className="space-y-6">
          {course.outcomes.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 font-display text-lg">
                  <Sparkles className="size-5 text-primary" /> Чему вы научитесь
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5 text-sm">
                  {course.outcomes.map((o) => (
                    <li key={o} className="flex gap-2.5">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                      <span>{o}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          {course.description && (
            <Card>
              <CardHeader>
                <CardTitle className="font-display text-lg">О курсе</CardTitle>
              </CardHeader>
              <CardContent>
                <Markdown className="text-sm">{course.description}</Markdown>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-lg">Перед началом</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {course.prerequisites.length ? (
                course.prerequisites.map((p) => {
                  const pc = titles[p];
                  const ok = pc?.status === "completed";
                  return (
                    <Link key={p} href={`/courses/${p}`} className="flex items-center gap-3 rounded-lg p-1.5 transition-colors hover:bg-accent">
                      {pc ? <CourseIcon icon={courseIconKey(pc)} color={pc.color} size="sm" /> : <Circle className="size-5" />}
                      <span className="min-w-0 flex-1 truncate font-medium">{pc?.title ?? p}</span>
                      {ok ? <CheckCircle2 className="size-4 text-success" aria-label="Пройден" /> : <span className="text-xs text-muted-foreground">{pc ? `${pc.percent}%` : ""}</span>}
                    </Link>
                  );
                })
              ) : (
                <p className="text-muted-foreground">Специальной подготовки не нужно — можно начинать сразу.</p>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </Page>
  );
}
