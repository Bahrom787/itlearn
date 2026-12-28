/**
 * Types of the admin panel API (backend/app/routers/admin.py) and of the content it edits
 * (backend/app/content_schema.py, docs/CONTENT.md).
 */

import type { Difficulty, Language, SkillLevel, User } from "@/lib/types";

/** "file": loaded from backend/app/content (cannot be deleted); "admin": created or edited in the admin panel. */
export type ContentSource = "file" | "admin" | (string & {});

export type AIStatus = {
  configured: boolean;
  model: string | null;
  /** Name of the service or program that answers. */
  provider?: string;
  /** The model runs on the owner's computer, not on the internet. */
  local?: boolean;
  error: string | null;
};

// ------------------------------------------------------------------ overview

export type HardTask = { slug: string; title: string; attempts: number; pass_rate: number };

export type AdminStats = {
  users: number;
  active_7d: number;
  submissions: number;
  /** 0..1, null when there are no submissions */
  acceptance: number | null;
  activity: { day: string; users: number }[];
  hardest_tasks: HardTask[];
  content: {
    courses: number;
    lessons: number;
    problems: number;
    projects: number;
    interview_tracks: number;
    generated: number;
  };
  ai: AIStatus;
};

export type SandboxHealth = {
  ok: boolean;
  mode?: "local" | "docker" | (string & {});
  warning?: string;
  error?: string;
  docker?: boolean;
  limits?: Record<string, unknown>;
  [key: string]: unknown;
};

export type SystemStatus = { sandbox: SandboxHealth; ai: AIStatus };

// ------------------------------------------------------------------ users

export type AdminUser = User & { is_active: boolean; solved: number; last_activity_at: string | null };
export type UserPatch = { role?: "student" | "admin"; is_active?: boolean };

// ------------------------------------------------------------------ courses

export type CourseLanguage = Language | "algorithms";
export type CourseModule = { title: string; description: string };

export type AdminLessonRow = {
  id: string;
  slug: string;
  title: string;
  module_index: number;
  order: number;
  published: boolean;
  has_task: boolean;
  quiz: number;
  source: ContentSource;
};

/** Body of POST /admin/courses and PUT /admin/courses/{slug} (CourseIn). */
export type CourseInput = {
  slug: string;
  title: string;
  short: string;
  description: string;
  language: CourseLanguage;
  level: SkillLevel;
  color: string;
  icon: string;
  order: number;
  prerequisites: string[];
  tags: string[];
  outcomes: string[];
  modules: CourseModule[];
  published: boolean;
};

export type AdminCourse = CourseInput & {
  id: string;
  source: ContentSource;
  updated_at: string | null;
  /** GET /admin/courses only */
  lesson_count?: number;
  /** GET /admin/courses/{slug} only */
  lessons?: AdminLessonRow[];
};

export type ReorderItem = { id: string; module_index: number; order: number };

// ------------------------------------------------------------------ tasks

export type TaskMode = "function" | "class" | "io" | "render" | "checks" | "query" | "shell";
export type CompareMode = "exact" | "unordered" | "unordered_deep" | "text";

/** content_schema.TaskSpec. Kept loose: the JSON editor may hold any keys, the backend validates. */
export type TaskSpec = {
  mode?: TaskMode;
  function?: string;
  class?: string;
  component?: string;
  exports?: string[];
  arg_types?: (string | null)[];
  return_type?: string;
  compare?: CompareMode;
  tolerance?: number;
  time_limit_ms?: number;
  typecheck?: boolean;
  html?: string;
  setup?: string;
  ordered?: boolean;
  [key: string]: unknown;
};

/** content_schema.TestCase: fields depend on the mode (see docs/CONTENT.md). */
export type TestCase = {
  name?: string;
  hidden?: boolean;
  args?: unknown[];
  args_expr?: string;
  expected?: unknown;
  expected_expr?: string;
  compare?: CompareMode;
  ops?: unknown[][];
  stdin?: string;
  expected_stdout?: string;
  component?: string;
  props?: Record<string, unknown>;
  events?: Record<string, unknown>[];
  checks?: Record<string, unknown>[];
  setup?: string;
  check?: string;
  ordered?: boolean;
  [key: string]: unknown;
};

