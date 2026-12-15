import { CheckCircle2, Circle, CircleDashed, Lock, Sparkles, Zap } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { TaskStatus } from "@/lib/practice-types";
import { DIFFICULTY_TONE, difficultyLabel, languageLabel } from "@/lib/practice/format";
import { cn } from "@/lib/utils";

export function DifficultyBadge({ difficulty, className }: { difficulty: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
        DIFFICULTY_TONE[difficulty] ?? "bg-muted text-muted-foreground ring-border",
        className,
      )}
    >
      {difficultyLabel(difficulty)}
    </span>
  );
}

export function XpBadge({ xp, className, prefix = "" }: { xp: number; className?: string; prefix?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-xp/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-highlight-foreground ring-1 ring-inset ring-xp/30 dark:text-xp", className)}>
      <Zap className="size-3 fill-current" aria-hidden />
      {prefix}
      {xp} XP
    </span>
  );
}

export function LanguageBadge({ language, className }: { language: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-md border bg-muted/50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground", className)}>
      {languageLabel(language)}
    </span>
  );
}

const STATUS_META: Record<TaskStatus, { label: string }> = {
  solved: { label: "Решена" },
  attempted: { label: "Есть попытки" },
  new: { label: "Не начата" },
};

/** Solved / attempted / new icon with a tooltip. */
export function TaskStatusIcon({ status, locked, className }: { status: TaskStatus; locked?: boolean; className?: string }) {
  const label = locked ? "Откроется после предыдущего шага" : STATUS_META[status]?.label ?? status;
  const icon = locked ? (
    <Lock className="size-4 text-muted-foreground/70" />
  ) : status === "solved" ? (
    <CheckCircle2 className="size-4 text-success" />
  ) : status === "attempted" ? (
    <CircleDashed className="size-4 text-warning" />
  ) : (
    <Circle className="size-4 text-muted-foreground/50" />
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-grid place-items-center", className)} role="img" aria-label={label}>
          {icon}
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function InterviewBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-chart-4/12 px-2 py-0.5 text-[11px] font-medium text-chart-4 ring-1 ring-inset ring-chart-4/25", className)}>
      <Sparkles className="size-3" aria-hidden />
      Собеседование
    </span>
  );
}
