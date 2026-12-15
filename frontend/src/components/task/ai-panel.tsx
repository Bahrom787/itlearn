"use client";

import { Bot, BookOpen, Bug, Loader2, RotateCw, ScanSearch, Sparkles, WifiOff } from "lucide-react";
import * as React from "react";

import { Markdown } from "@/components/blocks/markdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, post } from "@/lib/api";
import type { AiStatus, CodeReview, ErrorAnalysis, TaskDetail } from "@/lib/practice-types";
import { errorText, isAiUnavailable } from "@/lib/practice/format";
import { cn } from "@/lib/utils";

import { AnalysisView, ReviewView } from "./ai-views";

type Mode = "analyze" | "review" | "explain";

/** Friendly "AI is off" card. */
export function AiUnavailable({ status, className }: { status: AiStatus | null; className?: string }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border border-dashed bg-muted/30 p-4", className)}>
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
        <WifiOff className="size-5" />
      </div>
      <div className="text-sm">
        <p className="font-semibold">ИИ недоступен</p>
        <p className="mt-1 text-muted-foreground">
          ИИ-преподаватель сейчас не подключён{status?.error ? `: ${status.error}` : "."} Задачи, тесты, подсказки автора и решения работают как обычно.
        </p>
      </div>
    </div>
  );
}

function aiErrorMessage(e: unknown): { text: string; unavailable: boolean } {
  if (isAiUnavailable(e)) return { text: errorText(e), unavailable: true };
  if (e instanceof ApiError && e.status === 429) return { text: errorText(e, "Слишком много запросов к ИИ. Подождите немного."), unavailable: false };
  return { text: errorText(e), unavailable: false };
}

type Req<T> = { loading: boolean; error: { text: string; unavailable: boolean } | null; data: T | null };

function useAiRequest<T>() {
  const [state, setState] = React.useState<Req<T>>({ loading: false, error: null, data: null });
  const run = React.useCallback(async (fn: () => Promise<T>) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fn();
      setState({ loading: false, error: null, data });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: aiErrorMessage(e) }));
    }
  }, []);
  return [state, run] as const;
}

function Thinking({ text }: { text: string }) {
  return (
    <div className="space-y-3" aria-busy>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-primary" />
        {text}
      </div>
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  );
}

function RequestError({ error, status, onRetry }: { error: { text: string; unavailable: boolean }; status: AiStatus | null; onRetry: () => void }) {
  if (error.unavailable) return <AiUnavailable status={status ?? { configured: false, model: null, error: error.text }} />;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {error.text}
      <Button size="sm" variant="outline" onClick={onRetry}>
        <RotateCw />
        Повторить
      </Button>
    </div>
  );
}