export type VariantLanguage = "python" | "javascript" | "typescript";
export type TaskVariant = { starter?: string; solution: string; function?: string; class?: string };

/** content_schema.Task as the admin API returns and accepts it. */
export type TaskContent = {
  slug?: string;
  title: string;
  language: Language;
  difficulty: Difficulty;
  statement: string;
  starter: string;
  solution: string;
  hints: string[];
  tags: string[];
  xp?: number | null;
  minutes: number;
  spec: TaskSpec;
  tests: TestCase[];
  variants?: Partial<Record<VariantLanguage, TaskVariant>>;
};

/** content_schema.Problem: a standalone task. */
export type ProblemContent = TaskContent & { slug: string; category: string; interview: boolean };

export type AdminProblemRow = {
  id: string;
  slug: string;
  kind: string;
  published: boolean;
  source: ContentSource;
  category: string | null;
  interview: boolean;
  difficulty: Difficulty;
  language: Language;
  title: string;
};

export type AdminProblem = AdminProblemRow & { problem: ProblemContent };

// ------------------------------------------------------------------ lessons

export type QuizQuestion = { question: string; options: string[]; answer: number; explanation: string };

/** content_schema.Lesson */
export type LessonContent = {
  slug: string;
  title: string;
  minutes: number;
  xp: number;
  theory: string;
  quiz: QuizQuestion[];
  task?: TaskContent;
};

export type AdminLesson = {
  id: string;
  module_index: number;
  order: number;
  published: boolean;
  source: ContentSource;
  lesson: LessonContent;
};

/** Body of POST /admin/courses/{slug}/lessons and PUT /admin/lessons/{id}. */
export type LessonInput = { lesson: LessonContent; module_index: number; order?: number | null; published: boolean };

export type DraftLessonRequest = { topic: string; language: Language; level: SkillLevel; with_task: boolean };
export type DraftLessonResponse = {
  draft: Partial<LessonContent> & { task?: Partial<TaskContent> };
  valid: boolean;
  errors: string[];
};

// ------------------------------------------------------------------ task check (POST /admin/tasks/validate)

export type JudgeTest = {
  index?: number;
  name?: string;
  hidden?: boolean;
  input?: string;
  expected?: string;
  actual?: string;
  passed?: boolean;
  error?: string;
  stdout?: string;
  time_ms?: number | null;
  timeout?: boolean;
  skipped?: boolean;
};

export type JudgeResult = {
  status: "passed" | "failed" | "timeout" | "compile_error" | "error" | (string & {});
  passed?: number;
  total?: number;
  tests?: JudgeTest[];
  compile_output?: string;
  message?: string;
  duration_ms?: number;
};

export type ValidateRun = { what: string; ok: boolean; result: JudgeResult; note?: string };
export type ValidateResponse = { ok: boolean; errors: string[]; runs: ValidateRun[] };

// ------------------------------------------------------------------ projects, interview, daily, AI

export type AdminProject = { slug: string; title: string; language: Language; published: boolean; source: ContentSource };
export type AdminTrack = { slug: string; title: string; topic: string; published: boolean; questions: number };

export type DailyRow = {
  day: string;
  task_slug: string;
  title: string;
  difficulty: Difficulty;
  bonus_xp: number;
  chosen_by: "auto" | "admin" | (string & {});
};

export type AIFeatureUsage = {
  feature: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  avg_latency_ms: number;
  errors: number;
};

export type AIUsageRow = {
  feature: string;
  model: string | null;
  status: string;
  latency_ms: number | null;
  tokens: number;
  error: string | null;
  user: string | null;
  created_at: string | null;
};

export type AIUsageReport = { status: AIStatus; features: AIFeatureUsage[]; recent: AIUsageRow[] };
