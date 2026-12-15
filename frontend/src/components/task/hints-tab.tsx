"use client";

import { Bot, Lightbulb, Loader2, PenLine, TrendingDown } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import * as React from "react";
import { toast } from "sonner";

import { Markdown } from "@/components/blocks/markdown";
import { Button } from "@/components/ui/button";
import { ApiError, post } from "@/lib/api";
import type { AiStatus, HintResponse, TaskDetail } from "@/lib/practice-types";
import { HINT_PENALTY, MIN_REWARD_SHARE, errorText, estimateReward, isAiUnavailable } from "@/lib/practice/format";
import { cn } from "@/lib/utils";

const MAX_AI_HINTS = 3;

type Opened = Record<string, { before: number; after: number }>;

function HintCard({
  index,
  text,
  source,
  change,
}: {
  index: number;
  text: string;
  source: "author" | "ai";
  change?: { before: number; after: number };
}) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("rounded-xl border p-4", source === "ai" ? "border-primary/25 bg-primary/5" : "bg-card")}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-foreground">Подсказка {index}</span>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
            source === "ai" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
          )}
        >
          {source === "ai" ? <Bot className="size-3" aria-hidden /> : <PenLine className="size-3" aria-hidden />}
          {source === "ai" ? "ИИ-преподаватель" : "От автора"}
        </span>
        {change && change.after < change.before && (
          <span className="ml-auto inline-flex items-center gap-1 text-muted-foreground">
            <TrendingDown className="size-3 text-destructive" aria-hidden />
            Награда: {change.before} → {change.after} XP
          </span>
        )}
      </div>
      <Markdown className="text-sm">{text}</Markdown>
    </motion.li>
  );
}

export function HintsTab({
  task,
  code,
  language,
  aiStatus,
  onUpdate,
}: {
  task: TaskDetail;
  code: string;
  language: string;
  aiStatus: AiStatus | null;
  onUpdate: (fn: (t: TaskDetail) => TaskDetail) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<{ text: string; ai: boolean } | null>(null);
  const [exhaustedMsg, setExhaustedMsg] = React.useState<string | null>(null);
  const [opened, setOpened] = React.useState<Opened>({});

  const authoredLeft = Math.max(0, task.hints_total - task.hints.length);
  const aiLeft = Math.max(0, MAX_AI_HINTS - task.ai_hints.length);
  const nextIsAi = authoredLeft === 0;
  const aiOff = aiStatus !== null && !aiStatus.configured;
  const allGone = (nextIsAi && aiLeft === 0) || !!exhaustedMsg;
  const blockedByAi = nextIsAi && aiOff;
  const used = task.hints.length + task.ai_hints.length;
  const nextReward = task.solved || task.revealed ? task.reward : estimateReward(task.xp, used + 1);

  async function openNext() {
    setBusy(true);
    setError(null);
    const before = task.reward;
    try {
      const res = await post<HintResponse>(`/tasks/${encodeURIComponent(task.slug)}/hint`, { code, language });
      if (res.exhausted || !res.hint) {
        setExhaustedMsg(res.message ?? "Подсказки закончились.");
        onUpdate((t) => ({ ...t, reward: res.reward }));
        return;
      }
      const hint = res.hint;
      const key = res.source === "ai" ? `ai-${task.ai_hints.length}` : `a-${task.hints.length}`;
      setOpened((o) => ({ ...o, [key]: { before, after: res.reward } }));
      onUpdate((t) =>
        res.source === "ai" ? { ...t, ai_hints: [...t.ai_hints, hint], reward: res.reward } : { ...t, hints: [...t.hints, hint], reward: res.reward },
      );
      if (res.reward < before) toast(`Награда за задачу теперь ${res.reward} XP`, { description: `Было ${before} XP` });
    } catch (e) {
      const ai = nextIsAi && (isAiUnavailable(e) || (e instanceof ApiError && e.status === 429));
      setError({ text: ai && isAiUnavailable(e) ? `ИИ недоступен: ${errorText(e)}` : errorText(e), ai });
    } finally {
      setBusy(false);
    }
  }

  const items = [
    ...task.hints.map((h, i) => ({ text: h, source: "author" as const, key: `a-${i}` })),
    ...task.ai_hints.map((h, i) => ({ text: h, source: "ai" as const, key: `ai-${i}` })),
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-muted/30 p-4 text-sm">
        <div className="flex items-start gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-xp/15 text-highlight-foreground dark:text-xp">
            <Lightbulb className="size-4" />
          </div>
          <div className="space-y-1">
            <p className="font-medium">
              Текущая награда: <span className="tabular-nums">{task.reward}</span> из {task.xp} XP
            </p>
            <p className="text-muted-foreground">
              Сначала открываются подсказки автора ({task.hints.length} из {task.hints_total}), затем до {MAX_AI_HINTS} подсказок ИИ к вашему коду.
              Каждая подсказка снижает награду на {Math.round(HINT_PENALTY * 100)}% (но не ниже {Math.round(MIN_REWARD_SHARE * 100)}%).
              {task.solved && " Задача уже решена: подсказки больше не влияют на XP."}
            </p>
          </div>
        </div>
      </div>

      {items.length > 0 ? (
        <ol className="space-y-3">
          {items.map((it, i) => (
            <HintCard key={it.key} index={i + 1} text={it.text} source={it.source} change={opened[it.key]} />
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">Подсказок пока не открыто. Попробуйте сначала решить сами, а если застряли, откройте первую.</p>
      )}

      {error && (
        <div role="alert" className={cn("rounded-lg border px-3 py-2 text-sm", error.ai ? "border-warning/40 bg-warning/10" : "border-destructive/30 bg-destructive/10 text-destructive")}>
          {error.text}
        </div>
      )}

      {allGone ? (
        <p className="rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">
          {exhaustedMsg ?? "Подсказки закончились. Попробуйте разбор ошибки или объяснение темы во вкладке «ИИ-помощник»."}
        </p>
      ) : blockedByAi ? (
        <div className="rounded-lg border border-dashed px-3 py-3 text-sm">
          <p className="font-medium">{task.hints_total ? "Подсказки автора закончились" : "У этой задачи нет подсказок автора"}</p>
          <p className="mt-1 text-muted-foreground">
            Дальше подсказки даёт ИИ-преподаватель, но сейчас ИИ недоступен{aiStatus?.error ? `: ${aiStatus.error}` : "."}
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void openNext()} disabled={busy} variant={nextIsAi ? "secondary" : "default"}>
            {busy ? <Loader2 className="animate-spin" /> : nextIsAi ? <Bot /> : <Lightbulb />}
            {nextIsAi ? `Подсказка ИИ (${MAX_AI_HINTS - aiLeft + 1} из ${MAX_AI_HINTS})` : `Открыть подсказку ${task.hints.length + 1}`}
          </Button>
          {!task.solved && !task.revealed && nextReward < task.reward && (
            <span className="text-xs text-muted-foreground">Награда снизится примерно до {nextReward} XP</span>
          )}
        </div>
      )}
    </div>
  );
}
