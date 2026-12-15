"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { AXIS_TICK, ChartTooltip, GRID_STROKE, shortDate } from "@/components/charts/chart-tooltip";
import type { ActivityDay } from "@/lib/types";

/** Daily XP as a soft area chart with an optional dashed daily-goal line. */
export function XPChart({ data, height = 220 }: { data: ActivityDay[]; height?: number }) {
  return (
    <div style={{ height }} className="w-full" role="img" aria-label="График XP по дням">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="xpFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.45} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 6" vertical={false} />
          <XAxis dataKey="day" tickFormatter={shortDate} tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} />
          <Tooltip content={<ChartTooltip labelFormatter={shortDate} valueFormatter={(v) => `${String(v)} XP`} />} cursor={{ stroke: "var(--border)" }} />
          <Area type="monotone" dataKey="xp" name="Опыт" stroke="var(--chart-1)" strokeWidth={2.5} fill="url(#xpFill)" animationDuration={900} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
