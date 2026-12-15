"use client";

import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";

import { ChartTooltip } from "@/components/charts/chart-tooltip";
import type { MasteryItem } from "@/lib/core-types";
import { DIRECTION_LABELS } from "@/lib/core/labels";

/** Skill estimate per direction (0..100) as a radar. */
export function MasteryRadar({ data, height = 280 }: { data: MasteryItem[]; height?: number }) {
  const rows = data.map((m) => ({ ...m, label: DIRECTION_LABELS[m.topic] ?? m.topic }));
  return (
    <div style={{ height }} className="w-full" role="img" aria-label="Освоение направлений">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={rows} outerRadius="72%">
          <PolarGrid stroke="var(--border)" />
          <PolarAngleAxis dataKey="label" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Tooltip content={<ChartTooltip valueFormatter={(v) => `${String(v)}%`} />} />
          <Radar name="Освоение" dataKey="score" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.3} strokeWidth={2} animationDuration={900} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Same data as horizontal bars: better on narrow screens and for all-zero data. */
export function MasteryBars({ data }: { data: MasteryItem[] }) {
  return (
    <ul className="space-y-2.5">
      {data.map((m) => (
        <li key={m.topic} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3 text-sm">
          <span className="truncate text-muted-foreground">{DIRECTION_LABELS[m.topic] ?? m.topic}</span>
          <span className="h-2 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-gradient-to-r from-chart-2 to-chart-1 transition-[width] duration-700" style={{ width: `${m.score}%` }} />
          </span>
          <span className="text-right font-medium tabular-nums">{m.score}%</span>
        </li>
      ))}
    </ul>
  );
}
