"use client";

import { Flame } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { cn } from "@/lib/utils";

/** Flame icon that flickers while the streak is alive and turns grey when it is 0. */
export function StreakFlame({ active, className }: { active: boolean; className?: string }) {
  const reduce = useReducedMotion();
  if (!active || reduce) {
    return <Flame className={cn(active ? "fill-streak/30 text-streak" : "text-muted-foreground", className)} aria-hidden />;
  }
  return (
    <motion.span
      className="inline-grid"
      animate={{ scale: [1, 1.12, 0.96, 1.06, 1], rotate: [0, -4, 3, -2, 0] }}
      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
      aria-hidden
    >
      <Flame className={cn("fill-streak/40 text-streak drop-shadow-[0_0_6px_var(--streak)]", className)} />
    </motion.span>
  );
}