/** "Объяснить тему": usable inside the workspace and on its own (lesson page). */
export function AiExplain({
  defaultTopic,
  courseSlug,
  lessonSlug,
  status,
  autoFocus,
}: {
  defaultTopic: string;
  courseSlug?: string;
  lessonSlug?: string;
  status: AiStatus | null;
  autoFocus?: boolean;
}) {
  const [topic, setTopic] = React.useState(defaultTopic);
  const [question, setQuestion] = React.useState("");
  const [depth, setDepth] = React.useState<"simple" | "normal" | "deep">("simple");
  const [req, run] = useAiRequest<{ text: string }>();
  const id = React.useId();
  const off = status !== null && !status.configured;

  const submit = () =>
    void run(() =>
      post<{ text: string }>("/ai/explain", {
        topic: topic.trim(),
        question: question.trim() || null,
        depth,
        course_slug: courseSlug ?? null,
        lesson_slug: lessonSlug ?? null,
      }),
    );

  if (off) return <AiUnavailable status={status} />;

  return (
    <div className="space-y-4">
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-topic`}>Тема</Label>
            <Input id={`${id}-topic`} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} placeholder="Например: рекурсия" autoFocus={autoFocus} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-depth`}>Подробность</Label>
            <Select value={depth} onValueChange={(v) => setDepth(v as typeof depth)}>
              <SelectTrigger id={`${id}-depth`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="simple">Просто, с аналогией</SelectItem>
                <SelectItem value="normal">Обычно</SelectItem>
                <SelectItem value="deep">Подробно</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-q`}>Вопрос (необязательно)</Label>
          <Textarea id={`${id}-q`} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={2000} rows={2} placeholder="Что именно непонятно?" />
        </div>
        <div>
          <Button type="submit" disabled={req.loading || (!topic.trim() && !question.trim())}>
            {req.loading ? <Loader2 className="animate-spin" /> : <BookOpen />}
            Объяснить
          </Button>
        </div>
      </form>
      {req.loading ? (
        <Thinking text="ИИ готовит объяснение…" />
      ) : req.error ? (
        <RequestError error={req.error} status={status} onRetry={submit} />
      ) : req.data ? (
        <div className="rounded-xl border bg-card p-4">
          <Markdown className="text-sm">{req.data.text}</Markdown>
        </div>
      ) : null}
    </div>
  );
}

const MODES: { value: Mode; label: string; icon: typeof Bug }[] = [
  { value: "analyze", label: "Разобрать ошибку", icon: Bug },
  { value: "review", label: "Ревью кода", icon: ScanSearch },
  { value: "explain", label: "Объяснить тему", icon: BookOpen },
];

export function AiPanel({
  task,
  code,
  language,
  status,
  lastFailedSubmissionId,
  hasRuns,
  courseSlug,
  lessonSlug,
}: {
  task: TaskDetail;
  code: string;
  language: string;
  status: AiStatus | null;
  /** The latest failed run/submission in this session, if any. */
  lastFailedSubmissionId: string | null;
  hasRuns: boolean;
  courseSlug?: string;
  lessonSlug?: string;
}) {
  const [mode, setMode] = React.useState<Mode>("analyze");
  const [analysis, runAnalysis] = useAiRequest<ErrorAnalysis>();
  const [review, runReview] = useAiRequest<CodeReview>();
  const off = status !== null && !status.configured;
  const base = `/tasks/${encodeURIComponent(task.slug)}`;

  const analyze = () => void runAnalysis(() => post<ErrorAnalysis>(`${base}/analyze`, lastFailedSubmissionId ? { submission_id: lastFailedSubmissionId } : {}));
  const doReview = () => void runReview(() => post<CodeReview>(`${base}/review`, { code, language }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Режим ИИ-помощника" className="inline-flex flex-wrap rounded-xl bg-muted p-1">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="tab"
              aria-selected={mode === m.value}
              onClick={() => setMode(m.value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                mode === m.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <m.icon className="size-4" aria-hidden />
              {m.label}
            </button>
          ))}
        </div>
        {status?.configured && status.model && (
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Sparkles className="size-3" aria-hidden />
            {status.model}
          </span>
        )}
      </div>

      {off ? (
        <AiUnavailable status={status} />
      ) : mode === "analyze" ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            ИИ посмотрит на вашу последнюю попытку и объяснит, почему она не проходит. Готового кода не будет, только направление.
          </p>
          <Button onClick={analyze} disabled={analysis.loading}>
            {analysis.loading ? <Loader2 className="animate-spin" /> : <Bot />}
            {analysis.data ? "Разобрать заново" : "Разобрать ошибку"}
          </Button>
          {!hasRuns && !analysis.data && !analysis.error && <p className="text-xs text-muted-foreground">Совет: сначала запустите код, чтобы ИИ увидел результат тестов.</p>}
          {analysis.loading ? (
            <Thinking text="Разбираем попытку…" />
          ) : analysis.error ? (
            <RequestError error={analysis.error} status={status} onRetry={analyze} />
          ) : analysis.data ? (
            <AnalysisView data={analysis.data} />
          ) : null}
        </div>
      ) : mode === "review" ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Ревью текущего кода из редактора: читаемость, имена, структура и сложность. {task.solved ? "" : "Пока задача не решена, ИИ даёт только направления."}
          </p>
          <Button onClick={doReview} disabled={review.loading || !code.trim()}>
            {review.loading ? <Loader2 className="animate-spin" /> : <ScanSearch />}
            {review.data ? "Проверить снова" : "Сделать ревью"}
          </Button>
          {review.loading ? (
            <Thinking text="Читаем код…" />
          ) : review.error ? (
            <RequestError error={review.error} status={status} onRetry={doReview} />
          ) : review.data ? (
            <ReviewView data={review.data} />
          ) : null}
        </div>
      ) : (
        <AiExplain
          defaultTopic={task.context.type === "lesson" && typeof task.context.lesson_title === "string" ? task.context.lesson_title : task.title}
          courseSlug={courseSlug}
          lessonSlug={lessonSlug}
          status={status}
        />
      )}
    </div>
  );
}
