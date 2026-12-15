/**
 * Types for the practice area: tasks (lessons, problems, daily, projects), runs and submissions,
 * hints, solutions and the AI helpers. Shapes mirror backend/app/services/tasks.py,
 * routers/tasks.py, routers/learn.py, routers/practice.py, routers/progress.py and routers/tutor.py.
 */

import type { Difficulty } from "@/lib/types";

export type TaskStatus = "new" | "attempted" | "solved";
export type TaskKind = "lesson" | "problem" | "project" | "generated" | string;

/** services/tasks.py task_summary */
export type TaskSummary = {
  slug: string;
  title: string;
  language: string;
  languages: string[];
  difficulty: Difficulty;
  category: string | null;
  tags: string[];
  xp: number;
  minutes: number;
  kind: TaskKind;
  interview: boolean;
  status: TaskStatus;
};

/** A visible test as shown before running (services/tasks.py public_test). */
export type PublicTest = {
  index: number;
  name: string;
  args?: unknown[];
  args_expr?: string;
  expected?: unknown;
  expected_expr?: string;
  ops?: unknown[];
  stdin?: string;
  expected_stdout?: string;
  props?: Record<string, unknown>;
  events?: unknown[];
  component?: string;
  checks?: string[];
};

export type TaskContext =
  | { type: "lesson"; course_slug: string | null; course_title: string | null; lesson_slug: string; lesson_title: string }
  | { type: "project"; project_slug: string; project_title: string; step: number; step_title: string | null }
  | { type: string; [key: string]: unknown };

/** GET /api/tasks/{slug} */
export type TaskDetail = TaskSummary & {
  statement: string;
  starters: Record<string, string>;
  spec: { mode?: string; function?: string; class?: string; component?: string; html?: string; setup?: string; compare?: string };
  tests: PublicTest[];
  hidden_tests: number;
  hints_total: number;
  hints: string[];
  ai_hints: string[];
  attempts: number;
  solved: boolean;
  solved_at: string | null;
  revealed: boolean;
  reward: number;
  draft: { code: string; language: string | null } | null;
  context: TaskContext;
  daily: boolean;
  daily_bonus: number;
};

export type RunStatus = "passed" | "failed" | "timeout" | "error" | "compile_error" | string;

/** One entry of the judge report (sandbox/judge/judge.py, hidden ones trimmed by public_report). */
export type TestResult = {
  index: number;
  name: string;
  hidden?: boolean;
  passed?: boolean;
  skipped?: boolean;
  timeout?: boolean;
  time_ms?: number | null;
  input?: string;
  expected?: string;
  actual?: string;
  stdout?: string;
  stderr?: string;
  error?: string;
  /** HTML/CSS/Git: one line per check, prefixed with ✓ or ✗ */
  details?: string[];
};

export type JudgeReport = {
  status: RunStatus;
  passed?: number;
  total?: number;
  tests?: TestResult[];
  message?: string;
  compile_output?: string;
  stderr?: string;
  stdout?: string;
  duration_ms?: number | null;
};

export type Achievement = {
  code: string;
  title: string;
  description: string;
  icon: string;
  xp: number;
  tier: string;
  goal: number;
  progress: number;
  unlocked: boolean;
  unlocked_at: string | null;
};

export type RewardEvent = { reason: string; xp: number; title: string };
export type Rewards = { xp: number; events: RewardEvent[]; achievements: Achievement[] };

/** POST /api/tasks/{slug}/run | submit */
export type RunResult = JudgeReport & {
  submission_id: string;
  kind: "run" | "submit";
  first_solve: boolean;
  rewards: Rewards;
  attempts: number;
  solved: boolean;
};

/** GET /api/tasks/{slug}/submissions */
export type SubmissionSummary = {
  id: string;
  kind: "run" | "submit";
  language: string;
  status: RunStatus;
  passed: number;
  total: number;
  duration_ms: number | null;
  xp_awarded: number;
  created_at: string;
};

/** GET /api/submissions/{id} */
export type SubmissionDetail = SubmissionSummary & {
  code: string;
  result: JudgeReport | null;
  review: CodeReview | null;
};

