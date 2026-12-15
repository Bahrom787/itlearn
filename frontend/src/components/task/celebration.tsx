"use client";

import { PartyPopper, Trophy } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import * as React from "react";

import type { Rewards } from "@/lib/practice-types";

const COLORS = ["var(--primary)", "var(--xp)", "var(--success)", "var(--chart-2)", "var(--chart-4)", "var(--streak)"];

/** Deterministic pseudo-random in [0, 1) so render stays pure. */
function rand(i: number, salt: number) {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const PIECES = Array.from({ length: 36 }, (_, i) => ({
  angle: rand(i, 1) * Math.PI * 2,
  dist: 120 + rand(i, 2) * 220,
  size: 6 + rand(i, 3) * 7,
  rotate: rand(i, 4) * 540 - 270,
  delay: rand(i, 5) * 0.12,
  color: COLORS[i % COLORS.length],
  round: i % 3 === 0,
}));

/** First-solve celebration overlay. Renders nothing when `rewards` is null; hides itself after a few seconds. */
export function Celebration({ rewards, onDone }: { rewards: Rewards | null; onDone: () => void }) {
  const reduce = useReducedMotion();
  React.useEffect(() => {
    if (!rewards) return;
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [rewards, onDone]);

  return (
    <AnimatePresence>
      {rewards && (
        <motion.div
          key="celebrate"
          className="pointer-events-none fixed inset-0 z-50 grid place-items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="status"
          aria-live="polite"
        >
          {!reduce &&
            PIECES.map((p, i) => (
              <motion.span
                key={i}
                className="absolute left-1/2 top-1/2"
                style={{ width: p.size, height: p.size * (p.round ? 1 : 0.45), background: p.color, borderRadius: p.round ? 999 : 2 }}
                initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.6 }}
                animate={{
                  x: Math.cos(p.angle) * p.dist,
                  y: Math.sin(p.angle) * p.dist + 120,
                  opacity: 0,
                  rotate: p.rotate,
                  scale: 1,
                }}
                transition={{ duration: 1.6, delay: p.delay, ease: [0.16, 1, 0.3, 1] }}
              />
            ))}
          <motion.div
            className="pointer-events-auto flex flex-col items-center rounded-3xl border bg-card/95 px-8 py-6 text-center shadow-2xl shadow-primary/20 backdrop-blur"
            initial={reduce ? { opacity: 0 } : { scale: 0.7, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            onClick={onDone}
          >
            <div className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-xp/30 to-success/20 text-highlight-foreground dark:text-xp">
              <PartyPopper className="size-7" />
            </div>
            <div className="mt-3 font-display text-2xl font-semibold">Задача решена!</div>
            {rewards.xp > 0 && (
              <motion.div
                className="mt-1 font-display text-4xl font-bold tabular-nums text-highlight-foreground dark:text-xp"
                initial={reduce ? false : { scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.15, type: "spring", stiffness: 400, damping: 14 }}
              >
                +{rewards.xp} XP
              </motion.div>
            )}
            {rewards.achievements.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {rewards.achievements.map((a) => (
                  <span key={a.code} className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2.5 py-1 text-xs font-medium text-primary">
                    <Trophy className="size-3" aria-hidden />
                    {a.title}
                  </span>
                ))}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
