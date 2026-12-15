"use client";

import { ArrowRight, CheckCircle2, Code2, Compass, FolderKanban, List, Loader2, Map as MapIcon, Star } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { CourseIcon } from "@/components/blocks/course-icon";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Page, PageHeader } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers";
import { PathFlow } from "@/components/roadmap/path-flow";
import { PersonalPlan } from "@/components/roadmap/personal-plan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { patch } from "@/lib/api";
import type { PathGraph, RoadmapResponse } from "@/lib/core-types";
import { COURSE_STATUS, DIFFICULTY_TONE, courseIconKey, lessonHref, problemHref } from "@/lib/core/labels";
import { errorText, useApi } from "@/lib/core/use-api";
import type { User } from "@/lib/types";
import { DIFFICULTY_LABELS, cn } from "@/lib/utils";

const LEGEND = [
  { label: "Пройден", className: "border-success bg-success/20" },
  { label: "В процессе", className: "border-primary bg-primary/20" },
  { label: "Доступен", className: "border-border bg-card" },
  { label: "Закрыт", className: "border-dashed border-border bg-muted" },
];

function PathList({ path }: { path: PathGraph }) {
  return (
    <ol className="space-y-2">
      {path.nodes.map((n) => (
        <li key={n.slug}>
          <Link href={`/courses/${n.slug}`} className="flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-accent/40">
            <span className="w-6 text-center font-display text-sm font-bold text-muted-foreground">{n.step}</span>
            <CourseIcon icon={courseIconKey(n)} color={n.color} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{n.title}</span>
              <span className="text-xs text-muted-foreground">
                {n.completed}/{n.lessons} уроков · {n.percent}%
              </span>
            </span>
            <Badge variant={COURSE_STATUS[n.status].variant}>{COURSE_STATUS[n.status].label}</Badge>
          </Link>
        </li>
      ))}
    </ol>
  );
}

