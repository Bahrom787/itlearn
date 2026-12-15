"use client";

import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Code2,
  GraduationCap,
  Lightbulb,
  PlayCircle,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { CourseIcon } from "@/components/blocks/course-icon";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { ActivityHeatmap } from "@/components/charts/activity-heatmap";
import { AchievementIcon } from "@/components/dashboard/achievement-icon";
import { CountUp } from "@/components/dashboard/count-up";
import { ProgressRing } from "@/components/dashboard/level-ring";
import { MasteryBars, MasteryRadar } from "@/components/dashboard/mastery-chart";
import { Reveal } from "@/components/dashboard/reveal";
import { StreakFlame } from "@/components/dashboard/streak-flame";
import { XPChart } from "@/components/dashboard/xp-chart";
import { Page } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardData } from "@/lib/core-types";
import { COURSE_STATUS, DIFFICULTY_TONE, DIRECTION_LABELS, courseIconKey, lessonHref, problemHref } from "@/lib/core/labels";
import { useApi } from "@/lib/core/use-api";
import { DIFFICULTY_LABELS, cn, formatDate, formatNumber, plural } from "@/lib/utils";

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-56 rounded-2xl lg:col-span-2" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-44 rounded-2xl" />
        <Skeleton className="h-44 rounded-2xl" />
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  );
}

function Tile({ icon: Icon, label, value, suffix, hint, tone }: { icon: typeof Zap; label: string; value: number; suffix?: string; hint?: string; tone: string }) {
  return (
    <div className="group relative flex items-start gap-4 overflow-hidden rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className={cn("grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br", tone)}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="mt-0.5 font-display text-2xl font-semibold tabular-nums tracking-tight">
          <CountUp value={value} />
          {suffix}
        </div>
        {hint && <div className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</div>}
      </div>
    </div>
  );
}

function SectionTitle({ icon: Icon, children, action }: { icon: typeof Zap; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <CardTitle className="flex items-center gap-2 font-display text-lg">
        <Icon className="size-5 text-primary" />
        {children}
      </CardTitle>
      {action}
    </div>
  );
}

