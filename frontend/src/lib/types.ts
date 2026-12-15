/**
 * Shared API types. Shapes mirror backend/app (serializers.py and routers/*).
 * Page-specific response types live next to the pages that use them; types used
 * in more than one place belong here.
 */

export type Role = "student" | "admin";
export type SkillLevel = "beginner" | "intermediate" | "advanced";
export type Difficulty = "easy" | "medium" | "hard";
export type Language = "html" | "css" | "javascript" | "typescript" | "react" | "python" | "sql" | "git";

export type LevelInfo = {
  level: number;
  title: string;
  xp: number;
  level_start: number;
  next_level_xp: number;
  /** 0..1 progress inside the current level */
  progress: number;
};

export type Streak = { current: number; best: number; last_active: string | null };

export type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  skill_level: SkillLevel | null;
  goal: string | null;
  path_slug: string | null;
  preferred_language: string | null;
  daily_goal_xp: number;
  onboarded: boolean;
  xp: number;
  level: LevelInfo;
  streak: Streak;
  created_at: string | null;
};

/** One day of the activity heatmap (GET /api/dashboard → activity). */
export type ActivityDay = { day: string; xp: number };
