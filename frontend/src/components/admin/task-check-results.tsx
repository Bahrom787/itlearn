"use client";

import { CheckCircle2, ChevronRight, CircleAlert, EyeOff, XCircle } from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import type { JudgeResult, JudgeTest, ValidateResponse, ValidateRun } from "@/lib/admin-types";
import { cn } from "@/lib/utils";

import { ErrorsAlert } from "./shared";

const STATUS_LABELS: Record<string, string> = {
  passed: "все тесты пройдены",
  failed: "есть непройденные тесты",
  timeout: "превышено время",
  compile_error: "ошибка компиляции",
  error: "ошибка выполнения",
};

function Pre({ children, tone }: { children: React.ReactNode; tone?: "error" }) {
  return (
    <pre
      className={cn(
        "max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-code-bg p-2.5 font-mono text-xs leading-relaxed",
        tone === "error" && "border-destructive/40 text-destructive",
      )}
    >
      {children}
    </pre>
  );
}

function TestRow({ t, i }: { t: JudgeTest; i: number }) {
  const [open, setOpen] = React.useState(!t.passed);
  const detail = t.input !== undefined || t.expected !== undefined || t.actual !== undefined || t.error || t.stdout;
  return (
    <li className="rounded-lg border bg-card/60">
      <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm" onClick={() => setOpen((o) => !o)} disabled={!detail}>
        {t.passed ? <CheckCircle2 className="size-4 shrink-0 text-success" /> : <XCircle className="size-4 shrink-0 text-destructive" />}
        <span className="font-medium">{t.name || `Тест ${i + 1}`}</span>
        {t.hidden && (
          <Badge variant="outline" className="gap-1 font-normal text-muted-foreground">
            <EyeOff className="size-3" />
            скрытый
          </Badge>
        )}
        {t.skipped && <span className="text-xs text-muted-foreground">не выполнен</span>}
        {t.time_ms != null && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{t.time_ms} мс</span>}
        {detail && <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", t.time_ms == null && "ml-auto", open && "rotate-90")} />}
      </button>
      {open && detail && (
        <div className="grid gap-2 border-t px-3 py-2.5 text-xs md:grid-cols-3">
          {t.input !== undefined && (
            <div className="min-w-0 space-y-1">
              <div className="text-muted-foreground">Ввод</div>
              <Pre>{t.input || "—"}</Pre>
            </div>
          )}
          {t.expected !== undefined && (
            <div className="min-w-0 space-y-1">
              <div className="text-muted-foreground">Ожидалось</div>
              <Pre>{t.expected}</Pre>
            </div>
          )}
          {t.actual !== undefined && (
            <div className="min-w-0 space-y-1">
              <div className="text-muted-foreground">Получено</div>
              <Pre>{t.actual}</Pre>
            </div>
          )}
          {t.error && (
            <div className="min-w-0 space-y-1 md:col-span-3">
              <div className="text-muted-foreground">Ошибка</div>
              <Pre tone="error">{t.error}</Pre>
            </div>
          )}
          {t.stdout && (
            <div className="min-w-0 space-y-1 md:col-span-3">
              <div className="text-muted-foreground">Вывод программы</div>
              <Pre>{t.stdout}</Pre>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function RunResult({ result }: { result: JudgeResult }) {
  return (
    <div className="space-y-2">
      {result.compile_output && <Pre tone="error">{result.compile_output}</Pre>}
      {result.message && <Pre tone="error">{result.message}</Pre>}
      {!!result.tests?.length && (
        <ul className="space-y-1.5">
          {result.tests.map((t, i) => (
            <TestRow key={i} t={t} i={i} />
          ))}
        </ul>
      )}
    </div>
  );
}

function RunCard({ run }: { run: ValidateRun }) {
  const r = run.result;
  const isStarter = run.what.startsWith("заготовка");
  return (
    <div className={cn("rounded-xl border p-3.5", run.ok ? "border-success/30 bg-success/5" : "border-destructive/30 bg-destructive/5")}>
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        {run.ok ? <CheckCircle2 className="size-5 text-success" /> : <XCircle className="size-5 text-destructive" />}
        <span className="font-medium first-letter:uppercase">{run.what}</span>
        <Badge variant={r.status === "passed" ? "success" : r.status === "failed" ? "warning" : "destructive"}>{STATUS_LABELS[r.status] ?? r.status}</Badge>
        {r.total !== undefined && (
          <span className="text-sm tabular-nums text-muted-foreground">
            {r.passed ?? 0}/{r.total} тестов
          </span>
        )}
        {r.duration_ms !== undefined && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{r.duration_ms} мс</span>}
      </div>
      <p className="mb-2.5 text-sm text-muted-foreground">
        {run.note ?? (isStarter ? "" : run.ok ? "Эталонное решение проходит все тесты." : "Эталонное решение должно проходить все тесты — проверьте решение и тесты.")}
      </p>
      <RunResult result={r} />
    </div>
  );
}

export function TaskCheckResults({ result, stale }: { result: ValidateResponse; stale?: boolean }) {
  return (
    <div className={cn("space-y-3", stale && "opacity-60")}>
      <div
        className={cn(
          "flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium",
          result.ok ? "border-success/40 bg-success/10 text-success" : "border-destructive/40 bg-destructive/10 text-destructive",
        )}
      >
        {result.ok ? <CheckCircle2 className="size-5" /> : <CircleAlert className="size-5" />}
        {result.ok ? "Задача корректна: решение проходит тесты, заготовка — нет" : "Задача не прошла проверку"}
        {stale && <span className="ml-auto text-xs font-normal text-muted-foreground">задача изменилась после проверки</span>}
      </div>
      <ErrorsAlert title="Ошибки в данных задачи" errors={result.errors} />
      {result.runs.map((run, i) => (
        <RunCard key={i} run={run} />
      ))}
    </div>
  );
}
