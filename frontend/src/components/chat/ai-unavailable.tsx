import { BotOff } from "lucide-react";

import { cn } from "@/lib/utils";

/** Friendly notice for when the server has no AI configured (GET /api/ai/status → configured=false). */
export function AIUnavailable({ reason, className, compact }: { reason?: string | null; className?: string; compact?: boolean }) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-2xl border border-dashed bg-muted/40 text-sm",
        compact ? "p-3" : "p-5",
        className,
      )}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
        <BotOff className="size-5" />
      </span>
      <div className="min-w-0">
        <div className="font-semibold">ИИ-преподаватель сейчас недоступен</div>
        <p className="mt-0.5 text-muted-foreground">
          На сервере не настроен доступ к языковой модели, поэтому ИИ-функции временно отключены. Курсы, задачи с автопроверкой и
          песочница работают как обычно.
        </p>
        {reason && !compact && <p className="mt-1.5 font-mono text-xs text-muted-foreground/80">{reason}</p>}
      </div>
    </div>
  );
}
