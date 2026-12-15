import { Atom, Binary, Braces, Code2, Database, FileCode2, GitBranch, Palette, Terminal, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  html: FileCode2,
  css: Palette,
  javascript: Braces,
  typescript: Code2,
  react: Atom,
  python: Terminal,
  sql: Database,
  git: GitBranch,
  algorithms: Binary,
};

/** Rounded tile with the course's icon tinted by its colour (course.icon / course.color from the API). */
export function CourseIcon({ icon, color, className, size = "md" }: { icon: string; color?: string | null; className?: string; size?: "sm" | "md" | "lg" }) {
  const Icon = ICONS[icon] ?? Code2;
  const c = color || "var(--primary)";
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-xl ring-1 ring-inset",
        size === "sm" && "size-8 [&_svg]:size-4",
        size === "md" && "size-11 [&_svg]:size-5",
        size === "lg" && "size-16 rounded-2xl [&_svg]:size-8",
        className,
      )}
      style={{ backgroundColor: `color-mix(in oklch, ${c} 16%, transparent)`, color: c, boxShadow: `inset 0 0 0 1px color-mix(in oklch, ${c} 30%, transparent)` }}
    >
      <Icon />
    </span>
  );
}
