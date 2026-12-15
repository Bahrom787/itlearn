import type { LucideIcon } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/utils";

/** Friendly empty state with an icon, text and an optional action. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed bg-card/60 px-6 py-14 text-center", className)}>
      <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)] opacity-60" />
      <div className="relative grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-primary/15 to-chart-2/15 text-primary ring-1 ring-primary/15">
        <Icon className="size-6" />
      </div>
      <h3 className="relative mt-4 font-display text-xl font-semibold">{title}</h3>
      {description && <p className="relative mt-1.5 max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="relative mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
