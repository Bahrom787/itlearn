"use client";

import { AlertTriangle, CheckCircle2, ChevronRight, Clock, EyeOff, FlaskConical, Loader2, SkipForward, Timer, XCircle } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import * as React from "react";

import { Progress } from "@/components/ui/progress";
import type { JudgeReport, PublicTest, TestResult } from "@/lib/practice-types";
import { describeTest, formatMs, runStatusMeta } from "@/lib/practice/format";
import { cn } from "@/lib/utils";

import { OutputBlock } from "./output-block";

function TestIcon({ t }: { t: TestResult }) {
  if (t.skipped) return <SkipForward className="size-4 text-muted-foreground" aria-label="Не выполнен" />;
  if (t.passed) return <CheckCircle2 className="size-4 text-success" aria-label="Пройден" />;
  if (t.timeout) return <Timer className="size-4 text-warning" aria-label="Превышено время" />;
  return <XCircle className="size-4 text-destructive" aria-label="Не пройден" />;
}

function TestRow({ t, defaultOpen }: { t: TestResult; defaultOpen: boolean }) {
  const [open, setOpen] = React.useState(defaultOpen);
  const hasBody = !t.hidden || !!t.error;
  const id = React.useId();
  return (
    <li className={cn("rounded-lg border bg-card/50", !t.passed && !t.skipped && "border-destructive/25")}>
      <button
        type="button"
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm disabled:cursor-default"
        onClick={() => setOpen((o) => !o)}
        disabled={!hasBody}
        aria-expanded={hasBody ? open : undefined}
        aria-controls={hasBody ? id : undefined}
      >
        <TestIcon t={t} />
        <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
        {t.hidden && (
          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
            <EyeOff className="size-3" aria-hidden />
            скрытый
          </span>
        )}
        {typeof t.time_ms === "number" && <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{formatMs(t.time_ms)}</span>}
        {hasBody && <ChevronRight className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-90")} aria-hidden />}
      </button>
      {hasBody && open && (
        <div id={id} className="grid gap-2.5 border-t px-3 py-3">
          {t.error && <OutputBlock label={t.passed ? "Сообщение" : "Что не так"} text={t.error} tone="destructive" />}
          {!t.hidden && (
            <>
              {t.input !== undefined && t.input !== "" && <OutputBlock label="Входные данные" text={t.input} />}
              {(t.expected !== undefined || t.actual !== undefined) && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {t.expected !== undefined && <OutputBlock label="Ожидалось" text={t.expected} tone="success" />}
                  {t.actual !== undefined && <OutputBlock label="Получено" text={t.actual} tone={t.passed ? "success" : "destructive"} />}
                </div>
              )}
              {t.details && t.details.length > 0 && (
                <ul className="space-y-1 text-sm">
                  {t.details.map((d, i) => (
                    <li key={i} className={cn("flex gap-2", d.startsWith("✗") ? "text-destructive" : "text-success")}>
                      <span aria-hidden>{d.slice(0, 1)}</span>
                      <span className="text-foreground/90">{d.slice(1).trim()}</span>
                    </li>
                  ))}
                </ul>
              )}
              {t.stdout && <OutputBlock label="Вывод (stdout)" text={t.stdout} />}
              {t.stderr && <OutputBlock label="Ошибки (stderr)" text={t.stderr} tone="warning" />}
            </>
          )}
        </div>
      )}
    </li>
  );
}

