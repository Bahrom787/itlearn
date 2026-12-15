"use client";

import { BookKey, Check, Copy, Lock, ShieldAlert } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/blocks/confirm-dialog";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { CodeEditor } from "@/components/editor/code-editor";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { post } from "@/lib/api";
import type { RevealResponse, SolutionResponse, TaskDetail } from "@/lib/practice-types";
import { errorText, languageLabel } from "@/lib/practice/format";
import { useApiGet } from "@/lib/practice/hooks";
import { cn } from "@/lib/utils";

const ATTEMPTS_TO_REVEAL = 3;

export function SolutionTab({
  task,
  language,
  onUpdate,
}: {
  task: TaskDetail;
  language: string;
  onUpdate: (fn: (t: TaskDetail) => TaskDetail) => void;
}) {
  const unlocked = task.solved || task.revealed;
  const [lang, setLang] = React.useState(language);
  const shownLang = task.languages.includes(lang) ? lang : task.language;
  const { data, error, initialLoading, reload } = useApiGet<SolutionResponse>(
    unlocked ? `/tasks/${encodeURIComponent(task.slug)}/solution?language=${encodeURIComponent(shownLang)}` : null,
  );
  const [confirm, setConfirm] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  async function reveal() {
    try {
      await post<RevealResponse>(`/tasks/${encodeURIComponent(task.slug)}/reveal`);
      onUpdate((t) => ({ ...t, revealed: true, reward: t.solved ? t.reward : 0 }));
    } catch (e) {
      toast.error(errorText(e));
      throw e;
    }
  }

  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Не удалось скопировать");
    }
  }

  if (!unlocked) {
    const canReveal = task.attempts >= ATTEMPTS_TO_REVEAL;
    return (
      <div className="space-y-5">
        <div className="rounded-xl border bg-muted/30 p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Lock className="size-5" />
            </div>
            <div>
              <h3 className="font-semibold">Эталонное решение пока закрыто</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Оно откроется, когда вы решите задачу. Если совсем не получается, после {ATTEMPTS_TO_REVEAL} отправок решение можно посмотреть, но тогда
                задача не принесёт XP.
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Отправок сделано</span>
              <span className="tabular-nums">
                {Math.min(task.attempts, ATTEMPTS_TO_REVEAL)} / {ATTEMPTS_TO_REVEAL}
              </span>
            </div>
            <Progress value={(Math.min(task.attempts, ATTEMPTS_TO_REVEAL) / ATTEMPTS_TO_REVEAL) * 100} className="h-1.5" aria-label="Отправок до открытия решения" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => setConfirm(true)} disabled={!canReveal}>
            <BookKey />
            Показать решение
          </Button>
          {!canReveal && (
            <span className="text-xs text-muted-foreground">
              Ещё {ATTEMPTS_TO_REVEAL - task.attempts} {ATTEMPTS_TO_REVEAL - task.attempts === 1 ? "отправка" : "отправки"}. А пока загляните в подсказки.
            </span>
          )}
        </div>
        <ConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          title="Показать эталонное решение?"
          description={
            <>
              После этого задача даст <b>0 XP</b>, даже если вы решите её сами. Попробуйте сначала подсказки или разбор ошибки от ИИ: так вы научитесь
              большему.
            </>
          }
          confirmLabel="Показать решение"
          onConfirm={reveal}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {task.revealed && !task.solved && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          Решение открыто досрочно: XP за задачу не начисляется. Разберите его и попробуйте написать своё с нуля.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {task.languages.length > 1 && (
          <div role="tablist" aria-label="Язык решения" className="inline-flex rounded-lg bg-muted p-0.5">
            {task.languages.map((l) => (
              <button
                key={l}
                type="button"
                role="tab"
                aria-selected={l === shownLang}
                onClick={() => setLang(l)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  l === shownLang ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {languageLabel(l)}
              </button>
            ))}
          </div>
        )}
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => void copy()} disabled={!data}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Скопировано" : "Копировать"}
        </Button>
      </div>
      {error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : initialLoading || !data ? (
        <Skeleton className="h-72 w-full" />
      ) : (
        <div className="h-80 min-h-60 flex-1 overflow-hidden rounded-xl border">
          <CodeEditor value={data.code || "// Решение для этого языка не добавлено"} language={data.language} modelKey={`solution-${task.slug}-${data.language}`} readOnly />
        </div>
      )}
    </div>
  );
}
