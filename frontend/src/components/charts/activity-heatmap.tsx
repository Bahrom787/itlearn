"use client";

import type { ActivityDay } from "@/lib/types";
import { cn } from "@/lib/utils";

import { shortDate } from "./chart-tooltip";

const LEVELS = ["bg-muted", "bg-primary/25", "bg-primary/45", "bg-primary/70", "bg-primary"];

function level(xp: number, max: number) {
  if (xp <= 0 || max <= 0) return 0;
  return Math.min(4, Math.ceil((xp / max) * 4));
}

/** GitHub-style grid of daily XP, oldest first, one column per week. */
export function ActivityHeatmap({ activity }: { activity: ActivityDay[] }) {
  const max = Math.max(0, ...activity.map((a) => a.xp));
  const first = activity[0] ? (new Date(activity[0].day).getDay() + 6) % 7 : 0;
  const cells: (ActivityDay | null)[] = [...Array(first).fill(null), ...activity];
  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
          {cells.map((a, i) =>
            a ? (
              <div
                key={a.day}
                title={`${shortDate(a.day)}: ${a.xp} XP`}
                aria-label={`${shortDate(a.day)}: ${a.xp} XP`}
                className={cn("size-3 rounded-[3px] ring-1 ring-inset ring-foreground/5 transition-transform hover:scale-125", LEVELS[level(a.xp, max)])}
              />
            ) : (
              <div key={`pad-${i}`} className="size-3" />
            ),
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
        Меньше
        {LEVELS.map((c) => (
          <span key={c} className={cn("size-3 rounded-[3px]", c)} />
        ))}
        Больше
      </div>
    </div>
  );
}