/** Full report of a run or a submission. */
export function RunReportView({ report, kind }: { report: JudgeReport; kind?: "run" | "submit" }) {
  const meta = runStatusMeta(report.status);
  const tests = report.tests ?? [];
  const total = report.total ?? tests.length;
  const passed = report.passed ?? tests.filter((t) => t.passed).length;
  const firstFailed = tests.findIndex((t) => !t.passed && !t.skipped);
  const hiddenCount = tests.filter((t) => t.hidden).length;
  const hiddenPassed = tests.filter((t) => t.hidden && t.passed).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div
          className={cn(
            "flex items-center gap-2 font-display text-lg font-semibold",
            meta.tone === "success" && "text-success",
            meta.tone === "destructive" && "text-destructive",
            meta.tone === "warning" && "text-warning",
          )}
        >
          {meta.tone === "success" ? <CheckCircle2 className="size-5" /> : meta.tone === "warning" ? <Timer className="size-5" /> : <AlertTriangle className="size-5" />}
          {meta.label}
        </div>
        {kind && <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{kind === "submit" ? "Отправка: все тесты" : "Запуск: открытые тесты"}</span>}
        <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          {typeof report.duration_ms === "number" && (
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" aria-hidden />
              {formatMs(report.duration_ms)}
            </span>
          )}
          {total > 0 && (
            <span className="font-medium tabular-nums text-foreground">
              {passed} / {total} тестов
            </span>
          )}
        </div>
      </div>

      {total > 0 && (
        <Progress
          value={(passed / total) * 100}
          aria-label={`Пройдено ${passed} из ${total}`}
          className="h-1.5"
          indicatorClassName={passed === total ? "bg-success" : "bg-destructive"}
        />
      )}

      {report.compile_output && <OutputBlock label="Вывод компилятора" text={report.compile_output} tone="destructive" />}
      {report.message && <OutputBlock label="Сообщение" text={report.message} tone={report.status === "timeout" ? "warning" : "destructive"} />}

      {tests.length > 0 && (
        <ul className="space-y-1.5">
          {tests.map((t, i) => (
            <TestRow key={`${t.index}-${i}`} t={t} defaultOpen={i === firstFailed} />
          ))}
        </ul>
      )}

      {hiddenCount > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <EyeOff className="size-3.5" aria-hidden />
          Скрытые тесты: {hiddenPassed} из {hiddenCount} пройдено. Их данные не показываются, чтобы решение было честным.
        </p>
      )}

      {report.stdout && <OutputBlock label="Вывод программы" text={report.stdout} />}
      {report.stderr && <OutputBlock label="Ошибки (stderr)" text={report.stderr} tone="warning" />}
    </div>
  );
}

/** Visible tests before anything was run. */
export function TestsPreview({ tests, hidden }: { tests: PublicTest[]; hidden: number }) {
  if (!tests.length && !hidden) {
    return <p className="text-sm text-muted-foreground">Нажмите «Запустить», чтобы проверить код.</p>;
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <FlaskConical className="size-4" aria-hidden />
        Открытых тестов: {tests.length}
        {hidden > 0 && <> · скрытых: {hidden} (проверяются при отправке)</>}
      </div>
      <ul className="space-y-2">
        {tests.map((t) => {
          const rows = describeTest(t);
          return (
            <li key={t.index} className="rounded-lg border bg-card/50 p-3">
              <div className="mb-2 text-sm font-medium">{t.name}</div>
              {rows.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {rows.map((r, i) => (
                    <OutputBlock key={i} label={r.label} text={r.value} />
                  ))}
                </div>
              ) : null}
              {t.checks && t.checks.length > 0 && (
                <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
                  {t.checks.map((c, i) => (
                    <li key={i} className="flex gap-2">
                      <span aria-hidden>•</span>
                      {c}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The bottom-right "Результат" panel body. */
export function ResultPanel({
  result,
  running,
  tests,
  hiddenTests,
  error,
}: {
  result: (JudgeReport & { kind?: "run" | "submit"; submission_id?: string }) | null;
  running: "run" | "submit" | null;
  tests: PublicTest[];
  hiddenTests: number;
  error: string | null;
}) {
  const reduce = useReducedMotion();
  return (
    <div className="relative" aria-live="polite" aria-busy={!!running}>
      <AnimatePresence mode="wait" initial={false}>
        {running ? (
          <motion.div
            key="running"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex items-center gap-3 py-6 text-sm text-muted-foreground"
          >
            <Loader2 className="size-5 animate-spin text-primary" />
            {running === "submit" ? "Проверяем на всех тестах, включая скрытые…" : "Запускаем открытые тесты…"}
          </motion.div>
        ) : error ? (
          <motion.div key="error" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <OutputBlock label="Не удалось выполнить код" text={error} tone="destructive" />
          </motion.div>
        ) : result ? (
          <motion.div key={result.submission_id ?? "result"} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <RunReportView report={result} kind={result.kind} />
          </motion.div>
        ) : (
          <motion.div key="preview" initial={false} animate={{ opacity: 1 }}>
            <TestsPreview tests={tests} hidden={hiddenTests} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
