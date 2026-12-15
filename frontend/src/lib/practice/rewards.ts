import { toast } from "sonner";

import type { Rewards } from "../practice-types";

/** Shows toasts for XP events and unlocked achievements. Returns true when anything was awarded. */
export function announceRewards(rewards: Rewards | null | undefined, fallbackTitle = "Отличная работа!"): boolean {
  if (!rewards) return false;
  const events = rewards.events.filter((e) => e.reason !== "achievement");
  if (rewards.xp > 0 || events.length) {
    toast.success(rewards.xp > 0 ? `+${rewards.xp} XP` : fallbackTitle, {
      description: events.map((e) => (e.xp ? `${e.title}: +${e.xp} XP` : e.title)).join(" · ") || undefined,
      duration: 6000,
    });
  }
  for (const a of rewards.achievements) {
    toast(`Новое достижение: «${a.title}»`, {
      description: `${a.description}${a.xp ? ` · +${a.xp} XP` : ""}`,
      duration: 7000,
    });
  }
  return rewards.xp > 0 || rewards.events.length > 0 || rewards.achievements.length > 0;
}
