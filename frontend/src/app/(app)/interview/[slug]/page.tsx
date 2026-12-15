"use client";

import { ArrowLeft, Bot, CheckCircle2, ChevronDown, Circle, CircleDot, Code2, Eye, Lightbulb, MessageCircleQuestion, RefreshCw, RotateCcw, ThumbsUp } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { CourseIcon } from "@/components/blocks/course-icon";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Markdown } from "@/components/blocks/markdown";
import { ChatPanel } from "@/components/chat/chat-panel";
import { Page } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { post, put } from "@/lib/api";
import type { AIStatus, Conversation, InterviewQuestion, InterviewTrack, QuestionMark } from "@/lib/core-types";
import { DIFFICULTY_TONE, DIRECTION_COLORS, DIRECTION_LABELS, SKILL_LABELS, problemHref } from "@/lib/core/labels";
import { errorText, useApi } from "@/lib/core/use-api";
import { DIFFICULTY_LABELS, cn } from "@/lib/utils";

type QFilter = "all" | "todo" | "review" | "known";

const INTERVIEW_PROMPTS = ["Начнём собеседование", "Задай вопрос посложнее", "Спроси меня про сложность алгоритмов", "Подведи итоги и скажи, что подтянуть"];

function QuestionCard({ q, onMark }: { q: InterviewQuestion; onMark: (status: QuestionMark) => void }) {
  const [open, setOpen] = React.useState(false);
  const reduce = useReducedMotion();
  const answerId = `answer-${q.index}`;
  return (
    <div className={cn("rounded-2xl border bg-card shadow-sm transition-colors", q.status === "known" && "border-success/40", q.status === "review" && "border-warning/50")}>
      <div className="flex items-start gap-3 p-5">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-muted font-display text-xs font-bold text-muted-foreground">{q.index + 1}</span>
        <div className="min-w-0 flex-1">
          <h3 className="font-medium leading-snug">{q.question}</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant="outline">{SKILL_LABELS[q.level] ?? q.level}</Badge>
            {q.tags.map((t) => (
              <Badge key={t} variant="secondary">
                {t}
              </Badge>
            ))}
          </div>
        </div>
        {q.status === "known" && <CheckCircle2 className="size-5 shrink-0 text-success" aria-label="Знаю" />}
        {q.status === "review" && <RotateCcw className="size-5 shrink-0 text-warning" aria-label="Повторить" />}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={answerId}
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduce ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            <div className="mx-5 mb-4 rounded-xl border-l-4 border-primary/50 bg-muted/50 p-4">
              <Markdown className="text-sm">{q.answer}</Markdown>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
        <Button variant="ghost" size="sm" aria-expanded={open} aria-controls={answerId} onClick={() => setOpen((o) => !o)}>
          {open ? <ChevronDown className="rotate-180" /> : <Eye />}
          {open ? "Скрыть ответ" : "Показать ответ"}
        </Button>
        <div className="ml-auto flex gap-2">
          <Button
            variant={q.status === "review" ? "secondary" : "outline"}
            size="sm"
            aria-pressed={q.status === "review"}
            onClick={() => onMark(q.status === "review" ? null : "review")}
          >
            <RotateCcw /> Повторить
          </Button>
          <Button
            variant={q.status === "known" ? "default" : "outline"}
            size="sm"
            aria-pressed={q.status === "known"}
            onClick={() => onMark(q.status === "known" ? null : "known")}
            className={cn(q.status === "known" && "bg-success text-white hover:bg-success/90")}
          >
            <ThumbsUp /> Знаю
          </Button>
        </div>
      </div>
    </div>
  );
}

