import {
  Award,
  BookOpen,
  Brain,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  Cpu,
  Crown,
  Flame,
  Footprints,
  Globe,
  GraduationCap,
  Hammer,
  Languages,
  Library,
  Lock,
  Medal,
  Mountain,
  MountainSnow,
  Sparkles,
  Star,
  Sun,
  Sunrise,
  Target,
  TrendingUp,
  Zap,
  type LucideIcon,
} from "lucide-react";

import type { AchievementTier } from "@/lib/core-types";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  footprints: Footprints,
  "book-open": BookOpen,
  library: Library,
  sparkles: Sparkles,
  flame: Flame,
  target: Target,
  cpu: Cpu,
  "trending-up": TrendingUp,
  mountain: Mountain,
  "mountain-snow": MountainSnow,
  brain: Brain,
  zap: Zap,
  languages: Languages,
  globe: Globe,
  "calendar-check": CalendarCheck,
  "calendar-days": CalendarDays,
  medal: Medal,
  sun: Sun,
  sunrise: Sunrise,
  "graduation-cap": GraduationCap,
  award: Award,
  hammer: Hammer,
  briefcase: Briefcase,
  star: Star,
  crown: Crown,
};

export const TIER_LABELS: Record<AchievementTier, string> = { bronze: "Бронза", silver: "Серебро", gold: "Золото" };

const TIER_STYLE: Record<AchievementTier, string> = {
  bronze: "from-[oklch(0.72_0.12_55)] to-[oklch(0.55_0.11_45)]",
  silver: "from-[oklch(0.86_0.01_260)] to-[oklch(0.62_0.02_260)]",
  gold: "from-[oklch(0.88_0.15_90)] to-[oklch(0.7_0.16_70)]",
};

/** Medal-like tile for an achievement; grey with a lock when not unlocked. */
export function AchievementIcon({ icon, tier, unlocked, size = "md" }: { icon: string; tier: AchievementTier; unlocked: boolean; size?: "sm" | "md" | "lg" }) {
  const Icon = ICONS[icon] ?? Award;
  return (
    <span
      className={cn(
        "relative inline-grid shrink-0 place-items-center rounded-2xl",
        size === "sm" && "size-10 [&>svg]:size-5",
        size === "md" && "size-14 [&>svg]:size-6",
        size === "lg" && "size-16 [&>svg]:size-7",
        unlocked ? cn("bg-gradient-to-br text-white shadow-lg", TIER_STYLE[tier]) : "bg-muted text-muted-foreground",
      )}
      aria-hidden
    >
      <Icon />
      {!unlocked && (
        <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full border bg-card">
          <Lock className="size-3" />
        </span>
      )}
    </span>
  );
}
