import { cn } from "@/lib/utils";

/** Labelled monospace block for stdin/stdout/expected/actual/errors. */
export function OutputBlock({
  label,
  text,
  tone = "default",
  className,
}: {
  label: string;
  text: string;
  tone?: "default" | "success" | "destructive" | "warning";
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
      <pre
        className={cn(
          "max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-code-bg px-3 py-2 font-mono text-[12.5px] leading-relaxed",
          tone === "success" && "border-success/30 text-success",
          tone === "destructive" && "border-destructive/30 text-destructive",
          tone === "warning" && "border-warning/40",
        )}
      >
        {text === "" ? <span className="italic text-muted-foreground">(пусто)</span> : text}
      </pre>
    </div>
  );
}
