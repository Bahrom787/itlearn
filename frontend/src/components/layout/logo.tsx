import Link from "next/link";

import { cn } from "@/lib/utils";

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5 font-display font-semibold tracking-tight", className)}>
      <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-primary to-[oklch(0.62_0.17_200)] font-mono text-[12px] font-bold text-primary-foreground shadow-md shadow-primary/30">
        {"</>"}
      </span>
      <span className="text-[18px]">
        IT<span className="text-primary">Learn</span>
      </span>
    </Link>
  );
}
