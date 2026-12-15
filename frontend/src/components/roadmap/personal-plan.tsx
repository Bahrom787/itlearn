"use client";

import { BookOpen, CheckCircle2, Circle, Code2, FolderKanban, GraduationCap, Lightbulb, Loader2, Milestone, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { AIUnavailable } from "@/components/chat/ai-unavailable";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { post } from "@/lib/api";
import type { AIStatus, PersonalRoadmap, RoadmapItem } from "@/lib/core-types";
import { lessonHref, problemHref } from "@/lib/core/labels";
import { errorText } from "@/lib/core/use-api";
import { cn, formatDate } from "@/lib/utils";

const ITEM_META: Record<RoadmapItem["type"], { icon: typeof BookOpen; label: string }> = {
  course: { icon: GraduationCap, label: "Курс" },
  lesson: { icon: BookOpen, label: "Урок" },
  problem: { icon: Code2, label: "Задача" },
  project: { icon: FolderKanban, label: "Проект" },
};

function itemHref(it: RoadmapItem): string {
  switch (it.type) {
    case "course":
      return `/courses/${it.ref}`;
    case "lesson": {
      const [course, lesson] = it.ref.split("/");
      return lessonHref(course, lesson);
    }
    case "problem":
      return problemHref(it.ref);
    case "project":
      return `/projects/${it.ref}`;
  }
}

const HOURS = [2, 4, 6, 10, 15, 20];

/** "Персональный план от ИИ": shows the saved plan and a form to (re)generate it. */
export function PersonalPlan({
  plan,
  ai,
  defaultGoal,
  onGenerated,
}: {
  plan: PersonalRoadmap | null;
  ai: AIStatus;
  defaultGoal: string;
  onGenerated: (plan: PersonalRoadmap) => void;
}) {
  const [goal, setGoal] = React.useState(defaultGoal);
  const [hours, setHours] = React.useState(String(plan?.hours_per_week ?? 6));
  const [busy, setBusy] = React.useState(false);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const next = await post<PersonalRoadmap>("/roadmap/generate", { goal: goal.trim(), hours_per_week: Number(hours) });
      onGenerated(next);
      toast.success("Персональный план готов");
    } catch (err) {
      toast.error(errorText(err, "Не удалось составить план"));
    } finally {
      setBusy(false);
    }
  }

  const pct = plan && plan.progress.total ? Math.round((plan.progress.done / plan.progress.total) * 100) : 0;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="relative">
        <div className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-chart-4/15 blur-3xl" aria-hidden />
        <CardTitle className="relative flex items-center gap-2 font-display text-xl">
          <Sparkles className="size-5 text-chart-4" /> Персональный план от ИИ
        </CardTitle>
        <CardDescription className="relative">
          ИИ-преподаватель смотрит на ваш прогресс и слабые темы и раскладывает материалы платформы по неделям.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {!ai.configured ? (
          <AIUnavailable reason={ai.error} compact />
        ) : (
          <form onSubmit={generate} className="grid gap-3 rounded-xl border bg-muted/30 p-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="plan-goal">Цель</Label>
              <Input id="plan-goal" value={goal} maxLength={300} onChange={(e) => setGoal(e.target.value)} placeholder="Например: пройти собеседование на junior Python" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-hours">Часов в неделю</Label>
              <Select value={hours} onValueChange={setHours}>
                <SelectTrigger id="plan-hours">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HOURS.map((h) => (
                    <SelectItem key={h} value={String(h)}>
                      {h} ч
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Wand2 />}
              {busy ? "Составляем…" : plan ? "Обновить план" : "Составить план"}
            </Button>
          </form>
        )}

        {plan ? (
          <div className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm text-muted-foreground">
                План от {formatDate(plan.created_at)} · {plan.hours_per_week} ч в неделю{plan.goal ? ` · цель: ${plan.goal}` : ""}
              </div>
              <div className="flex min-w-48 items-center gap-3 text-sm">
                <Progress value={pct} className="h-2 flex-1" indicatorClassName="bg-chart-4" aria-label={`План выполнен на ${pct}%`} />
                <span className="font-medium tabular-nums">
                  {plan.progress.done}/{plan.progress.total}
                </span>
              </div>
            </div>
            {plan.summary && <p className="leading-relaxed">{plan.summary}</p>}

            <ol className="relative space-y-5 border-l-2 border-dashed border-border pl-6">
              {plan.weeks.map((w) => {
                const done = w.items.filter((i) => i.done).length;
                const complete = done === w.items.length;
                return (
                  <li key={w.week} className="relative">
                    <span
                      className={cn(
                        "absolute -left-[37px] top-0 grid size-7 place-items-center rounded-full border-2 bg-card font-display text-xs font-bold",
                        complete ? "border-success text-success" : "border-chart-4 text-chart-4",
                      )}
                      aria-hidden
                    >
                      {complete ? <CheckCircle2 className="size-4" /> : w.week}
                    </span>
                    <div className="rounded-xl border bg-card p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="font-semibold">
                          Неделя {w.week}
                          {w.focus && <span className="font-normal text-muted-foreground"> · {w.focus}</span>}
                        </h4>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {done}/{w.items.length}
                        </span>
                      </div>
                      {w.goals.length > 0 && (
                        <ul className="mt-2 flex flex-wrap gap-1.5">
                          {w.goals.map((g) => (
                            <li key={g} className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                              {g}
                            </li>
                          ))}
                        </ul>
                      )}
                      <ul className="mt-3 space-y-1">
                        {w.items.map((it) => {
                          const meta = ITEM_META[it.type];
                          return (
                            <li key={`${it.type}:${it.ref}`}>
                              <Link href={itemHref(it)} className="group flex items-start gap-3 rounded-lg p-2 transition-colors hover:bg-accent">
                                {it.done ? (
                                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Выполнено" />
                                ) : (
                                  <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Не выполнено" />
                                )}
                                <span className="min-w-0 flex-1">
                                  <span className={cn("flex items-center gap-1.5 text-sm font-medium", it.done && "text-muted-foreground line-through")}>
                                    <meta.icon className="size-3.5 shrink-0 text-muted-foreground" aria-label={meta.label} />
                                    {it.title}
                                  </span>
                                  {it.why && <span className="mt-0.5 block text-xs text-muted-foreground">{it.why}</span>}
                                </span>
                                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{it.minutes} мин</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </li>
                );
              })}
            </ol>

            {(plan.milestones.length > 0 || plan.tips.length > 0) && (
              <div className="grid gap-4 md:grid-cols-2">
                {plan.milestones.length > 0 && (
                  <div className="rounded-xl border p-4">
                    <h4 className="flex items-center gap-2 font-semibold">
                      <Milestone className="size-4 text-primary" /> Контрольные точки
                    </h4>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground marker:text-primary/60">
                      {plan.milestones.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {plan.tips.length > 0 && (
                  <div className="rounded-xl border p-4">
                    <h4 className="flex items-center gap-2 font-semibold">
                      <Lightbulb className="size-4 text-xp" /> Советы
                    </h4>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground marker:text-xp">
                      {plan.tips.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {ai.configured
              ? "Плана пока нет. Опишите цель и сколько времени готовы уделять — ИИ подберёт уроки, задачи и проекты на 4–8 недель."
              : "Когда ИИ будет подключён, здесь появится план по неделям. А пока ориентируйтесь на путь обучения выше и рекомендации ниже."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
