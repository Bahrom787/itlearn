"use client";

import { Activity, Bot, BookOpen, CircleCheckBig, Code2, FolderKanban, MessagesSquare, RefreshCw, Send, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { AdminPage } from "@/components/admin/admin-nav";
import { useAdminResource } from "@/components/admin/admin-api";
import { featureLabel } from "@/components/admin/shared";
import { SystemStatusPanel } from "@/components/admin/system-status";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { StatCard } from "@/components/blocks/stat-card";
import { AXIS_TICK, ChartTooltip, GRID_STROKE, shortDate } from "@/components/charts/chart-tooltip";
import { PageHeader } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdminStats, AIUsageReport, SystemStatus } from "@/lib/admin-types";
import { formatNumber } from "@/lib/utils";

function passColor(rate: number) {
  if (rate < 0.3) return "var(--destructive)";
  if (rate < 0.6) return "var(--warning)";
  return "var(--success)";
}

export default function AdminOverviewPage() {
  const stats = useAdminResource<AdminStats>("/stats");
  const system = useAdminResource<SystemStatus>("/system");
  const ai = useAdminResource<AIUsageReport>("/ai-usage");

  const s = stats.data;
  const today = s?.activity.at(-1)?.users ?? 0;
  const aiCalls = ai.data?.features.reduce((n, f) => n + f.calls, 0) ?? 0;
  const aiErrors = ai.data?.features.reduce((n, f) => n + f.errors, 0) ?? 0;
  const aiTokens = ai.data?.features.reduce((n, f) => n + f.prompt_tokens + f.completion_tokens, 0) ?? 0;

  function reloadAll() {
    stats.reload();
    system.reload();
    ai.reload();
  }

  return (
    <AdminPage>
      <PageHeader
        title="Обзор платформы"
        description="Пользователи, решения, сложные задачи, ИИ и состояние сервисов."
        actions={
          <Button variant="outline" onClick={reloadAll} disabled={stats.loading || system.loading}>
            <RefreshCw className={stats.loading ? "animate-spin" : undefined} />
            Обновить
          </Button>
        }
      />

      {stats.error && !s ? (
        <ErrorAlert message={stats.error} onRetry={stats.reload} />
      ) : !s ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
          <Skeleton className="h-72 rounded-2xl sm:col-span-2 lg:col-span-3" />
          <Skeleton className="h-72 rounded-2xl sm:col-span-2" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard icon={Users} label="Пользователи" value={formatNumber(s.users)} hint="всего зарегистрировано" />
            <StatCard icon={Activity} label="Активны сегодня" value={formatNumber(today)} hint={`за 7 дней: ${formatNumber(s.active_7d)}`} tone="teal" />
            <StatCard icon={Send} label="Отправки решений" value={formatNumber(s.submissions)} hint="проверки «Отправить»" tone="pink" />
            <StatCard
              icon={CircleCheckBig}
              label="Доля успешных"
              value={s.acceptance === null ? "—" : `${Math.round(s.acceptance * 100)}%`}
              hint={s.acceptance === null ? "решений пока нет" : "от всех отправок"}
              tone="success"
            />
            <StatCard
              icon={Bot}
              label="Запросы к ИИ"
              value={ai.data ? formatNumber(aiCalls) : "…"}
              hint={!s.ai.configured ? "ИИ не настроен" : `за 30 дней${aiErrors ? ` · ошибок: ${aiErrors}` : ""}`}
              tone={s.ai.configured ? "amber" : "destructive"}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Активные пользователи</CardTitle>
                <CardDescription>Уникальные ученики, получившие XP, по дням</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={s.activity} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="admin-activity" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.45} />
                          <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="day" tickFormatter={shortDate} tick={AXIS_TICK} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip labelFormatter={shortDate} />} cursor={{ stroke: "var(--border)" }} />
                      <Area type="monotone" dataKey="users" name="Активных" stroke="var(--chart-1)" strokeWidth={2} fill="url(#admin-activity)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Контент</CardTitle>
                <CardDescription>Что сейчас есть на платформе</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2.5">
                {[
                  { label: "Курсы", n: s.content.courses, icon: BookOpen, href: "/admin/courses" },
                  { label: "Уроки", n: s.content.lessons, icon: BookOpen, href: "/admin/courses" },
                  { label: "Задачи", n: s.content.problems, icon: Code2, href: "/admin/problems" },
                  { label: "Мини-проекты", n: s.content.projects, icon: FolderKanban, href: "/admin/projects" },
                  { label: "Треки собеседований", n: s.content.interview_tracks, icon: MessagesSquare, href: "/admin/projects" },
                  { label: "Сгенерировано ИИ", n: s.content.generated, icon: Sparkles, href: "/admin/ai" },
                ].map((c) => (
                  <Link key={c.label} href={c.href} className="rounded-xl border bg-background/40 p-3 transition-colors hover:bg-accent">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <c.icon className="size-3.5" />
                      {c.label}
                    </div>
                    <div className="mt-1 font-display text-xl font-semibold tabular-nums">{formatNumber(c.n)}</div>
                  </Link>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Самые сложные задачи</CardTitle>
                <CardDescription>Наименьшая доля успешных отправок (от 3 попыток)</CardDescription>
              </CardHeader>
              <CardContent>
                {s.hardest_tasks.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">Пока мало отправок: задачи появятся здесь после 3 попыток.</p>
                ) : (
                  <div style={{ height: Math.max(160, s.hardest_tasks.length * 36) }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={s.hardest_tasks.map((t) => ({ ...t, pct: Math.round(t.pass_rate * 100) }))} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" horizontal={false} />
                        <XAxis type="number" domain={[0, 100]} unit="%" tick={AXIS_TICK} tickLine={false} axisLine={false} />
                        <YAxis type="category" dataKey="title" width={150} tick={AXIS_TICK} tickLine={false} axisLine={false} />
                        <Tooltip
                          cursor={{ fill: "var(--accent)", opacity: 0.4 }}
                          content={<ChartTooltip valueFormatter={(v) => `${String(v)}%`} />}
                        />
                        <Bar dataKey="pct" name="Успешных" radius={[0, 6, 6, 0]} barSize={18}>
                          {s.hardest_tasks.map((t) => (
                            <Cell key={t.slug} fill={passColor(t.pass_rate)} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>ИИ за 30 дней</CardTitle>
                <CardDescription>{ai.data ? `${formatNumber(aiCalls)} запросов · ${formatNumber(aiTokens)} токенов` : "Загрузка…"}</CardDescription>
              </CardHeader>
              <CardContent>
                {ai.error && !ai.data ? (
                  <ErrorAlert message={ai.error} onRetry={ai.reload} />
                ) : !ai.data ? (
                  <Skeleton className="h-40 w-full" />
                ) : ai.data.features.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    {ai.data.status.configured ? "Запросов к ИИ ещё не было." : "ИИ не настроен — запросов нет."}{" "}
                    <Link href="/admin/ai" className="text-primary hover:underline">
                      Журнал ИИ
                    </Link>
                  </p>
                ) : (
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={ai.data.features.map((f) => ({ ...f, ok: f.calls - f.errors, label: featureLabel(f.feature) }))} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                        <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval={0} />
                        <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} />
                        <Tooltip cursor={{ fill: "var(--accent)", opacity: 0.4 }} content={<ChartTooltip />} />
                        <Bar dataKey="ok" name="Успешные" stackId="a" fill="var(--chart-2)" />
                        <Bar dataKey="errors" name="Ошибки" stackId="a" fill="var(--destructive)" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Состояние системы</CardTitle>
          <CardDescription>Песочница для проверки кода и подключение к ИИ</CardDescription>
        </CardHeader>
        <CardContent>
          {system.error && !system.data ? (
            <ErrorAlert message={system.error} onRetry={system.reload} />
          ) : !system.data ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Skeleton className="h-36" />
              <Skeleton className="h-36" />
            </div>
          ) : (
            <SystemStatusPanel system={system.data} />
          )}
        </CardContent>
      </Card>
    </AdminPage>
  );
}
