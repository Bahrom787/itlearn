"use client";

import { animate, useReducedMotion } from "motion/react";
import * as React from "react";

import { formatNumber } from "@/lib/utils";

/** Number that counts up to `value` (from its previous value) when it changes. */
export function CountUp({ value, duration = 1.1, format = formatNumber, className }: { value: number; duration?: number; format?: (n: number) => string; className?: string }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const from = React.useRef(0);
  const reduce = useReducedMotion();

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (reduce) {
      node.textContent = format(value);
      from.current = value;
      return;
    }
    const controls = animate(from.current, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        node.textContent = format(Math.round(v));
      },
    });
    from.current = value;
    return () => controls.stop();
  }, [value, duration, format, reduce]);

  return (
    <span ref={ref} className={className} aria-label={format(value)}>
      {format(0)}
    </span>
  );
}
