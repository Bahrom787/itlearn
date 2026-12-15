"use client";

import { ArrowDown, ArrowUp, CircleCheck, ListChecks, Plus, Trash2, X } from "lucide-react";

import { EmptyState } from "@/components/blocks/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { QuizQuestion } from "@/lib/admin-types";
import { cn } from "@/lib/utils";

import { Field, moveItem } from "./shared";

export function emptyQuestion(): QuizQuestion {
  return { question: "", options: ["", ""], answer: 0, explanation: "" };
}

/** Mirrors content_schema.QuizQuestion: question ≥3 chars, 2–6 options, answer index in range. */
export function validateQuiz(quiz: QuizQuestion[]): Record<number, string> {
  const out: Record<number, string> = {};
  quiz.forEach((q, i) => {
    if (q.question.trim().length < 3) out[i] = "Вопрос — от 3 символов";
    else if (q.options.length < 2 || q.options.length > 6) out[i] = "От 2 до 6 вариантов ответа";
    else if (q.options.some((o) => !o.trim())) out[i] = "Заполните все варианты или удалите пустые";
    else if (q.answer < 0 || q.answer >= q.options.length) out[i] = "Отметьте правильный вариант";
  });
  return out;
}

function QuestionCard({
  q,
  index,
  total,
  error,
  onChange,
  onMove,
  onRemove,
}: {
  q: QuizQuestion;
  index: number;
  total: number;
  error?: string;
  onChange: (q: QuizQuestion) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  const removeOption = (j: number) =>
    onChange({ ...q, options: q.options.filter((_, k) => k !== j), answer: q.answer === j ? 0 : q.answer > j ? q.answer - 1 : q.answer });
  return (
    <div className={cn("space-y-3 rounded-2xl border bg-card p-4", error && "border-destructive/60")}>
      <div className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">{index + 1}</span>
        <span className="text-sm font-medium">Вопрос {index + 1}</span>
        <div className="ml-auto flex gap-0.5">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Выше" disabled={index === 0} onClick={() => onMove(index - 1)}>
            <ArrowUp />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Ниже" disabled={index === total - 1} onClick={() => onMove(index + 1)}>
            <ArrowDown />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Удалить вопрос" onClick={onRemove}>
            <Trash2 />
          </Button>
        </div>
      </div>
      <Input value={q.question} onChange={(e) => onChange({ ...q, question: e.target.value })} placeholder="Что выведет print(type(3.0))?" />
      <div className="space-y-1.5">
        <div className="text-xs text-muted-foreground">Варианты ответа — отметьте правильный</div>
        {q.options.map((opt, j) => {
          const correct = q.answer === j;
          return (
            <div key={j} className="flex items-center gap-2">
              <button
                type="button"
                aria-label={correct ? "Правильный ответ" : "Сделать правильным"}
                aria-pressed={correct}
                onClick={() => onChange({ ...q, answer: j })}
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg border transition-colors",
                  correct ? "border-success/50 bg-success/15 text-success" : "text-muted-foreground hover:border-success/40 hover:text-success",
                )}
              >
                <CircleCheck className="size-4" />
              </button>
              <Input
                value={opt}
                className={cn(correct && "border-success/50")}
                placeholder={`Вариант ${j + 1}`}
                onChange={(e) => onChange({ ...q, options: q.options.map((o, k) => (k === j ? e.target.value : o)) })}
              />
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Удалить вариант" disabled={q.options.length <= 2} onClick={() => removeOption(j)}>
                <X />
              </Button>
            </div>
          );
        })}
        <Button type="button" variant="ghost" size="sm" disabled={q.options.length >= 6} onClick={() => onChange({ ...q, options: [...q.options, ""] })}>
          <Plus />
          Вариант
        </Button>
      </div>
      <Field label="Пояснение — показывается после ответа">
        <Textarea value={q.explanation} onChange={(e) => onChange({ ...q, explanation: e.target.value })} className="min-h-16" placeholder="3.0 — число с плавающей точкой, поэтому float." />
      </Field>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function QuizBuilder({ value, onChange, errors }: { value: QuizQuestion[]; onChange: (v: QuizQuestion[]) => void; errors?: Record<number, string> }) {
  if (!value.length) {
    return (
      <EmptyState
        icon={ListChecks}
        title="В уроке нет квиза"
        description="Квиз необязателен. 2–4 вопроса после теории помогают закрепить материал."
        action={
          <Button type="button" onClick={() => onChange([emptyQuestion()])}>
            <Plus />
            Добавить вопрос
          </Button>
        }
      />
    );
  }
  return (
    <div className="space-y-3">
      {value.map((q, i) => (
        <QuestionCard
          key={i}
          q={q}
          index={i}
          total={value.length}
          error={errors?.[i]}
          onChange={(nq) => onChange(value.map((x, j) => (j === i ? nq : x)))}
          onMove={(to) => onChange(moveItem(value, i, to))}
          onRemove={() => onChange(value.filter((_, j) => j !== i))}
        />
      ))}
      <Button type="button" variant="outline" onClick={() => onChange([...value, emptyQuestion()])}>
        <Plus />
        Добавить вопрос
      </Button>
    </div>
  );
}
