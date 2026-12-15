"use client";

import { Bold, Code, Columns2, Eye, Heading2, List, PenLine, Table2 } from "lucide-react";
import * as React from "react";

import { Markdown } from "@/components/blocks/markdown";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type View = "split" | "edit" | "preview";

/** Markdown source on the left, live preview on the right (switchable on narrow screens). */
export function MarkdownEditor({
  value,
  onChange,
  placeholder,
  codeLanguage = "python",
  minHeight = 420,
  invalid,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** Language of the code block inserted by the toolbar. */
  codeLanguage?: string;
  minHeight?: number;
  invalid?: boolean;
  id?: string;
}) {
  const [view, setView] = React.useState<View>("split");
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const deferred = React.useDeferredValue(value);
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;

  function insert(before: string, after = "", fallback = "") {
    const el = ref.current;
    if (!el) return onChange(value + before + fallback + after);
    const { selectionStart: s, selectionEnd: e } = el;
    const selected = value.slice(s, e) || fallback;
    const next = value.slice(0, s) + before + selected + after + value.slice(e);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + selected.length);
    });
  }

  const tools = [
    { icon: Heading2, label: "Заголовок", before: "\n## ", after: "\n", fallback: "Заголовок" },
    { icon: Bold, label: "Жирный", before: "**", after: "**", fallback: "текст" },
    { icon: List, label: "Список", before: "\n- ", after: "\n", fallback: "пункт" },
    { icon: Code, label: "Блок кода", before: `\n\`\`\`${codeLanguage}\n`, after: "\n```\n", fallback: "# код" },
    { icon: Table2, label: "Таблица", before: "\n| Столбец | Описание |\n| --- | --- |\n| ", after: " | ... |\n", fallback: "значение" },
  ];

  return (
    <div className={cn("overflow-hidden rounded-xl border bg-card", invalid && "border-destructive")}>
      <div className="flex flex-wrap items-center gap-1 border-b bg-muted/40 px-2 py-1.5">
        {tools.map((t) => (
          <Tooltip key={t.label}>
            <TooltipTrigger asChild>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={t.label} onClick={() => insert(t.before, t.after, t.fallback)} disabled={view === "preview"}>
                <t.icon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t.label}</TooltipContent>
          </Tooltip>
        ))}
        <span className="ml-2 text-xs tabular-nums text-muted-foreground">
          {words} сл. · ~{Math.max(1, Math.round(words / 150))} мин чтения
        </span>
        <div className="ml-auto flex items-center rounded-lg border bg-card p-0.5">
          {(
            [
              ["edit", PenLine, "Редактор"],
              ["split", Columns2, "Рядом"],
              ["preview", Eye, "Просмотр"],
            ] as const
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors",
                view === v && "bg-accent text-accent-foreground",
                v === "split" && "hidden md:flex",
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className={cn("grid", view === "split" && "md:grid-cols-2")} style={{ minHeight }}>
        <textarea
          id={id}
          ref={ref}
          value={value}
          placeholder={placeholder}
          spellCheck
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Tab" && !e.shiftKey) {
              e.preventDefault();
              insert("  ");
            }
          }}
          className={cn(
            "w-full resize-y bg-code-bg p-4 font-mono text-[13px] leading-relaxed outline-none placeholder:text-muted-foreground",
            view === "preview" && "hidden",
            view === "split" && "md:border-r",
          )}
          style={{ minHeight }}
        />
        <div className={cn("min-w-0 overflow-auto p-5", view === "edit" && "hidden", view === "split" && "hidden md:block")} style={{ maxHeight: Math.max(minHeight, 720) }}>
          {deferred.trim() ? <Markdown>{deferred}</Markdown> : <p className="text-sm text-muted-foreground">Предпросмотр появится здесь</p>}
        </div>
      </div>
    </div>
  );
}