/** POST /api/tasks/{slug}/hint */
export type HintResponse = {
  hint?: string;
  index?: number;
  remaining?: number;
  reward: number;
  source: "author" | "ai";
  stage?: number;
  exhausted?: boolean;
  message?: string;
};

export type SolutionResponse = { language: string; code: string };
export type RevealResponse = { language: string; code: string; variants: Record<string, string> };

/** GET /api/ai/status */
export type AiStatus = { configured: boolean; model: string | null; error: string | null };

/** POST /api/tasks/{slug}/analyze */
export type ErrorAnalysis = {
  summary: string;
  mistakes: { line: number | null; title: string; explanation: string; how_to_fix: string }[];
  concept: string;
  next_step: string;
  encouragement: string;
};

export type CodeMetrics = {
  lines?: number;
  code_lines?: number;
  long_lines?: number[];
  trailing_whitespace?: number;
  functions?: { name: string; lines?: number; args?: number }[];
  max_nesting?: number;
  complexity?: number;
  longest_function?: number;
  short_names?: string[];
  uses_var?: boolean;
  loose_equality?: number;
  syntax_error?: string;
};

/** POST /api/tasks/{slug}/review */
export type CodeReview = {
  score: number;
  summary: string;
  strengths: string[];
  issues: { line: number | null; severity: "info" | "warning" | "error"; category: string; message: string; suggestion: string }[];
  complexity: { time: string; space: string; comment: string };
  next_steps: string[];
  metrics?: CodeMetrics;
  notes?: string[];
};

/** GET /api/problems */
export type ProblemList = {
  items: TaskSummary[];
  categories: { slug: string; count: number }[];
  total: number;
};

/** GET /api/daily */
export type DailyToday = {
  day: string;
  bonus_xp: number;
  completed: boolean;
  task: { slug: string; title: string; difficulty: Difficulty; language: string; category: string | null; xp: number; minutes: number } | null;
};
export type DailyResponse = {
  today: DailyToday | null;
  history: { day: string; completed: boolean; task: { slug: string; title: string; difficulty: Difficulty } }[];
  completed_total: number;
};

/** GET /api/projects */
export type ProjectSummary = {
  slug: string;
  title: string;
  summary: string;
  language: string;
  level: string;
  color: string | null;
  tags: string[];
  xp_bonus: number;
  steps: number;
  completed_steps: number;
  status: "new" | "in_progress" | "completed";
};

export type ProjectStep = TaskSummary & { step: number; step_title: string; locked: boolean };

/** GET /api/projects/{slug} */
export type ProjectDetail = Omit<ProjectSummary, "steps" | "completed_steps" | "status"> & {
  description: string;
  steps: ProjectStep[];
  completed: boolean;
  completed_at: string | null;
};

/** GET /api/courses/{slug}/lessons/{lesson} */
export type LessonDetail = {
  id: string;
  course: { slug: string; title: string; color: string | null; language: string };
  slug: string;
  title: string;
  module: string;
  minutes: number;
  xp: number;
  theory: string;
  quiz: { question: string; options: string[] }[];
  task: TaskSummary | null;
  progress: {
    read: boolean;
    quiz_score: number | null;
    quiz_total: number | null;
    quiz_passed: boolean;
    completed: boolean;
  };
  position: { index: number; total: number };
  prev: { slug: string; title: string } | null;
  next: { slug: string; title: string } | null;
};

export type LessonStatus = "new" | "in_progress" | "completed";

/** GET /api/courses/{slug} (only the fields the lesson page uses) */
export type CourseOutline = {
  slug: string;
  title: string;
  color?: string | null;
  icon?: string;
  percent?: number;
  lessons?: number;
  completed?: number;
  modules: {
    title: string;
    description: string;
    lessons: { slug: string; title: string; minutes: number; xp: number; has_quiz: boolean; has_task: boolean; published: boolean; status: LessonStatus }[];
  }[];
};

/** POST .../read and .../quiz */
export type LessonFinish = { completed: boolean; rewards: Rewards };
export type QuizResult = LessonFinish & {
  score: number;
  total: number;
  passed: boolean;
  results: { correct: boolean; answer: number; explanation: string }[];
};
