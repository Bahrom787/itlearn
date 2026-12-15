import type { LucideIcon } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/utils";

const TONES = {
  primary: "from-primary/15 to-primary/5 text-primary",
  amber: "from-highlight/30 to-highlight/10 text-highlight-foreground dark:text-highlight",
  success: "from-success/20 to-success/5 text-success",
  pink: "from-chart-4/20 to-chart-4/5 text-chart-4",
  teal: "from-chart-2/20 to-chart-2/5 text-chart-2",
  destructive: "from-destructive/20 to-destructive/5 text-destructive",
} as const;

export type StatTone = keyof typeof TONES;

/** Compact KPI tile. */
export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "primary",
  className,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: StatTone;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-4 rounded-2xl border bg-card p-5 shadow-sm", className)}>
      <div className={cn("grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br", TONES[tone])}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="mt-0.5 font-display text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
        {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
      </div>
    </div>
  );
}