function MockInterview({ track }: { track: InterviewTrack }) {
  const status = useApi<AIStatus>("/ai/status");
  const convs = useApi<Conversation[]>("/ai/conversations");
  const [chosen, setChosen] = React.useState<string | null | undefined>(undefined);
  const [panelKey, setPanelKey] = React.useState("init");

  const previous = (convs.data ?? []).filter((c) => c.mode === "interview" && c.topic === track.title);
  // Resume the latest interview on this track unless the user started a new one.
  const activeId = chosen === undefined ? (previous[0]?.id ?? null) : chosen;

  async function create() {
    const conv = await post<Conversation>("/ai/conversations", { mode: "interview", topic: track.title });
    convs.mutate((prev) => [conv, ...prev]);
    setChosen(conv.id);
    return conv;
  }

  if (convs.error && !convs.data) return <ErrorAlert message={convs.error} onRetry={convs.reload} />;
  if (!convs.data || !status.data) return <Skeleton className="h-[600px] rounded-2xl" />;

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-6">
        <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-chart-4 to-primary text-white">
          <Bot className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">ИИ-интервьюер</div>
          <div className="text-xs text-muted-foreground">Вопросы по одному, оценка от 1 до 5 и разбор после каждого ответа</div>
        </div>
        {activeId && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setChosen(null);
              setPanelKey(`new-${Date.now()}`);
            }}
          >
            <RefreshCw /> Начать заново
          </Button>
        )}
      </div>
      <ChatPanel
        key={panelKey}
        className="h-[620px]"
        conversationId={activeId}
        onCreate={create}
        ai={status.data}
        assistantName="ИИ-интервьюер"
        suggestions={INTERVIEW_PROMPTS}
        emptyTitle={`Пробное собеседование: ${track.title}`}
        emptyDescription="Интервьюер задаст 5–6 вопросов по теме трека, оценит ответы и в конце подскажет, что подтянуть. Отвечайте так, как ответили бы на настоящем интервью."
        placeholder="Ваш ответ…"
      />
    </div>
  );
}

