"use client";

import { Award, Zap } from "lucide-react";
import * as React from "react";

import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { AchievementIcon, TIER_LABELS } from "@/components/dashboard/achievement-icon";
import { CountUp } from "@/components/dashboard/count-up";
import { ProgressRing } from "@/components/dashboard/level-ring";
import { Reveal } from "@/components/dashboard/reveal";
import { Page, PageHeader } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers";
import { Skeleton } from "@/components/ui/skeleton";
import type { Achievement, AchievementsResponse, XPEvent } from "@/lib/core-types";
import { useApi } from "@/lib/core/use-api";
import { cn, formatDate, formatNumber } from "@/lib/utils";

type Filter = "all" | "unlocked" | "locked";

const TIER_TEXT: Record<Achievement["tier"], string> = {
  bronze: "text-[oklch(0.62_0.12_50)]",
  silver: "text-muted-foreground",
  gold: "text-highlight-foreground dark:text-xp",
};

function AchievementCard({ a }: { a: Achievement }) {
  const progress = Math.min(a.goal, a.progress ?? (a.unlocked ? a.goal : 0));
  const pct = a.goal ? Math.round((progress / a.goal) * 100) : 0;
  return (
    <div
      className={cn(
        "relative flex h-full flex-col gap-4 overflow-hidden rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md",
        a.unlocked ? "border-xp/30" : "bg-card/70",
      )}
    >
      {a.unlocked && <div className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-xp/15 blur-2xl" aria-hidden />}
      <div className="relative flex items-start gap-4">
        <AchievementIcon icon={a.icon} tier={a.tier} unlocked={a.unlocked} />
        <div className="min-w-0 flex-1">
          <div className={cn("text-[11px] font-semibold uppercase tracking-wider", TIER_TEXT[a.tier])}>{TIER_LABELS[a.tier]}</div>
          <h3 className={cn("font-semibold leading-snug", !a.unlocked && "text-muted-foreground")}>{a.title}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{a.description}</p>
        </div>
      </div>
      <div className="relative mt-auto flex items-center gap-3 text-xs">
        {a.unlocked ? (
          <span className="text-success">Получено {formatDate(a.unlocked_at)}</span>
        ) : (
          <>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={a.goal} aria-valuenow={progress} aria-label={`${a.title}: ${progress} из ${a.goal}`}>
              <div className="h-full rounded-full bg-primary/70 transition-[width] duration-700" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-muted-foreground tabular-nums">
              {formatNumber(progress)}/{formatNumber(a.goal)}
            </span>
          </>
        )}
        {a.xp > 0 && (
          <span className={cn("ml-auto inline-flex items-center gap-0.5 font-semibold tabular-nums", a.unlocked ? "text-highlight-foreground dark:text-xp" : "text-muted-foreground")}>
            <Zap className="size-3" />+{a.xp}
          </span>
        )}
      </div>
    </div>
  );
}

const REASONS: Record<string, string> = {
  lesson: "Урок",
  task: "Задача",
  problem: "Задача",
  daily: "Задача дня",
  project: "Проект",
  achievement: "Достижение",
};

export default function AchievementsPage() {
  const { user } = useAuth();
  const { data, error, reload } = useApi<AchievementsResponse>("/achievements");
  const history = useApi<XPEvent[]>("/xp/history");
  const [filter, setFilter] = React.useState<Filter>("all");

  const items = React.useMemo(() => {
    const list = data?.items ?? [];
    const sorted = [...list].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || (b.progress ?? 0) / b.goal - (a.progress ?? 0) / a.goal);
    return sorted.filter((a) => filter === "all" || (filter === "unlocked" ? a.unlocked : !a.unlocked));
  }, [data, filter]);

  const earnedXp = (data?.items ?? []).filter((a) => a.unlocked).reduce((s, a) => s + a.xp, 0);

  return (
    <Page className="space-y-6">
      <PageHeader title="Достижения" description="Награды за регулярность, решённые задачи и пройденные курсы. Каждое достижение приносит дополнительный опыт." />

      {error && !data ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : !data ? (
        <div className="space-y-6">
          <Skeleton className="h-36 rounded-2xl" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 9 }, (_, i) => (
              <Skeleton key={i} className="h-40 rounded-2xl" />
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="relative flex items-center gap-5 overflow-hidden rounded-2xl border bg-gradient-to-br from-xp/15 via-card to-card p-6 shadow-sm lg:col-span-2">
              <ProgressRing value={data.total ? data.unlocked / data.total : 0} size={104} stroke={10} trackClassName="stroke-xp/15" barClassName="stroke-xp" label={`Открыто ${data.unlocked} из ${data.total}`}>
                <Award className="size-8 text-xp" />
              </ProgressRing>
              <div>
                <div className="font-display text-3xl font-semibold tabular-nums">
                  <CountUp value={data.unlocked} /> <span className="text-lg text-muted-foreground">из {data.total}</span>
                </div>
                <p className="text-muted-foreground">достижений открыто · +{formatNumber(earnedXp)} XP за них</p>
                {user && (
                  <p className="mt-2 text-sm">
                    Уровень <b>{user.level.level}</b> · {user.level.title} · {formatNumber(user.xp)} XP
                  </p>
                )}
              </div>
            </div>
            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <h3 className="font-semibold">Последний опыт</h3>
              {history.data && history.data.length > 0 ? (
                <ul className="mt-3 space-y-2 text-sm">
                  {history.data.slice(0, 5).map((e) => (
                    <li key={`${e.created_at}-${e.title}`} className="flex items-center gap-2">
                      <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{REASONS[e.reason] ?? "Опыт"}</span>
                      <span className="min-w-0 flex-1 truncate">{e.title}</span>
                      <span className="font-semibold text-highlight-foreground tabular-nums dark:text-xp">+{e.amount}</span>
                    </li>
                  ))}
                </ul>
              ) : history.data ? (
                <p className="mt-2 text-sm text-muted-foreground">Здесь появятся начисления XP за уроки, задачи и достижения.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  <Skeleton className="h-5" />
                  <Skeleton className="h-5" />
                  <Skeleton className="h-5" />
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-1 rounded-xl bg-muted p-1 sm:w-fit" role="group" aria-label="Фильтр достижений">
            {(
              [
                ["all", `Все · ${data.total}`],
                ["unlocked", `Открытые · ${data.unlocked}`],
                ["locked", `В процессе · ${data.total - data.unlocked}`],
              ] as [Filter, string][]
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={filter === v}
                onClick={() => setFilter(v)}
                className={cn("flex-1 rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:flex-none", filter === v && "bg-card text-foreground shadow-sm")}
              >
                {label}
              </button>
            ))}
          </div>

          {items.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((a, i) => (
                <Reveal key={a.code} index={i}>
                  <AchievementCard a={a} />
                </Reveal>
              ))}
            </div>
          ) : (
            <EmptyState icon={Award} title={filter === "unlocked" ? "Пока ничего не открыто" : "Все достижения получены!"} description={filter === "unlocked" ? "Пройдите первый урок — и первое достижение ваше." : "Вы собрали всю коллекцию."} />
          )}
        </>
      )}
    </Page>
  );
}
