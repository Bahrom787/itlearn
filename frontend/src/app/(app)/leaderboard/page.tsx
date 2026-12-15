"use client";

import { Crown, Medal, Trophy, Zap } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Reveal } from "@/components/dashboard/reveal";
import { Page, PageHeader } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { LeaderRow } from "@/lib/core-types";
import { useApi } from "@/lib/core/use-api";
import { cn, formatNumber } from "@/lib/utils";

const PODIUM = [
  { place: 2, height: "h-24", tone: "from-[oklch(0.86_0.01_260)] to-[oklch(0.62_0.02_260)]", icon: Medal },
  { place: 1, height: "h-32", tone: "from-[oklch(0.88_0.15_90)] to-[oklch(0.7_0.16_70)]", icon: Crown },
  { place: 3, height: "h-16", tone: "from-[oklch(0.72_0.12_55)] to-[oklch(0.55_0.11_45)]", icon: Medal },
];

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "?"
  );
}

function Avatar({ name, me, className }: { name: string; me?: boolean; className?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full font-semibold", me ? "bg-primary text-primary-foreground" : "bg-muted text-foreground", className)} aria-hidden>
      {initials(name)}
    </span>
  );
}

export default function LeaderboardPage() {
  const { data, error, reload } = useApi<LeaderRow[]>("/leaderboard");
  const me = data?.find((r) => r.me);

  return (
    <Page className="max-w-4xl space-y-6">
      <PageHeader title="Рейтинг недели" description="Опыт, набранный за последние 7 дней. Рейтинг обновляется каждый день — у всех равные шансы." />

      {error && !data ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : !data ? (
        <div className="space-y-4">
          <Skeleton className="h-56 rounded-2xl" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-14 rounded-xl" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="На этой неделе рейтинг пуст"
          description="Пройдите урок или решите задачу — и займите первое место."
          action={
            <Button asChild>
              <Link href="/problems">Решать задачи</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-b from-primary/10 to-card px-4 pt-8 shadow-sm">
            <div className="mx-auto grid max-w-lg grid-cols-3 items-end gap-3">
              {PODIUM.map(({ place, height, tone, icon: Icon }, i) => {
                const row = data[place - 1];
                return (
                  <Reveal key={place} index={i} className="flex flex-col items-center text-center">
                    {row ? (
                      <>
                        <Avatar name={row.name} me={row.me} className={cn("size-12 text-sm ring-4 ring-card", place === 1 && "size-14")} />
                        <div className="mt-2 w-full truncate text-sm font-semibold">{row.name}</div>
                        <div className="text-xs text-muted-foreground tabular-nums">{formatNumber(row.week_xp)} XP</div>
                      </>
                    ) : (
                      <div className="text-xs text-muted-foreground">Свободно</div>
                    )}
                    <div className={cn("mt-3 grid w-full place-items-center rounded-t-xl bg-gradient-to-b text-white", height, tone)}>
                      <span className="flex flex-col items-center">
                        <Icon className="size-5" />
                        <span className="font-display text-xl font-bold">{place}</span>
                      </span>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>

          {me && (
            <div className="flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm">
              <Zap className="size-5 text-primary" />
              Вы на <b className="tabular-nums">{me.rank}</b> месте с {formatNumber(me.week_xp)} XP за неделю.
            </div>
          )}

          <ol className="overflow-hidden rounded-2xl border bg-card shadow-sm" aria-label="Таблица рейтинга">
            {data.map((r, i) => (
              <li key={`${r.rank}-${r.name}`}>
                <Reveal index={Math.min(i, 8)} className={cn("flex items-center gap-4 border-b px-4 py-3 last:border-0", r.me && "bg-primary/5")}>
                  <span className={cn("w-7 text-center font-display font-bold tabular-nums", r.rank <= 3 ? "text-highlight-foreground dark:text-xp" : "text-muted-foreground")}>{r.rank}</span>
                  <Avatar name={r.name} me={r.me} className="size-9 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {r.name}
                      {r.me && <span className="ml-1.5 text-xs font-normal text-primary">(вы)</span>}
                    </span>
                    <span className="text-xs text-muted-foreground">Уровень {r.level}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                    <Zap className="size-4 text-xp" />
                    {formatNumber(r.week_xp)}
                  </span>
                </Reveal>
              </li>
            ))}
          </ol>
          {!me && <p className="text-center text-sm text-muted-foreground">Вас пока нет в топ-20 недели. Каждый урок и задача приближают к таблице!</p>}
        </>
      )}
    </Page>
  );
}
