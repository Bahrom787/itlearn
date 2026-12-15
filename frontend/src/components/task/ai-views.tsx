import { AlertCircle, ArrowRight, BookOpen, CheckCircle2, Gauge, Info, Lightbulb, ListChecks, TriangleAlert } from "lucide-react";

import { Markdown } from "@/components/blocks/markdown";
import type { CodeReview, ErrorAnalysis } from "@/lib/practice-types";
import { cn } from "@/lib/utils";

function Section({ icon: Icon, title, children }: { icon: typeof Info; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-primary" aria-hidden />
        {title}
      </h4>
      {children}
    </section>
  );
}

export function AnalysisView({ data }: { data: ErrorAnalysis }) {
  return (
    <div className="space-y-5">
      {data.summary && <Markdown className="text-sm">{data.summary}</Markdown>}
      {data.mistakes.length > 0 && (
        <Section icon={AlertCircle} title="Что не так">
          <ol className="space-y-2.5">
            {data.mistakes.map((m, i) => (
              <li key={i} className="rounded-xl border bg-card p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{m.title || `Ошибка ${i + 1}`}</span>
                  {m.line !== null && <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">строка {m.line}</span>}
                </div>
                {m.explanation && <Markdown className="mt-1.5 text-sm text-foreground/90">{m.explanation}</Markdown>}
                {m.how_to_fix && (
                  <div className="mt-2 rounded-lg bg-primary/5 px-3 py-2 text-sm">
                    <span className="font-medium text-primary">Как исправить: </span>
                    <Markdown className="inline text-sm [&>p]:inline">{m.how_to_fix}</Markdown>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </Section>
      )}
      {data.concept && (
        <Section icon={BookOpen} title="Что повторить">
          <Markdown className="text-sm">{data.concept}</Markdown>
        </Section>
      )}
      {data.next_step && (
        <Section icon={ArrowRight} title="Следующий шаг">
          <Markdown className="text-sm">{data.next_step}</Markdown>
        </Section>
      )}
      {data.encouragement && <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">{data.encouragement}</p>}
    </div>
  );
}

const SEVERITY = {
  error: { label: "Ошибка", icon: AlertCircle, cls: "text-destructive bg-destructive/10" },
  warning: { label: "Предупреждение", icon: TriangleAlert, cls: "text-warning bg-warning/15" },
  info: { label: "Совет", icon: Info, cls: "text-primary bg-primary/10" },
} as const;

const CATEGORY: Record<string, string> = {
  readability: "читаемость",
  naming: "имена",
  structure: "структура",
  performance: "производительность",
  correctness: "корректность",
  style: "стиль",
};

const METRIC_LABELS: [keyof NonNullable<CodeReview["metrics"]>, string][] = [
  ["code_lines", "Строк кода"],
  ["complexity", "Цикломатическая сложность"],
  ["max_nesting", "Макс. вложенность"],
  ["longest_function", "Самая длинная функция"],
];

function ScoreRing({ score }: { score: number }) {
  const pct = Math.max(0, Math.min(10, score)) / 10;
  const r = 26;
  const c = 2 * Math.PI * r;
  const tone = score >= 8 ? "text-success" : score >= 5 ? "text-warning" : "text-destructive";
  return (
    <div className="relative grid size-16 shrink-0 place-items-center" role="img" aria-label={`Оценка ${score} из 10`}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
        <circle cx="32" cy="32" r={r} className="fill-none stroke-muted" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} className={cn("fill-none stroke-current transition-all", tone)} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
      </svg>
      <span className="font-display text-xl font-semibold tabular-nums">{score}</span>
    </div>
  );
}

export function ReviewView({ data }: { data: CodeReview }) {
  const m = data.metrics ?? {};
  const metricItems = METRIC_LABELS.filter(([k]) => typeof m[k] === "number");
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4">
        <ScoreRing score={data.score} />
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Оценка кода</div>
          {data.summary && <Markdown className="mt-1 text-sm">{data.summary}</Markdown>}
        </div>
      </div>

      {data.strengths.length > 0 && (
        <Section icon={CheckCircle2} title="Что хорошо">
          <ul className="space-y-1 text-sm">
            {data.strengths.map((s, i) => (
              <li key={i} className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {data.issues.length > 0 && (
        <Section icon={ListChecks} title="Замечания">
          <ul className="space-y-2">
            {data.issues.map((it, i) => {
              const sev = SEVERITY[it.severity] ?? SEVERITY.info;
              return (
                <li key={i} className="rounded-xl border bg-card p-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium", sev.cls)}>
                      <sev.icon className="size-3" aria-hidden />
                      {sev.label}
                    </span>
                    <span className="text-muted-foreground">{CATEGORY[it.category] ?? it.category}</span>
                    {it.line !== null && <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">строка {it.line}</span>}
                  </div>
                  {it.message && <Markdown className="mt-1.5 text-sm">{it.message}</Markdown>}
                  {it.suggestion && (
                    <div className="mt-1.5 flex gap-2 text-sm text-muted-foreground">
                      <Lightbulb className="mt-0.5 size-4 shrink-0 text-xp" aria-hidden />
                      <Markdown className="text-sm">{it.suggestion}</Markdown>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {(data.complexity.time || data.complexity.space) && (
        <Section icon={Gauge} title="Сложность">
          <div className="flex flex-wrap gap-2 text-sm">
            {data.complexity.time && (
              <span className="rounded-lg border bg-card px-2.5 py-1">
                Время: <code className="font-mono">{data.complexity.time}</code>
              </span>
            )}
            {data.complexity.space && (
              <span className="rounded-lg border bg-card px-2.5 py-1">
                Память: <code className="font-mono">{data.complexity.space}</code>
              </span>
            )}
          </div>
          {data.complexity.comment && <p className="text-sm text-muted-foreground">{data.complexity.comment}</p>}
        </Section>
      )}

      {(metricItems.length > 0 || (data.notes && data.notes.length > 0)) && (
        <Section icon={Info} title="Метрики">
          {metricItems.length > 0 && (
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {metricItems.map(([k, label]) => (
                <div key={k} className="rounded-lg border bg-card px-3 py-2">
                  <dt className="text-[11px] text-muted-foreground">{label}</dt>
                  <dd className="font-display text-lg font-semibold tabular-nums">{String(m[k])}</dd>
                </div>
              ))}
            </dl>
          )}
          {data.notes && data.notes.length > 0 && (
            <ul className="space-y-1 text-sm text-muted-foreground">
              {data.notes.map((n, i) => (
                <li key={i} className="flex gap-2">
                  <span aria-hidden>•</span>
                  {n}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {data.next_steps.length > 0 && (
        <Section icon={ArrowRight} title="Что сделать дальше">
          <ul className="space-y-1 text-sm">
            {data.next_steps.map((s, i) => (
              <li key={i} className="flex gap-2">
                <ArrowRight className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
