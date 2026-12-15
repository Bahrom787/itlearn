"use client";

import { Bot, CheckCircle2, Loader2, Play, XCircle, Zap } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import * as React from "react";

import { cn } from "@/lib/utils";

const DRAFT = `def average(nums):
    total = 0
    for n in nums:
        total += n
    return total / len(nums)`;

const FIX = `    if not nums:
        return 0
`;
/** Where the fix is typed in: right after the first line. */
const FIX_AT = DRAFT.indexOf("\n") + 1;

const TESTS = ["average([2, 4, 6]) == 4", "average([7]) == 7", "average([]) == 0"];

type Phase = "typing" | "running" | "failed" | "hint" | "fixing" | "rerun" | "passed";
type State = { phase: Phase; n: number };

const KEYWORDS = new Set(["def", "for", "in", "return", "if", "not"]);

/** Tiny Python highlighter for the mock editor: [text, className] tokens. */
function tokenize(line: string): [string, string][] {
  const parts = line.split(/(\s+|[()[\]:,+=/]|\b\d+\b)/).filter(Boolean);
  const out: [string, string][] = [];
  let afterDef = false;
  for (const p of parts) {
    let cls = "";
    if (KEYWORDS.has(p)) cls = "text-[oklch(0.72_0.17_330)]";
    else if (/^\d+$/.test(p)) cls = "text-[oklch(0.8_0.14_70)]";
    else if ((afterDef && /^\w+$/.test(p)) || p === "len") cls = "text-[oklch(0.78_0.13_200)]";
    else if (/^[()[\]:,+=/]$/.test(p)) cls = "text-white/50";
    if (p === "def") afterDef = true;
    else if (/^\w+$/.test(p)) afterDef = false;
    out.push([p, cls]);
  }
  return out;
}

function Highlight({ line }: { line: string }) {
  return (
    <>
      {tokenize(line).map(([text, cls], i) => (
        <span key={i} className={cls}>
          {text}
        </span>
      ))}
    </>
  );
}

function codeFor(s: State): string {
  if (s.phase === "typing") return DRAFT.slice(0, s.n);
  if (s.phase === "fixing") return DRAFT.slice(0, FIX_AT) + FIX.slice(0, s.n) + DRAFT.slice(FIX_AT);
  if (s.phase === "rerun" || s.phase === "passed") return DRAFT.slice(0, FIX_AT) + FIX + DRAFT.slice(FIX_AT);
  return DRAFT;
}

function next(s: State): [State, number] {
  switch (s.phase) {
    case "typing":
      return s.n < DRAFT.length ? [{ phase: "typing", n: s.n + 1 }, DRAFT[s.n] === "\n" ? 120 : 32] : [{ phase: "running", n: 0 }, 500];
    case "running":
      return [{ phase: "failed", n: 0 }, 900];
    case "failed":
      return [{ phase: "hint", n: 0 }, 700];
    case "hint":
      return [{ phase: "fixing", n: 0 }, 2600];
    case "fixing":
      return s.n < FIX.length ? [{ phase: "fixing", n: s.n + 1 }, 45] : [{ phase: "rerun", n: 0 }, 400];
    case "rerun":
      return [{ phase: "passed", n: 0 }, 900];
    case "passed":
      return [{ phase: "typing", n: 0 }, 3800];
  }
}

/** Animated editor mock for the landing hero: write code → tests fail → AI hint → fix → pass. */
export function HeroEditor({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const [state, setState] = React.useState<State>({ phase: "typing", n: 0 });
  const s: State = reduce ? { phase: "passed", n: 0 } : state;

  React.useEffect(() => {
    if (reduce) return;
    const [to, delay] = next(state);
    const t = window.setTimeout(() => setState(to), delay);
    return () => window.clearTimeout(t);
  }, [state, reduce]);

  const code = codeFor(s);
  const lines = code.split("\n");
  const running = s.phase === "running" || s.phase === "rerun";
  const showTests = s.phase !== "typing" && !running;
  const passed = s.phase === "passed";
  const showHint = s.phase === "hint" || s.phase === "fixing";
  const caret = s.phase === "typing" || s.phase === "fixing";

  return (
    <div className={cn("relative", className)} aria-hidden>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[oklch(0.17_0.025_262)] text-[13px] text-white shadow-2xl shadow-primary/20 ring-1 ring-black/5">
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
          <span className="size-3 rounded-full bg-[#ff5f57]" />
          <span className="size-3 rounded-full bg-[#febc2e]" />
          <span className="size-3 rounded-full bg-[#28c840]" />
          <span className="ml-3 font-mono text-xs text-white/50">average.py</span>
          <span
            className={cn(
              "ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
              running ? "bg-primary/30 text-white" : "bg-white/10 text-white/70",
            )}
          >
            {running ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3 fill-current" />}
            {running ? "Проверяем…" : "Проверить"}
          </span>
        </div>
        <div className="min-h-[188px] px-2 py-3 font-mono leading-6">
          {lines.map((l, i) => (
            <div key={i} className="flex">
              <span className="w-8 shrink-0 select-none pr-3 text-right text-white/25">{i + 1}</span>
              <span className="whitespace-pre">
                <Highlight line={l} />
                {caret && i === lines.length - 1 && s.phase === "typing" && <span className="ml-px inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-primary" />}
              </span>
            </div>
          ))}
        </div>
        <div className="border-t border-white/10 bg-black/20 px-4 py-3">
          <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-white/40">Тесты</div>
          <ul className="space-y-1.5 font-mono text-xs">
            {TESTS.map((t, i) => {
              const fail = !passed && i === 2;
              return (
                <li key={t} className="flex items-center gap-2">
                  {!showTests ? (
                    <span className="size-3.5 rounded-full border border-white/20" />
                  ) : fail ? (
                    <XCircle className="size-3.5 text-[oklch(0.7_0.19_25)]" />
                  ) : (
                    <CheckCircle2 className="size-3.5 text-[oklch(0.75_0.15_155)]" />
                  )}
                  <span className={cn("text-white/70", showTests && fail && "text-[oklch(0.78_0.15_25)]")}>{t}</span>
                  {showTests && fail && <span className="ml-auto text-[oklch(0.7_0.19_25)]">ZeroDivisionError</span>}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <AnimatePresence>
        {showHint && (
          <motion.div
            key="hint"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className="absolute -bottom-10 -left-4 max-w-[19rem] rounded-2xl rounded-bl-md border bg-card p-4 text-sm text-card-foreground shadow-xl sm:-left-10"
          >
            <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-primary">
              <span className="grid size-6 place-items-center rounded-full bg-gradient-to-br from-primary to-chart-2 text-primary-foreground">
                <Bot className="size-3.5" />
              </span>
              ИИ-преподаватель
            </div>
            Деление на ноль. Какой ответ разумен для пустого списка? Обработайте этот случай до цикла.
          </motion.div>
        )}
        {passed && (
          <motion.div
            key="xp"
            initial={{ opacity: 0, y: 10, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 18 }}
            className="absolute -right-3 -top-4 flex items-center gap-1.5 rounded-full bg-xp px-3 py-1.5 text-sm font-bold text-highlight-foreground shadow-lg shadow-xp/40"
          >
            <Zap className="size-4 fill-current" /> +20 XP
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
