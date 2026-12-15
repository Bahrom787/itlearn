/**
 * API types for the core learner area (dashboard, courses, roadmap, achievements,
 * interview, tutor, playground, settings). Shapes mirror backend/app/routers/*.
 */

import type { ActivityDay, Difficulty, LevelInfo, SkillLevel, User } from "@/lib/types";

export type CourseStatus = "completed" | "in_progress" | "available" | "locked";
export type LessonStatus = "completed" | "in_progress" | "new";

/** GET /api/courses item (services/learning.courses_with_progress). */
export type CourseSummary = {
  slug: string;
  title: string;
  short: string;
  /** Platform language or "algorithms". */
  language: string;
  level: SkillLevel;
  color: string;
  icon: string;
  tags: string[];
  prerequisites: string[];
  missing_prerequisites: string[];
  lessons: number;
  completed: number;
  percent: number;
  status: CourseStatus;
};

export type CourseLessonRow = {
  slug: string;
  title: string;
  minutes: number;
  xp: number;
  has_quiz: boolean;
  has_task: boolean;
  published: boolean;
  status: LessonStatus;
};

export type CourseModule = { title: string; description: string; lessons: CourseLessonRow[] };

/** GET /api/courses/{slug} */
export type CourseDetail = CourseSummary & {
  description: string;
  outcomes: string[];
  modules: CourseModule[];
};

export type PathNode = CourseSummary & { step: number };
export type PathEdge = { from: string; to: string; soft?: boolean };

/** GET /api/paths item, GET /api/roadmap → path */
export type PathGraph = {
  slug: string;
  title: string;
  description: string;
  nodes: PathNode[];
  edges: PathEdge[];
  projects: { slug: string; title: string; language: string; completed: boolean }[];
  percent: number;
};

export type AIStatus = { configured: boolean; model: string; error: string | null };

export type LessonRecommendation = {
  course_slug: string;
  course_title: string;
  color: string;
  lesson_slug: string;
  lesson_title: string;
  minutes: number;
  percent: number;
};

export type ProblemRecommendation = {
  slug: string;
  title: string;
  difficulty: Difficulty;
  language: string;
  category: string;
  xp: number;
};

export type Recommendations = {
  lessons: LessonRecommendation[];
  problems: ProblemRecommendation[];
  adaptive: { difficulty: Difficulty; reason: string; success_rate: number | null };
  weak_topics: string[];
};

export type RoadmapItemType = "course" | "lesson" | "problem" | "project";

export type RoadmapItem = { type: RoadmapItemType; ref: string; title: string; why: string; minutes: number; done: boolean };
export type RoadmapWeek = { week: number; focus: string; goals: string[]; items: RoadmapItem[] };

export type PersonalRoadmap = {
  summary: string;
  hours_per_week: number;
  goal: string;
  weeks: RoadmapWeek[];
  milestones: string[];
  tips: string[];
  progress: { done: number; total: number };
  created_at: string;
  source: string;
};

/** GET /api/roadmap */
export type RoadmapResponse = {
  path: PathGraph | null;
  personal: PersonalRoadmap | null;
  recommendations: Recommendations;
  ai: AIStatus;
};

export type AchievementTier = "bronze" | "silver" | "gold";

export type Achievement = {
  code: string;
  title: string;
  description: string;
  icon: string;
  xp: number;
  tier: AchievementTier;
  goal: number;
  progress?: number | null;
  unlocked: boolean;
  unlocked_at: string | null;
};

export type AchievementsResponse = { items: Achievement[]; unlocked: number; total: number };

export type DailyTask = {
  slug: string;
  title: string;
  difficulty: Difficulty;
  language: string;
  category: string;
  xp: number;
  minutes: number;
};

export type DailyInfo = { day: string; bonus_xp: number; completed: boolean; task: DailyTask | null };

export type MasteryItem = { topic: string; score: number; solved: number; clean: number };

export type DashboardStats = {
  solved: number;
  easy: number;
  medium: number;
  hard: number;
  no_hints: number;
  first_try: number;
  languages: number;
  lessons: number;
  daily: number;
  projects: number;
  courses: number;
  streak: number;
  level: number;
  problems_total: Partial<Record<Difficulty, number>>;
  submissions: number;
  acceptance: number | null;
};

/** GET /api/dashboard */
export type DashboardData = {
  user: User;
  level: LevelInfo;
  streak: { current: number; best: number };
  today: { xp: number; goal: number };
  stats: DashboardStats;
  xp_chart: ActivityDay[];
  heatmap: ActivityDay[];
  courses: CourseSummary[];
  mastery: MasteryItem[];
  daily: DailyInfo | null;
  recommendations: Recommendations;
  achievements: Achievement[];
};

export type LeaderRow = { rank: number; name: string; level: number; week_xp: number; me: boolean };

export type XPEvent = { amount: number; reason: string; title: string; day: string; created_at: string };

export type InterviewTrackSummary = {
  slug: string;
  title: string;
  description: string;
  topic: string;
  level: SkillLevel;
  questions: number;
  known: number;
  problems: number;
  solved: number;
};

export type QuestionMark = "known" | "review" | null;

export type InterviewQuestion = {
  index: number;
  question: string;
  answer: string;
  tags: string[];
  level: SkillLevel;
  status: QuestionMark;
};

/** services/tasks.task_summary */
export type TaskSummary = {
  slug: string;
  title: string;
  language: string;
  languages?: string[];
  difficulty: Difficulty;
  category: string;
  tags: string[];
  xp: number;
  minutes: number;
  kind: string;
  status: "new" | "attempted" | "solved" | string;
};

export type InterviewTrack = Omit<InterviewTrackSummary, "questions" | "known" | "problems" | "solved"> & {
  tips: string;
  questions: InterviewQuestion[];
  problems: TaskSummary[];
};

export type ConversationMode = "tutor" | "interview";

export type Conversation = {
  id: string;
  title: string;
  mode: ConversationMode;
  task_slug: string | null;
  topic: string | null;
  updated_at: string | null;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string | null;
  /** Client-only: streaming in progress / failed. */
  pending?: boolean;
  error?: string;
};

export type ConversationDetail = Conversation & { messages: ChatMessage[] };

/** POST /api/playground/run */
export type RunResult = {
  status: "ok" | "error" | "timeout" | string;
  stdout?: string;
  stderr?: string;
  exit_code?: number;
  message?: string;
  time_ms?: number;
  duration_ms?: number;
  tables?: { columns: string[]; rows: unknown[][]; truncated: boolean }[];
};
