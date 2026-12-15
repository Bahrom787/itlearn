"use client";

import "@xyflow/react/dist/style.css";

import { Background, Controls, Handle, type Edge, type Node, type NodeProps, Position, ReactFlow } from "@xyflow/react";
import { CheckCircle2, Lock } from "lucide-react";
import Link from "next/link";
import { useTheme } from "next-themes";
import * as React from "react";

import { CourseIcon } from "@/components/blocks/course-icon";
import type { PathGraph, PathNode } from "@/lib/core-types";
import { COURSE_STATUS, courseIconKey } from "@/lib/core/labels";
import { cn } from "@/lib/utils";

const NODE_W = 248;
const NODE_H = 112;
const GAP_X = 96;
const GAP_Y = 72;

type CourseNodeData = { course: PathNode } & Record<string, unknown>;
type CourseFlowNode = Node<CourseNodeData, "course">;

const STATUS_RING: Record<PathNode["status"], string> = {
  completed: "border-success/60 shadow-success/15",
  in_progress: "border-primary shadow-primary/25 ring-2 ring-primary/25",
  available: "border-border",
  locked: "border-dashed border-border opacity-70",
};

const HANDLE = "!size-1.5 !min-h-0 !min-w-0 !border-0 !bg-transparent";

function CourseNode({ data }: NodeProps<CourseFlowNode>) {
  const c = data.course;
  const st = COURSE_STATUS[c.status];
  return (
    <>
      <Handle id="tl" type="target" position={Position.Left} className={HANDLE} isConnectable={false} />
      <Handle id="tr" type="target" position={Position.Right} className={HANDLE} isConnectable={false} />
      <Handle id="tt" type="target" position={Position.Top} className={HANDLE} isConnectable={false} />
      <Link
        href={`/courses/${c.slug}`}
        className={cn(
          "flex flex-col gap-2 rounded-2xl border-2 bg-card p-3.5 text-left text-card-foreground shadow-lg transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          STATUS_RING[c.status],
        )}
        style={{ width: NODE_W, height: NODE_H, background: `linear-gradient(150deg, color-mix(in oklch, ${c.color} 16%, var(--card)), var(--card) 70%)` }}
        aria-label={`${c.step}. ${c.title}: ${st.label}, ${c.percent}%`}
      >
        <div className="flex items-center gap-2.5">
          <CourseIcon icon={courseIconKey(c)} color={c.color} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Шаг {c.step}</div>
            <div className="truncate text-sm font-semibold leading-tight">{c.title}</div>
          </div>
          {c.status === "completed" && <CheckCircle2 className="size-5 shrink-0 text-success" />}
          {c.status === "locked" && <Lock className="size-4 shrink-0 text-muted-foreground" />}
        </div>
        <div className="mt-auto">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>{st.label}</span>
            <span className="tabular-nums">
              {c.completed}/{c.lessons} · {c.percent}%
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full" style={{ width: `${c.percent}%`, background: c.status === "completed" ? "var(--success)" : c.color }} />
          </div>
        </div>
      </Link>
      <Handle id="sr" type="source" position={Position.Right} className={HANDLE} isConnectable={false} />
      <Handle id="sl" type="source" position={Position.Left} className={HANDLE} isConnectable={false} />
      <Handle id="sb" type="source" position={Position.Bottom} className={HANDLE} isConnectable={false} />
    </>
  );
}

const nodeTypes = { course: CourseNode };

/** Depth of each course = longest chain of prerequisites before it. */
function depths(path: PathGraph): Record<string, number> {
  const d: Record<string, number> = {};
  const incoming: Record<string, string[]> = {};
  for (const e of path.edges) (incoming[e.to] ??= []).push(e.from);
  const visit = (slug: string, seen: Set<string>): number => {
    if (d[slug] !== undefined) return d[slug];
    if (seen.has(slug)) return 0;
    seen.add(slug);
    const pre = incoming[slug] ?? [];
    const v = pre.length ? Math.max(...pre.map((p) => visit(p, seen) + 1)) : 0;
    d[slug] = v;
    return v;
  };
  for (const n of path.nodes) visit(n.slug, new Set());
  return d;
}

