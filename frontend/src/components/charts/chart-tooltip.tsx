"use client";

import * as React from "react";

type Item = { name?: React.ReactNode; value?: unknown; color?: string; dataKey?: unknown; payload?: unknown };

/**
 * Card-styled tooltip for recharts. Use as `<Tooltip content={<ChartTooltip />} />`;
 * recharts injects active/payload/label.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
}: {
  active?: boolean;
  payload?: ReadonlyArray<Item>;
  label?: React.ReactNode;
  labelFormatter?: (label: React.ReactNode) => React.ReactNode;
  valueFormatter?: (value: unknown, name: React.ReactNode) => React.ReactNode;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-36 rounded-xl border bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-lg">
      {label != null && label !== "" && <div className="mb-1.5 font-medium">{labelFormatter ? labelFormatter(label) : label}</div>}
      <div className="space-y-1">
        {payload
          .filter((p) => p.value != null)
          .map((p, i) => (
            <div key={i} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="size-2.5 rounded-[3px]" style={{ background: p.color }} />
                {p.name}
              </span>
              <span className="font-semibold tabular-nums">{valueFormatter ? valueFormatter(p.value, p.name ?? "") : String(p.value)}</span>
            </div>
          ))}
      </div>
    </div>
  );
}

export const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 } as const;
export const GRID_STROKE = "var(--border)";

export function shortDate(value: React.ReactNode): string {
  if (typeof value !== "string") return String(value ?? "");
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}