export default function InterviewTrackPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = React.use(params);
  const { data: track, error, reload, mutate } = useApi<InterviewTrack>(`/interview/${encodeURIComponent(slug)}`);
  const [filter, setFilter] = React.useState<QFilter>("all");

  async function mark(index: number, status: QuestionMark) {
    const prev = track?.questions.find((q) => q.index === index)?.status ?? null;
    const apply = (s: QuestionMark) => mutate((t) => ({ ...t, questions: t.questions.map((q) => (q.index === index ? { ...q, status: s } : q)) }));
    apply(status);
    try {
      await put(`/interview/${encodeURIComponent(slug)}/questions/${index}`, { status });
    } catch (e) {
      apply(prev);
      toast.error(errorText(e, "Не удалось сохранить отметку"));
    }
  }

  if (error && !track) {
    return (
      <Page>
        {error === "Трек не найден" ? (
          <EmptyState
            icon={MessageCircleQuestion}
            title="Трек не найден"
            action={
              <Button asChild>
                <Link href="/interview">Все треки</Link>
              </Button>
            }
          />
        ) : (
          <ErrorAlert message={error} onRetry={reload} />
        )}
      </Page>
    );
  }
  if (!track) {
    return (
      <Page className="space-y-6">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-10 w-80 rounded-xl" />
        <Skeleton className="h-48 rounded-2xl" />
        <Skeleton className="h-48 rounded-2xl" />
      </Page>
    );
  }

  const color = DIRECTION_COLORS[track.topic] ?? "var(--primary)";
  const known = track.questions.filter((q) => q.status === "known").length;
  const review = track.questions.filter((q) => q.status === "review").length;
  const solved = track.problems.filter((p) => p.status === "solved").length;
  const questions = track.questions.filter(
    (q) => filter === "all" || (filter === "known" ? q.status === "known" : filter === "review" ? q.status === "review" : q.status !== "known"),
  );

  return (
    <Page className="space-y-6">
      <Link href="/interview" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Все треки
      </Link>

      <section
        className="relative overflow-hidden rounded-2xl border p-6 shadow-sm sm:p-8"
        style={{ background: `linear-gradient(135deg, color-mix(in oklch, ${color} 18%, var(--card)), var(--card) 65%)` }}
      >
        <div className="flex flex-col gap-5 md:flex-row md:items-center">
          <CourseIcon icon={track.topic} color={color} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="outline">{DIRECTION_LABELS[track.topic] ?? track.topic}</Badge>
              <Badge variant="outline">{SKILL_LABELS[track.level] ?? track.level}</Badge>
            </div>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">{track.title}</h1>
            <p className="mt-1.5 max-w-2xl text-muted-foreground">{track.description}</p>
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-3 text-center md:w-64">
            <div className="rounded-xl border bg-card/70 p-3">
              <div className="font-display text-2xl font-semibold tabular-nums">
                {known}/{track.questions.length}
              </div>
              <div className="text-xs text-muted-foreground">вопросов знаю</div>
            </div>
            <div className="rounded-xl border bg-card/70 p-3">
              <div className="font-display text-2xl font-semibold tabular-nums">
                {solved}/{track.problems.length}
              </div>
              <div className="text-xs text-muted-foreground">задач решено</div>
            </div>
          </div>
        </div>
      </section>

      {track.tips && (
        <div className="flex gap-3 rounded-2xl border bg-xp/5 p-5">
          <Lightbulb className="mt-0.5 size-5 shrink-0 text-xp" />
          <div className="min-w-0">
            <div className="mb-1 font-semibold">Советы к интервью</div>
            <Markdown className="text-sm">{track.tips}</Markdown>
          </div>
        </div>
      )}

      <Tabs defaultValue="questions">
        <TabsList className="h-auto w-full flex-wrap sm:w-fit">
          <TabsTrigger value="questions">
            <MessageCircleQuestion /> Вопросы <span className="text-xs opacity-70">{track.questions.length}</span>
          </TabsTrigger>
          <TabsTrigger value="problems">
            <Code2 /> Задачи <span className="text-xs opacity-70">{track.problems.length}</span>
          </TabsTrigger>
          <TabsTrigger value="mock">
            <Bot /> Пробное собеседование с ИИ
          </TabsTrigger>
        </TabsList>

        <TabsContent value="questions" className="space-y-4">
          {track.questions.length === 0 ? (
            <EmptyState icon={MessageCircleQuestion} title="Вопросов пока нет" />
          ) : (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Фильтр вопросов">
                  {(
                    [
                      ["all", `Все · ${track.questions.length}`],
                      ["todo", `Учить · ${track.questions.length - known}`],
                      ["review", `Повторить · ${review}`],
                      ["known", `Знаю · ${known}`],
                    ] as [QFilter, string][]
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={filter === v}
                      onClick={() => setFilter(v)}
                      className={cn("rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground", filter === v && "bg-card text-foreground shadow-sm")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3 text-sm sm:w-56">
                  <Progress value={track.questions.length ? (known / track.questions.length) * 100 : 0} className="h-2 flex-1" indicatorClassName="bg-success" aria-label="Изучено вопросов" />
                  <span className="tabular-nums text-muted-foreground">{track.questions.length ? Math.round((known / track.questions.length) * 100) : 0}%</span>
                </div>
              </div>
              {questions.length ? (
                questions.map((q) => <QuestionCard key={q.index} q={q} onMark={(s) => void mark(q.index, s)} />)
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">В этом фильтре вопросов нет.</p>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="problems">
          {track.problems.length === 0 ? (
            <EmptyState icon={Code2} title="Задач пока нет" />
          ) : (
            <ul className="overflow-hidden rounded-2xl border bg-card shadow-sm">
              {track.problems.map((p) => (
                <li key={p.slug} className="border-b last:border-0">
                  <Link href={problemHref(p.slug)} className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-accent/40">
                    {p.status === "solved" ? (
                      <CheckCircle2 className="size-5 shrink-0 text-success" aria-label="Решена" />
                    ) : p.status === "attempted" ? (
                      <CircleDot className="size-5 shrink-0 text-primary" aria-label="Есть попытки" />
                    ) : (
                      <Circle className="size-5 shrink-0 text-muted-foreground/60" aria-label="Не решена" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {(p.languages ?? [p.language]).map((l) => DIRECTION_LABELS[l] ?? l).join(", ")} · {p.minutes} мин
                      </span>
                    </span>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", DIFFICULTY_TONE[p.difficulty])}>{DIFFICULTY_LABELS[p.difficulty]}</span>
                    <span className="hidden w-16 text-right text-xs font-semibold text-highlight-foreground tabular-nums sm:block dark:text-xp">+{p.xp} XP</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="mock">
          <MockInterview track={track} />
        </TabsContent>
      </Tabs>
    </Page>
  );
}
