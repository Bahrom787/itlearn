"use client";

import { ArrowRight, Bot, CalendarCheck, CalendarDays, CheckCircle2, Clock, Flame, Loader2, Sparkles, Trophy, Wand2, XCircle } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { StatCard } from "@/components/blocks/stat-card";
import { Page, PageHeader } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers";
import { AiUnavailable } from "@/components/task/ai-panel";
import { DifficultyBadge, LanguageBadge, TaskStatusIcon, XpBadge } from "@/components/task/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError, post } from "@/lib/api";
import type { DailyResponse, TaskSummary } from "@/lib/practice-types";
import { GENERATOR_LANGUAGES, categoryLabel, difficultyLabel, errorText, languageLabel } from "@/lib/practice/format";
import { useAiStatus, useApiGet } from "@/lib/practice/hooks";
import { cn, plural } from "@/lib/utils";

/** "2026-12-15" → local Date at midnight (no UTC shift). */
function dayDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function TodayCard({ data }: { data: DailyResponse }) {
  const { user } = useAuth();
  const reduce = useReducedMotion();
  const today = data.today;
  if (!today || !today.task) {
    return <EmptyState icon={CalendarDays} title="Сегодня задачи нет" description="Задача дня появится, когда в каталоге будут задачи. Загляните в общий список." action={<Button asChild><Link href="/problems">К задачам</Link></Button>} />;
  }
  const t = today.task;
  const date = dayDate(today.day);
  const streak = user?.streak.current ?? 0;
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      aria-labelledby="today-title"
      className={cn(
        "relative overflow-hidden rounded-3xl border p-6 shadow-sm sm:p-8",
        today.completed ? "border-success/30 bg-gradient-to-br from-success/10 via-card to-card" : "bg-gradient-to-br from-primary/10 via-card to-chart-2/10",
      )}
    >
      <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_65%)] opacity-50" />
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center">
        <div className="flex shrink-0 flex-col items-center justify-center rounded-2xl border bg-card/80 px-5 py-4 text-center shadow-sm backdrop-blur">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{date.toLocaleDateString("ru-RU", { weekday: "long" })}</span>
          <span className="font-display text-4xl font-bold tabular-nums leading-tight">{date.getDate()}</span>
          <span className="text-sm text-muted-foreground">{date.toLocaleDateString("ru-RU", { month: "long" })}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <CalendarCheck className="size-4 text-primary" aria-hidden />
            Задача дня
            {today.completed && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success">
                <CheckCircle2 className="size-3.5" aria-hidden />
                Выполнено, бонус получен
              </span>
            )}
          </div>
          <h2 id="today-title" className="mt-1.5 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            {t.title}
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <DifficultyBadge difficulty={t.difficulty} />
            <LanguageBadge language={t.language} />
            <XpBadge xp={t.xp} />
            <span className="inline-flex items-center gap-1 rounded-full bg-streak/12 px-2.5 py-0.5 text-xs font-semibold text-streak ring-1 ring-inset ring-streak/30">
              <Sparkles className="size-3" aria-hidden />+{today.bonus_xp} XP бонус
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="size-3.5" aria-hidden />~{t.minutes} мин · {categoryLabel(t.category)}
            </span>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            {today.completed
              ? "Отличная работа! Возвращайтесь завтра за новой задачей и не прерывайте серию."
              : streak > 0
                ? `Ваша серия: ${streak} ${plural(streak, ["день", "дня", "дней"])}. Решите задачу дня, чтобы получить бонус и продолжить серию.`
                : "Решите задачу дня, чтобы получить бонусные XP и начать серию занятий."}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col">
          <Button size="lg" asChild variant={today.completed ? "outline" : "default"}>
            <Link href={`/problems/${t.slug}`}>
              {today.completed ? "Открыть снова" : "Решить задачу"}
              <ArrowRight />
            </Link>
          </Button>
        </div>
      </div>
    </motion.section>
  );
}

