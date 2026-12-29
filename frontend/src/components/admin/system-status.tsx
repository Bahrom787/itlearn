"use client";

import { Bot, CheckCircle2, Cpu, TriangleAlert, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { SystemStatus } from "@/lib/admin-types";

function show(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "да" : "нет";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

const KNOWN = new Set(["ok", "mode", "warning", "error", "limits"]);
const LABELS: Record<string, string> = {
  docker: "Docker",
  version: "Версия",
  python: "Python",
  node: "Node.js",
  image: "Образ",
  memory_mb: "Память, МБ",
  cpus: "CPU",
  timeout_s: "Тайм-аут, с",
  pids: "Процессов",
  network: "Сеть",
};

function KV({ k, v }: { k: string; v: unknown }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <span className="text-muted-foreground">{LABELS[k] ?? k}</span>
      <span className="truncate text-right font-mono text-xs">{show(v)}</span>
    </div>
  );
}

/** Sandbox health and AI configuration, as GET /admin/system returns them. */
export function SystemStatusPanel({ system }: { system: SystemStatus }) {
  const sb = system.sandbox;
  const extra = Object.entries(sb).filter(([k]) => !KNOWN.has(k));
  const limits = sb.limits && typeof sb.limits === "object" ? Object.entries(sb.limits) : [];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-xl border bg-background/40 p-4">
        <div className="mb-2 flex items-center gap-2">
          <Cpu className="size-4 text-muted-foreground" />
          <span className="font-medium">Песочница</span>
          {sb.ok ? (
            <Badge variant="success" className="ml-auto gap-1">
              <CheckCircle2 className="size-3" />
              работает
            </Badge>
          ) : (
            <Badge variant="destructive" className="ml-auto gap-1">
              <XCircle className="size-3" />
              недоступна
            </Badge>
          )}
        </div>
        <KV k="Режим" v={sb.mode === "local" ? "local (без Docker)" : sb.mode} />
        {extra.map(([k, v]) => (
          <KV key={k} k={k} v={v} />
        ))}
        {limits.length > 0 && (
          <div className="mt-2 border-t pt-2">
            <div className="mb-1 text-xs font-medium text-muted-foreground">Лимиты</div>
            {limits.map(([k, v]) => (
              <KV key={k} k={k} v={v} />
            ))}
          </div>
        )}
        {sb.warning && (
          <p className="mt-2 flex gap-1.5 text-xs text-highlight-foreground dark:text-warning">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            {sb.warning}
          </p>
        )}
        {sb.error && (
          <p className="mt-2 flex gap-1.5 text-xs text-destructive">
            <XCircle className="mt-0.5 size-3.5 shrink-0" />
            {sb.error}
          </p>
        )}
      </div>
      <div className="rounded-xl border bg-background/40 p-4">
        <div className="mb-2 flex items-center gap-2">
          <Bot className="size-4 text-muted-foreground" />
          <span className="font-medium">ИИ-преподаватель</span>
          {system.ai.configured ? (
            <Badge variant="success" className="ml-auto gap-1">
              <CheckCircle2 className="size-3" />
              настроен
            </Badge>
          ) : (
            <Badge variant="warning" className="ml-auto gap-1">
              <TriangleAlert className="size-3" />
              не настроен
            </Badge>
          )}
        </div>
        <KV k="Модель" v={system.ai.model} />
        <KV k="Провайдер" v={`${system.ai.provider ?? "OpenRouter"}, ${system.ai.local ? "без интернета" : "в интернете"}`} />
        {system.ai.error && <p className="mt-2 text-xs text-muted-foreground">{system.ai.error}</p>}
      </div>
    </div>
  );
}