function Hero({ d }: { d: DashboardData }) {
  const { level } = d;
  const toNext = Math.max(0, level.next_level_xp - level.xp);
  const next = d.recommendations.lessons[0];
  return (
    <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/15 via-card to-chart-2/10 p-6 shadow-sm sm:p-8">
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_65%)]" aria-hidden />
      <div className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-primary/20 blur-3xl" aria-hidden />
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
        <ProgressRing value={level.progress} size={132} stroke={11} gradient={["var(--chart-1)", "var(--chart-2)"]} label={`Уровень ${level.level}, прогресс ${Math.round(level.progress * 100)}%`}>
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Уровень</div>
            <div className="font-display text-4xl font-bold leading-none">{level.level}</div>
          </div>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <Badge variant="secondary" className="mb-2">
            <Sparkles /> {level.title}
          </Badge>
          <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Привет, {d.user.name}!</h1>
          <p className="mt-1.5 text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">
              <CountUp value={level.xp} /> XP
            </span>{" "}
            всего · до уровня {level.level + 1} осталось {formatNumber(toNext)} XP
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {next ? (
              <Button asChild size="lg">
                <Link href={lessonHref(next.course_slug, next.lesson_slug)}>
                  <PlayCircle /> Продолжить: {next.lesson_title}
                </Link>
              </Button>
            ) : (
              <Button asChild size="lg">
                <Link href="/courses">
                  <BookOpen /> Выбрать курс
                </Link>
              </Button>
            )}
            <Button asChild size="lg" variant="outline">
              <Link href="/roadmap">Дорожная карта</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TodayCard({ d }: { d: DashboardData }) {
  const { today, streak } = d;
  const ratio = today.goal ? today.xp / today.goal : 0;
  const reached = ratio >= 1;
  return (
    <Card className="h-full">
      <CardHeader>
        <SectionTitle icon={Target}>Сегодня</SectionTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-5">
        <div className="flex items-center gap-4">
          <ProgressRing value={ratio} size={92} stroke={9} trackClassName="stroke-xp/15" barClassName="stroke-xp" label={`${today.xp} из ${today.goal} XP`}>
            <div className="leading-tight">
              <div className="font-display text-xl font-bold tabular-nums">
                <CountUp value={today.xp} />
              </div>
              <div className="text-[11px] text-muted-foreground">из {today.goal}</div>
            </div>
          </ProgressRing>
          <div className="text-sm">
            <div className="font-semibold">{reached ? "Цель дня выполнена!" : "Дневная цель"}</div>
            <p className="mt-0.5 text-muted-foreground">
              {reached ? "Отличный темп. Можно взять задачу посложнее." : `Ещё ${today.goal - today.xp} XP, чтобы закрыть день.`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-xl border bg-streak/5 p-4">
          <StreakFlame active={streak.current > 0} className="size-9" />
          <div>
            <div className="font-display text-2xl font-semibold tabular-nums">
              <CountUp value={streak.current} /> <span className="text-base font-medium">{plural(streak.current, ["день", "дня", "дней"])}</span>
            </div>
            <div className="text-xs text-muted-foreground">серия подряд · рекорд {streak.best}</div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ContinueCard({ d }: { d: DashboardData }) {
  const lessons = d.recommendations.lessons;
  const main = lessons[0];
  return (
    <Card className="h-full overflow-hidden">
      <CardHeader>
        <SectionTitle icon={GraduationCap} action={<Link href="/courses" className="text-sm font-medium text-primary hover:underline">Все курсы</Link>}>
          Продолжить обучение
        </SectionTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {main ? (
          <>
            <Link
              href={lessonHref(main.course_slug, main.lesson_slug)}
              className="group relative overflow-hidden rounded-xl border p-4 transition-colors hover:border-primary/50"
              style={{ background: `linear-gradient(135deg, color-mix(in oklch, ${main.color} 14%, transparent), transparent 70%)` }}
            >
              <div className="text-xs font-medium text-muted-foreground">{main.course_title}</div>
              <div className="mt-1 flex items-center justify-between gap-3">
                <div className="font-display text-lg font-semibold">{main.lesson_title}</div>
                <ArrowRight className="size-5 shrink-0 text-primary transition-transform group-hover:translate-x-1" />
              </div>
              <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
                <Progress value={main.percent} className="h-1.5 flex-1" aria-label={`Курс пройден на ${main.percent}%`} />
                <span className="tabular-nums">{main.percent}%</span>
                <span>· {main.minutes} мин</span>
              </div>
            </Link>
            {lessons.slice(1).map((l) => (
              <Link key={`${l.course_slug}/${l.lesson_slug}`} href={lessonHref(l.course_slug, l.lesson_slug)} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-accent">
                <span className="size-2 shrink-0 rounded-full" style={{ background: l.color }} />
                <span className="min-w-0 flex-1 truncate">
                  {l.lesson_title} <span className="text-muted-foreground">· {l.course_title}</span>
                </span>
                <span className="text-xs text-muted-foreground">{l.minutes} мин</span>
              </Link>
            ))}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-start justify-center gap-3 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
            Нет начатых уроков. Выберите курс, и здесь появится следующий шаг.
            <Button asChild size="sm">
              <Link href="/courses">Открыть каталог</Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DailyCard({ d }: { d: DashboardData }) {
  const daily = d.daily;
  return (
    <Card className="relative h-full overflow-hidden">
      <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-xp/20 blur-2xl" aria-hidden />
      <CardHeader className="relative">
        <SectionTitle icon={CalendarCheck}>Задача дня</SectionTitle>
        <CardDescription>Новая задача каждый день и бонусный опыт за решение.</CardDescription>
      </CardHeader>
      <CardContent className="relative flex flex-1 flex-col gap-4">
        {daily?.task ? (
          <>
            <div>
              <div className="font-display text-lg font-semibold">{daily.task.title}</div>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <span className={cn("rounded-full px-2.5 py-0.5 font-medium", DIFFICULTY_TONE[daily.task.difficulty])}>{DIFFICULTY_LABELS[daily.task.difficulty]}</span>
                <Badge variant="outline">{DIRECTION_LABELS[daily.task.language] ?? daily.task.language}</Badge>
                <Badge variant="outline">{daily.task.minutes} мин</Badge>
                <span className="inline-flex items-center gap-1 rounded-full bg-xp/15 px-2.5 py-0.5 font-semibold text-highlight-foreground dark:text-xp">
                  <Zap className="size-3" /> +{daily.task.xp + daily.bonus_xp} XP
                </span>
              </div>
            </div>
            <div className="mt-auto">
              {daily.completed ? (
                <div className="flex items-center gap-2 text-sm font-medium text-success">
                  <CheckCircle2 className="size-5" /> Решено сегодня. Возвращайтесь завтра!
                </div>
              ) : (
                <Button asChild variant="highlight">
                  <Link href="/daily">
                    Решить задачу <ArrowRight />
                  </Link>
                </Button>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Сегодня задачи дня нет: в каталоге пока нет задач.</p>
        )}
      </CardContent>
    </Card>
  );
}

function RecommendationsCard({ d }: { d: DashboardData }) {
  const { problems, adaptive, weak_topics } = d.recommendations;
  return (
    <Card className="h-full">
      <CardHeader>
        <SectionTitle icon={Lightbulb} action={<Link href="/problems" className="text-sm font-medium text-primary hover:underline">Все задачи</Link>}>
          Рекомендации
        </SectionTitle>
        <CardDescription>
          Подбираем сложность «{DIFFICULTY_LABELS[adaptive.difficulty]}»: {adaptive.reason}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        {problems.length ? (
          problems.map((p) => (
            <Link key={p.slug} href={problemHref(p.slug)} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-accent">
              <Code2 className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-medium">{p.title}</span>
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", DIFFICULTY_TONE[p.difficulty])}>{DIFFICULTY_LABELS[p.difficulty]}</span>
              <span className="w-14 text-right text-xs font-semibold text-highlight-foreground tabular-nums dark:text-xp">+{p.xp} XP</span>
            </Link>
          ))
        ) : (
          <p className="py-2 text-sm text-muted-foreground">Все задачи решены — впечатляет!</p>
        )}
        {weak_topics.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t pt-3 text-xs text-muted-foreground">
            Стоит подтянуть:
            {weak_topics.map((t) => (
              <Badge key={t} variant="outline">
                {DIRECTION_LABELS[t] ?? t}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AchievementsCard({ d }: { d: DashboardData }) {
  return (
    <Card className="h-full">
      <CardHeader>
        <SectionTitle icon={Award} action={<Link href="/achievements" className="text-sm font-medium text-primary hover:underline">Все</Link>}>
          Последние достижения
        </SectionTitle>
      </CardHeader>
      <CardContent>
        {d.achievements.length ? (
          <ul className="space-y-3">
            {d.achievements.map((a) => (
              <li key={a.code} className="flex items-center gap-3">
                <AchievementIcon icon={a.icon} tier={a.tier} unlocked size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{a.title}</div>
                  <div className="truncate text-xs text-muted-foreground">{a.description}</div>
                </div>
                <div className="text-right text-xs text-muted-foreground">{formatDate(a.unlocked_at, { day: "numeric", month: "short" })}</div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex items-center gap-3 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            <Trophy className="size-8 shrink-0 text-xp" />
            Первое достижение — «Первый шаг» — за первый пройденный урок.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function CoursesCard({ d }: { d: DashboardData }) {
  return (
    <Card>
      <CardHeader>
        <SectionTitle icon={BookOpen} action={<Link href="/courses" className="text-sm font-medium text-primary hover:underline">Каталог</Link>}>
          Прогресс по курсам
        </SectionTitle>
      </CardHeader>
      <CardContent>
        {d.courses.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {d.courses.map((c) => (
              <li key={c.slug}>
                <Link href={`/courses/${c.slug}`} className="flex items-center gap-4 rounded-xl border p-3 transition-colors hover:border-primary/40 hover:bg-accent/40">
                  <CourseIcon icon={courseIconKey(c)} color={c.color} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{c.title}</span>
                      <Badge variant={COURSE_STATUS[c.status].variant}>{COURSE_STATUS[c.status].label}</Badge>
                    </div>
                    <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                      <Progress value={c.percent} className="h-1.5 flex-1" indicatorClassName="bg-[var(--c)]" style={{ "--c": c.color } as React.CSSProperties} aria-label={`${c.percent}%`} />
                      <span className="tabular-nums">
                        {c.completed}/{c.lessons}
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Курсы ещё не опубликованы.</p>
        )}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const { data: d, error, reload } = useApi<DashboardData>("/dashboard");

  if (error && !d) {
    return (
      <Page>
        <ErrorAlert message={error} onRetry={reload} />
      </Page>
    );
  }
  if (!d) {
    return (
      <Page>
        <DashboardSkeleton />
      </Page>
    );
  }

  const s = d.stats;
  const totalProblems = Object.values(s.problems_total).reduce((a, b) => a + (b ?? 0), 0);
  const activeDays = d.heatmap.filter((x) => x.xp > 0).length;
  const weekXp = d.xp_chart.slice(-7).reduce((a, b) => a + b.xp, 0);
  const hasMastery = d.mastery.some((m) => m.score > 0);

  return (
    <Page className="space-y-6">
      <h2 className="sr-only">Обзор</h2>
      <div className="grid gap-6 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <Hero d={d} />
        </Reveal>
        <Reveal index={1}>
          <TodayCard d={d} />
        </Reveal>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Reveal index={2}>
          <Tile icon={Code2} label="Решено задач" value={s.solved} hint={totalProblems ? `из ${totalProblems} в каталоге` : undefined} tone="from-primary/15 to-primary/5 text-primary" />
        </Reveal>
        <Reveal index={3}>
          <Tile icon={BookOpen} label="Уроков пройдено" value={s.lessons} hint={`курсов завершено: ${s.courses}`} tone="from-chart-2/20 to-chart-2/5 text-chart-2" />
        </Reveal>
        <Reveal index={4}>
          <Tile
            icon={Target}
            label="Точность решений"
            value={s.acceptance != null ? Math.round(s.acceptance * 100) : 0}
            suffix="%"
            hint={s.submissions ? `${s.submissions} ${plural(s.submissions, ["отправка", "отправки", "отправок"])}` : "ещё нет отправок"}
            tone="from-success/20 to-success/5 text-success"
          />
        </Reveal>
        <Reveal index={5}>
          <Tile icon={Zap} label="XP за неделю" value={weekXp} hint={`активных дней за полгода: ${activeDays}`} tone="from-highlight/30 to-highlight/10 text-highlight-foreground dark:text-highlight" />
        </Reveal>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Reveal index={6}>
          <ContinueCard d={d} />
        </Reveal>
        <Reveal index={7}>
          <DailyCard d={d} />
        </Reveal>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Reveal index={8} className="lg:col-span-3">
          <Card className="h-full">
            <CardHeader>
              <SectionTitle icon={Zap}>Опыт за 2 недели</SectionTitle>
              <CardDescription>{weekXp ? `За последние 7 дней: ${formatNumber(weekXp)} XP` : "Пока пусто: первые XP появятся после урока или задачи."}</CardDescription>
            </CardHeader>
            <CardContent>
              <XPChart data={d.xp_chart} />
            </CardContent>
          </Card>
        </Reveal>
        <Reveal index={9} className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader>
              <SectionTitle icon={Sparkles}>Освоение направлений</SectionTitle>
              <CardDescription>По решённым задачам и пройденным урокам.</CardDescription>
            </CardHeader>
            <CardContent>{hasMastery ? <MasteryRadar data={d.mastery} height={250} /> : <MasteryBars data={d.mastery} />}</CardContent>
          </Card>
        </Reveal>
      </div>

      <Reveal index={10}>
        <Card>
          <CardHeader>
            <SectionTitle icon={CalendarCheck}>Активность</SectionTitle>
            <CardDescription>
              {activeDays} {plural(activeDays, ["активный день", "активных дня", "активных дней"])} за последние полгода
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ActivityHeatmap activity={d.heatmap} />
          </CardContent>
        </Card>
      </Reveal>

      <div className="grid gap-6 lg:grid-cols-2">
        <Reveal index={11}>
          <RecommendationsCard d={d} />
        </Reveal>
        <Reveal index={12}>
          <AchievementsCard d={d} />
        </Reveal>
      </div>

      <Reveal index={13}>
        <CoursesCard d={d} />
      </Reveal>
    </Page>
  );
}