function HistoryStrip({ data }: { data: DailyResponse }) {
  if (!data.history.length) return null;
  const days = [...data.history].reverse();
  return (
    <section aria-labelledby="history-title" className="rounded-2xl border bg-card p-5 shadow-sm">
      <h2 id="history-title" className="font-semibold">
        Последние две недели
      </h2>
      <ol className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {days.map((h) => {
          const d = dayDate(h.day);
          return (
            <li key={h.day}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href={`/problems/${h.task.slug}`}
                    className={cn(
                      "flex w-14 flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-center transition-colors hover:bg-accent/50",
                      h.completed ? "border-success/40 bg-success/8" : "bg-muted/30",
                    )}
                    aria-label={`${d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}: ${h.task.title}, ${h.completed ? "выполнено" : "не выполнено"}`}
                  >
                    <span className="text-[11px] uppercase text-muted-foreground">{d.toLocaleDateString("ru-RU", { weekday: "short" })}</span>
                    <span className="font-display text-lg font-semibold tabular-nums leading-none">{d.getDate()}</span>
                    {h.completed ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : <XCircle className="size-4 text-muted-foreground/40" aria-hidden />}
                  </Link>
                </TooltipTrigger>
                <TooltipContent>
                  {h.task.title} · {difficultyLabel(h.task.difficulty)}
                </TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const DIFF_OPTIONS = [
  { value: "auto", label: "Подобрать под мой уровень" },
  { value: "easy", label: "Лёгкая" },
  { value: "medium", label: "Средняя" },
  { value: "hard", label: "Сложная" },
];

function GeneratorForm({ onCreated }: { onCreated: (t: TaskSummary) => void }) {
  const status = useAiStatus();
  const [topic, setTopic] = React.useState("");
  const [language, setLanguage] = React.useState<string>("python");
  const [difficulty, setDifficulty] = React.useState("auto");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<{ text: string; ai: boolean } | null>(null);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const task = await post<TaskSummary>("/ai/exercises", { topic: topic.trim(), language, difficulty });
      toast.success("Упражнение готово", { description: task.title });
      onCreated(task);
    } catch (err) {
      setError({ text: errorText(err), ai: err instanceof ApiError && err.status === 503 });
    } finally {
      setBusy(false);
    }
  }

  if (status && !status.configured) return <AiUnavailable status={status} />;
  if (error?.ai) return <AiUnavailable status={{ configured: false, model: null, error: error.text }} />;

  return (
    <form onSubmit={(e) => void generate(e)} className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="gen-topic">Тема упражнения</Label>
        <Input id="gen-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Например: словари, рекурсия, JOIN в SQL" maxLength={200} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="gen-lang">Язык</Label>
          <Select value={language} onValueChange={setLanguage}>
            <SelectTrigger id="gen-lang">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GENERATOR_LANGUAGES.map((l) => (
                <SelectItem key={l} value={l}>
                  {languageLabel(l)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="gen-diff">Сложность</Label>
          <Select value={difficulty} onValueChange={setDifficulty}>
            <SelectTrigger id="gen-diff">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DIFF_OPTIONS.map((d) => (
                <SelectItem key={d.value} value={d.value}>
                  {d.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error.text}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || !topic.trim() || status === null}>
          {busy ? <Loader2 className="animate-spin" /> : <Wand2 />}
          {busy ? "ИИ составляет задачу…" : "Создать упражнение"}
        </Button>
        <span className="text-xs text-muted-foreground">Обычно это занимает 10–30 секунд. Задача с тестами появится в списке ниже.</span>
      </div>
    </form>
  );
}

function GeneratedList() {
  const { data, error, initialLoading, reload } = useApiGet<TaskSummary[]>("/practice/generated");
  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (initialLoading || !data)
    return (
      <div className="space-y-2">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-xl" />
        ))}
      </div>
    );
  if (!data.length) return <EmptyState icon={Bot} title="Здесь появятся ваши упражнения" description="Опишите тему, и ИИ составит задачу с тестами под ваш уровень." className="py-10" />;
  return (
    <ul className="space-y-2">
      {data.map((t) => (
        <li key={t.slug}>
          <Link
            href={`/problems/${t.slug}`}
            className="group flex items-center gap-3 rounded-xl border bg-card p-3.5 transition-colors hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
          >
            <TaskStatusIcon status={t.status} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium group-hover:text-primary">{t.title}</div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <DifficultyBadge difficulty={t.difficulty} />
                <LanguageBadge language={t.language} />
                {t.category && <span className="text-xs text-muted-foreground">{categoryLabel(t.category)}</span>}
              </div>
            </div>
            <XpBadge xp={t.xp} className="hidden sm:inline-flex" />
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function DailyPage() {
  const { data, error, initialLoading, reload } = useApiGet<DailyResponse>("/daily");
  const { user } = useAuth();
  const router = useRouter();

  return (
    <Page>
      <PageHeader title="Задача дня" description="Каждый день новая задача с бонусными XP. Решайте ежедневно, чтобы держать серию." />
      <div className="space-y-8">
        {error ? (
          <ErrorAlert message={error} onRetry={reload} />
        ) : initialLoading || !data ? (
          <div className="space-y-4">
            <Skeleton className="h-52 w-full rounded-3xl" />
            <div className="grid gap-4 sm:grid-cols-3">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-24 rounded-2xl" />
              ))}
            </div>
          </div>
        ) : (
          <>
            <TodayCard data={data} />
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                icon={Flame}
                tone="amber"
                label="Текущая серия"
                value={`${user?.streak.current ?? 0} ${plural(user?.streak.current ?? 0, ["день", "дня", "дней"])}`}
                hint={`Рекорд: ${user?.streak.best ?? 0}`}
              />
              <StatCard icon={Trophy} tone="success" label="Задач дня решено" value={data.completed_total} hint="за всё время" />
              <StatCard icon={Sparkles} tone="primary" label="Бонус сегодня" value={data.today ? `+${data.today.bonus_xp} XP` : "—"} hint="сверх награды за задачу" />
            </div>
            <HistoryStrip data={data} />
          </>
        )}

        <section aria-labelledby="ai-ex-title" className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-primary/20 to-chart-4/20 text-primary">
              <Bot className="size-5" />
            </div>
            <div>
              <h2 id="ai-ex-title" className="font-display text-xl font-semibold">
                Упражнения от ИИ
              </h2>
              <p className="text-sm text-muted-foreground">Персональные задачи с автопроверкой на любую тему.</p>
            </div>
          </div>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <h3 className="mb-4 font-semibold">Новое упражнение</h3>
              <GeneratorForm onCreated={(t) => router.push(`/problems/${t.slug}`)} />
            </div>
            <div>
              <h3 className="mb-3 font-semibold">Мои упражнения</h3>
              <GeneratedList />
            </div>
          </div>
        </section>
      </div>
    </Page>
  );
}
