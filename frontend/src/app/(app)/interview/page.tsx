"use client";

import { ArrowRight, Bot, Code2, MessagesSquare, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";

import { CourseIcon } from "@/components/blocks/course-icon";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Reveal } from "@/components/dashboard/reveal";
import { Page, PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { InterviewTrackSummary } from "@/lib/core-types";
import { DIRECTION_COLORS, DIRECTION_LABELS, SKILL_LABELS } from "@/lib/core/labels";
import { useApi } from "@/lib/core/use-api";

const STEPS = [
  { icon: MessageCircleQuestion, title: "Теория", text: "Частые вопросы с разбором ответа. Отмечайте, что уже знаете." },
  { icon: Code2, title: "Задачи", text: "Алгоритмические задачи с автопроверкой, как на live-coding." },
  { icon: Bot, title: "Пробное интервью", text: "ИИ задаёт вопросы по одному, оценивает ответы и даёт обратную связь." },
];

export default function InterviewPage() {
  const { data, error, reload } = useApi<InterviewTrackSummary[]>("/interview");

  return (
    <Page className="space-y-8">
      <PageHeader title="Подготовка к собеседованию" description="Треки по темам технических интервью: вопросы с ответами, задачи и тренировка с ИИ-интервьюером." />

      <div className="grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <Reveal key={s.title} index={i} className="flex gap-3 rounded-2xl border bg-card p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <s.icon className="size-5" />
            </span>
            <div>
              <div className="font-semibold">{s.title}</div>
              <p className="text-sm text-muted-foreground">{s.text}</p>
            </div>
          </Reveal>
        ))}
      </div>

      {error && !data ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : !data ? (
        <div className="grid gap-5 md:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-52 rounded-2xl" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState icon={MessagesSquare} title="Треков пока нет" description="Скоро здесь появятся вопросы и задачи для подготовки к интервью." />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {data.map((t, i) => {
            const color = DIRECTION_COLORS[t.topic] ?? "var(--primary)";
            const total = t.questions + t.problems;
            const done = t.known + t.solved;
            const pct = total ? Math.round((done / total) * 100) : 0;
            return (
              <Reveal key={t.slug} index={i + 3}>
                <Link
                  href={`/interview/${t.slug}`}
                  className="group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg"
                >
                  <div
                    className="pointer-events-none absolute inset-0 opacity-80"
                    style={{ background: `radial-gradient(circle at 100% 0%, color-mix(in oklch, ${color} 18%, transparent), transparent 55%)` }}
                    aria-hidden
                  />
                  <div className="relative flex items-start gap-4">
                    <CourseIcon icon={t.topic} color={color} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant="outline">{DIRECTION_LABELS[t.topic] ?? t.topic}</Badge>
                        <Badge variant="outline">{SKILL_LABELS[t.level] ?? t.level}</Badge>
                      </div>
                      <h2 className="mt-2 font-display text-xl font-semibold">{t.title}</h2>
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{t.description}</p>
                    </div>
                  </div>
                  <div className="relative mt-auto grid grid-cols-2 gap-3 pt-6 text-sm">
                    <div className="rounded-xl bg-muted/60 p-3">
                      <div className="text-xs text-muted-foreground">Вопросы</div>
                      <div className="font-semibold tabular-nums">
                        {t.known} / {t.questions} знаю
                      </div>
                    </div>
                    <div className="rounded-xl bg-muted/60 p-3">
                      <div className="text-xs text-muted-foreground">Задачи</div>
                      <div className="font-semibold tabular-nums">
                        {t.solved} / {t.problems} решено
                      </div>
                    </div>
                  </div>
                  <div className="relative mt-4 flex items-center gap-3 text-xs text-muted-foreground">
                    <Progress value={pct} className="h-1.5 flex-1" aria-label={`Готовность ${pct}%`} />
                    <span className="tabular-nums">{pct}%</span>
                    <ArrowRight className="size-4 text-primary transition-transform group-hover:translate-x-1" />
                  </div>
                </Link>
              </Reveal>
            );
          })}
        </div>
      )}
    </Page>
  );
}