/** Snake layout: layers flow left→right, wrapping into rows so long paths stay readable. */
export function layoutPath(path: PathGraph, perRow: number): { nodes: CourseFlowNode[]; edges: Edge[] } {
  const depth = depths(path);
  const layers: PathNode[][] = [];
  for (const n of path.nodes) (layers[depth[n.slug] ?? 0] ??= []).push(n);
  const rowHeights: number[] = [];
  layers.forEach((layer, i) => {
    const row = Math.floor(i / perRow);
    rowHeights[row] = Math.max(rowHeights[row] ?? 0, (layer?.length ?? 1) * (NODE_H + 24) - 24);
  });
  const rowTop = rowHeights.map((_, r) => rowHeights.slice(0, r).reduce((a, h) => a + h + GAP_Y, 0));
  const pos: Record<string, { row: number; col: number }> = {};
  const nodes: CourseFlowNode[] = [];
  layers.forEach((layer, i) => {
    if (!layer) return;
    const row = Math.floor(i / perRow);
    const inRow = i % perRow;
    const col = row % 2 === 0 ? inRow : perRow - 1 - inRow;
    const height = layer.length * (NODE_H + 24) - 24;
    layer.forEach((n, j) => {
      pos[n.slug] = { row, col };
      nodes.push({
        id: n.slug,
        type: "course",
        position: { x: col * (NODE_W + GAP_X), y: rowTop[row] + (rowHeights[row] - height) / 2 + j * (NODE_H + 24) },
        data: { course: n },
        draggable: false,
        selectable: false,
      });
    });
  });
  const status = Object.fromEntries(path.nodes.map((n) => [n.slug, n.status]));
  const edges: Edge[] = path.edges
    .filter((e) => pos[e.from] && pos[e.to])
    .map((e) => {
      const a = pos[e.from];
      const b = pos[e.to];
      const handles = a.row !== b.row ? ["sb", "tt"] : b.col >= a.col ? ["sr", "tl"] : ["sl", "tr"];
      const done = status[e.from] === "completed";
      const active = status[e.to] === "in_progress" || (done && status[e.to] === "available");
      return {
        id: `${e.from}->${e.to}`,
        source: e.from,
        target: e.to,
        sourceHandle: handles[0],
        targetHandle: handles[1],
        type: "smoothstep",
        animated: active,
        style: {
          stroke: done ? "var(--success)" : active ? "var(--primary)" : "var(--muted-foreground)",
          strokeWidth: 2,
          strokeDasharray: e.soft && !done ? "6 6" : undefined,
          opacity: done || active ? 1 : 0.55,
        },
      };
    });
  return { nodes, edges };
}

/** Interactive graph of a learning path: nodes are courses, edges are prerequisites. */
export function PathFlow({ path, height = 520 }: { path: PathGraph; height?: number }) {
  const { resolvedTheme } = useTheme();
  const ref = React.useRef<HTMLDivElement>(null);
  const [perRow, setPerRow] = React.useState(3);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      setPerRow(w < 640 ? 1 : w < 980 ? 2 : 3);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { nodes, edges } = React.useMemo(() => layoutPath(path, perRow), [path, perRow]);

  return (
    <div ref={ref} style={{ height }} className="w-full overflow-hidden rounded-xl border bg-muted/20">
      <ReactFlow
        key={`${path.slug}-${perRow}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        colorMode={resolvedTheme === "dark" ? "dark" : "light"}
        fitView
        fitViewOptions={{ padding: 0.15, maxZoom: 1.1 }}
        minZoom={0.3}
        maxZoom={1.6}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnScroll={false}
        preventScrolling={false}
        panOnScroll={false}
        proOptions={{ hideAttribution: false }}
        style={{ background: "transparent" }}
      >
        <Background gap={24} size={1.2} color="var(--border)" />
        <Controls showInteractive={false} position="bottom-right" />
      </ReactFlow>
    </div>
  );
}
