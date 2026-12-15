"use client";

import { CheckCircle2, Clock, FileCode2, History, Loader2, Play, Send, Upload, XCircle } from "lucide-react";
import * as React from "react";

import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { CodeEditor } from "@/components/editor/code-editor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { SubmissionDetail, SubmissionSummary } from "@/lib/practice-types";
import { formatDateTime, formatMs, languageLabel, shortStatus } from "@/lib/practice/format";
import { useApiGet } from "@/lib/practice/hooks";
import { cn } from "@/lib/utils";

import { ReviewView } from "./ai-views";
import { RunReportView } from "./result-panel";

function SubmissionDialog({
  id,
  onClose,
  onLoadCode,
}: {
  id: string | null;
  onClose: () => void;
  onLoadCode: (code: string, language: string) => void;
}) {
  const { data, error, initialLoading, reload } = useApiGet<SubmissionDetail>(id ? `/submissions/${encodeURIComponent(id)}` : null);
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-4 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{data ? `${data.kind === "submit" ? "Отправка" : "Запуск"} · ${shortStatus(data.status)}` : "Попытка"}</DialogTitle>
          <DialogDescription>
            {data ? `${formatDateTime(data.created_at)} · ${languageLabel(data.language)} · ${data.passed}/${data.total} тестов` : "Загружаем попытку…"}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <ErrorAlert message={error} onRetry={reload} />
        ) : initialLoading || !data ? (
          <Skeleton className="h-72 w-full" />
        ) : (
          <Tabs defaultValue="code" className="min-h-0 flex-1">
            <TabsList>
              <TabsTrigger value="code">Код</TabsTrigger>
              <TabsTrigger value="result">Результат</TabsTrigger>
              {data.review && <TabsTrigger value="review">Ревью</TabsTrigger>}
            </TabsList>
            <TabsContent value="code" className="h-[50dvh] min-h-60 overflow-hidden rounded-xl border">
              <CodeEditor value={data.code} language={data.language} modelKey={`submission-${data.id}`} readOnly />
            </TabsContent>
            <TabsContent value="result" className="max-h-[50dvh] overflow-y-auto pr-1">
              {data.result ? <RunReportView report={data.result} kind={data.kind} /> : <p className="text-sm text-muted-foreground">Отчёт не сохранился.</p>}
            </TabsContent>
            {data.review && (
              <TabsContent value="review" className="max-h-[50dvh] overflow-y-auto pr-1">
                <ReviewView data={data.review} />
              </TabsContent>
            )}
          </Tabs>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Закрыть
          </Button>
          <Button
            disabled={!data}
            onClick={() => {
              if (data) onLoadCode(data.code, data.language);
              onClose();
            }}
          >
            <Upload />
            Загрузить в редактор
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SubmissionsTab({
  slug,
  refreshKey,
  onLoadCode,
}: {
  slug: string;
  refreshKey: number;
  onLoadCode: (code: string, language: string) => void;
}) {
  const { data, error, initialLoading, loading, reload } = useApiGet<SubmissionSummary[]>(`/tasks/${encodeURIComponent(slug)}/submissions`, refreshKey);
  const [openId, setOpenId] = React.useState<string | null>(null);

  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (initialLoading || !data)
    return (
      <div className="space-y-2" aria-busy>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  if (!data.length)
    return <EmptyState icon={History} title="Попыток пока нет" description="Запустите или отправьте решение: здесь появится история с кодом и результатами." className="py-10" />;

  const submits = data.filter((s) => s.kind === "submit");
  const accepted = submits.filter((s) => s.status === "passed").length;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Отправок: {submits.length} · принято: {accepted} · запусков: {data.length - submits.length}
        </span>
        {loading && <Loader2 className="size-4 animate-spin" aria-label="Обновляем" />}
      </div>
      <ul className="space-y-1.5">
        {data.map((s) => {
          const ok = s.status === "passed";
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setOpenId(s.id)}
                className="flex w-full items-center gap-3 rounded-lg border bg-card/50 px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
              >
                {ok ? <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden /> : <XCircle className="size-4 shrink-0 text-destructive" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className={cn("font-medium", ok ? "text-success" : "text-destructive")}>{shortStatus(s.status)}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {s.passed}/{s.total} тестов
                  </span>
                  <span className="block text-xs text-muted-foreground">{formatDateTime(s.created_at)}</span>
                </span>
                <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
                  {s.kind === "submit" ? <Send className="size-3" aria-hidden /> : <Play className="size-3" aria-hidden />}
                  {s.kind === "submit" ? "отправка" : "запуск"}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <FileCode2 className="size-3" aria-hidden />
                  {languageLabel(s.language)}
                </span>
                <span className="hidden items-center gap-1 font-mono text-xs text-muted-foreground sm:inline-flex">
                  <Clock className="size-3" aria-hidden />
                  {formatMs(s.duration_ms)}
                </span>
                {s.xp_awarded > 0 && <span className="text-xs font-semibold text-highlight-foreground dark:text-xp">+{s.xp_awarded} XP</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <SubmissionDialog id={openId} onClose={() => setOpenId(null)} onLoadCode={onLoadCode} />
    </div>
  );
}