export default function RoadmapPage() {
  const { user, setUser } = useAuth();
  const roadmap = useApi<RoadmapResponse>("/roadmap");
  const paths = useApi<PathGraph[]>("/paths");
  const [picked, setPicked] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const r = roadmap.data;
  const mine = r?.path?.slug ?? null;
  const selectedSlug = picked ?? mine ?? paths.data?.[0]?.slug ?? null;
  const path: PathGraph | null = paths.data?.find((p) => p.slug === selectedSlug) ?? (r?.path?.slug === selectedSlug ? r.path : null) ?? null;

  async function makeMine() {
    if (!path) return;
    setSaving(true);
    try {
      const u = await patch<User>("/auth/me", { path_slug: path.slug });
      setUser(u);
      setPicked(null);
      roadmap.reload();
      toast.success(`Путь «${path.title}» теперь основной`);
    } catch (e) {
      toast.error(errorText(e, "Не удалось сменить путь"));
    } finally {
      setSaving(false);
    }
  }

  const loadError = roadmap.error && !r ? roadmap.error : paths.error && !paths.data ? paths.error : null;

  return (
    <Page className="space-y-6">
      <PageHeader
        title="Дорожная карта"
        description="Путь обучения от первого курса до уверенного уровня. Курсы открываются по мере прохождения — нажмите на карточку, чтобы перейти."
        actions={
          paths.data && paths.data.length > 0 ? (
            <Select value={selectedSlug ?? undefined} onValueChange={setPicked}>
              <SelectTrigger className="h-10 w-64" aria-label="Путь обучения">
                <Compass className="size-4 text-primary" />
                <SelectValue placeholder="Выберите путь" />
              </SelectTrigger>
              <SelectContent>
                {paths.data.map((p) => (
                  <SelectItem key={p.slug} value={p.slug}>
                    {p.title}
                    {p.slug === mine ? " · мой" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null
        }
      />

      {loadError ? (
        <ErrorAlert
          message={loadError}
          onRetry={() => {
            roadmap.reload();
            paths.reload();
          }}
        />
      ) : !r || !paths.data ? (
        <div className="space-y-6">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-[520px] rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : !path ? (
        <EmptyState icon={MapIcon} title="Пути обучения ещё не созданы" description="Когда команда платформы добавит пути, здесь появится карта курсов." />
      ) : (
        <>
          <Card className="overflow-hidden">
            <CardHeader>
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div>
                  <CardTitle className="flex flex-wrap items-center gap-2 font-display text-2xl">
                    {path.title}
                    {path.slug === mine && (
                      <Badge variant="secondary">
                        <Star className="fill-current" /> Мой путь
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription className="mt-1 max-w-2xl text-base">{path.description}</CardDescription>
                </div>
                <div className="flex shrink-0 flex-col items-stretch gap-3 md:w-64">
                  <div className="flex items-center gap-3 text-sm">
                    <Progress value={path.percent} className="h-2 flex-1" aria-label={`Путь пройден на ${path.percent}%`} />
                    <span className="font-semibold tabular-nums">{path.percent}%</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Пройдено курсов: {path.nodes.filter((n) => n.status === "completed").length} из {path.nodes.length}
                  </div>
                  {path.slug !== mine && (
                    <Button variant="outline" size="sm" onClick={() => void makeMine()} disabled={saving}>
                      {saving ? <Loader2 className="animate-spin" /> : <Star />} Сделать основным
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="graph">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <TabsList>
                    <TabsTrigger value="graph">
                      <MapIcon /> Карта
                    </TabsTrigger>
                    <TabsTrigger value="list">
                      <List /> Список
                    </TabsTrigger>
                  </TabsList>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Обозначения">
                    {LEGEND.map((l) => (
                      <li key={l.label} className="flex items-center gap-1.5">
                        <span className={cn("size-3 rounded border-2", l.className)} />
                        {l.label}
                      </li>
                    ))}
                  </ul>
                </div>
                <TabsContent value="graph" className="mt-2">
                  {path.nodes.length ? <PathFlow path={path} /> : <p className="py-8 text-center text-sm text-muted-foreground">В этом пути пока нет опубликованных курсов.</p>}
                </TabsContent>
                <TabsContent value="list" className="mt-2">
                  <PathList path={path} />
                </TabsContent>
              </Tabs>

              {path.projects.length > 0 && (
                <div className="mt-6">
                  <h3 className="mb-3 flex items-center gap-2 font-semibold">
                    <FolderKanban className="size-4 text-primary" /> Мини-проекты на этом пути
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {path.projects.map((p) => (
                      <Link
                        key={p.slug}
                        href={`/projects/${p.slug}`}
                        className={cn(
                          "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors hover:bg-accent",
                          p.completed && "border-success/40 bg-success/10",
                        )}
                      >
                        {p.completed ? <CheckCircle2 className="size-4 text-success" /> : <FolderKanban className="size-4 text-muted-foreground" />}
                        {p.title}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <PersonalPlan
            plan={r.personal}
            ai={r.ai}
            defaultGoal={user?.goal ?? ""}
            onGenerated={(plan) => roadmap.mutate((prev) => ({ ...prev, personal: plan }))}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="font-display text-lg">Следующие уроки</CardTitle>
                <CardDescription>Продолжайте начатое или откройте следующий курс пути.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1">
                {r.recommendations.lessons.length ? (
                  r.recommendations.lessons.map((l) => (
                    <Link
                      key={`${l.course_slug}/${l.lesson_slug}`}
                      href={lessonHref(l.course_slug, l.lesson_slug)}
                      className="group flex items-center gap-3 rounded-lg p-2 text-sm transition-colors hover:bg-accent"
                    >
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: l.color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{l.lesson_title}</span>
                        <span className="text-xs text-muted-foreground">
                          {l.course_title} · {l.minutes} мин
                        </span>
                      </span>
                      <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">Все доступные уроки пройдены. Откройте новый курс в каталоге.</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="font-display text-lg">Задачи для практики</CardTitle>
                <CardDescription>{r.recommendations.adaptive.reason}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1">
                {r.recommendations.problems.length ? (
                  r.recommendations.problems.map((p) => (
                    <Link key={p.slug} href={problemHref(p.slug)} className="flex items-center gap-3 rounded-lg p-2 text-sm transition-colors hover:bg-accent">
                      <Code2 className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate font-medium">{p.title}</span>
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", DIFFICULTY_TONE[p.difficulty])}>{DIFFICULTY_LABELS[p.difficulty]}</span>
                    </Link>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">Нерешённых задач не осталось.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </Page>
  );
}
