"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleDashed,
  CircleDot,
  Clock,
  Code2,
  GraduationCap,
  ListChecks,
  ListTree,
  Loader2,
  RotateCcw,
  Trophy,
  XCircle,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { CourseIcon } from "@/components/blocks/course-icon";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Markdown } from "@/components/blocks/markdown";
import { useAuth } from "@/components/providers";
import { AiExplain } from "@/components/task/ai-panel";
import { XpBadge } from "@/components/task/badges";
import { TaskWorkspace } from "@/components/task/task-workspace";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { post } from "@/lib/api";
import type { CourseOutline, LessonDetail, LessonFinish, LessonStatus, QuizResult } from "@/lib/practice-types";
import { errorText } from "@/lib/practice/format";
import { useAiStatus, useApiGet } from "@/lib/practice/hooks";
import { announceRewards } from "@/lib/practice/rewards";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<LessonStatus, string> = { completed: "Пройден", in_progress: "В процессе", new: "Не начат" };

function LessonStatusIcon({ status, className }: { status: LessonStatus; className?: string }) {
  if (status === "completed") return <CheckCircle2 className={cn("size-4 text-success", className)} aria-label={STATUS_LABEL.completed} />;
  if (status === "in_progress") return <CircleDot className={cn("size-4 text-primary", className)} aria-label={STATUS_LABEL.in_progress} />;
  return <Circle className={cn("size-4 text-muted-foreground/50", className)} aria-label={STATUS_LABEL.new} />;
}

/* ------------------------------------------------------------------ outline */

function CourseOutlineNav({ course, current, onNavigate }: { course: CourseOutline; current: string; onNavigate?: () => void }) {
  const all = course.modules.flatMap((m) => m.lessons);
  const done = all.filter((l) => l.status === "completed").length;
  return (
    <nav aria-label="Содержание курса" className="space-y-4">
      <div className="flex items-center gap-3">
        <CourseIcon icon={course.icon ?? "book"} color={course.color} size="sm" />
        <div className="min-w-0">
          <Link href={`/courses/${course.slug}`} className="block truncate text-sm font-semibold hover:text-primary" onClick={onNavigate}>
            {course.title}
          </Link>
          <div className="text-xs text-muted-foreground">
            {done} из {all.length} уроков
          </div>
        </div>
      </div>
      <Progress value={all.length ? (done / all.length) * 100 : 0} className="h-1.5" aria-label="Прогресс курса" />
      <ol className="space-y-4">
        {course.modules.map((m, mi) => (
          <li key={mi}>
            <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {mi + 1}. {m.title}
            </div>
            <ol className="space-y-0.5">
              {m.lessons.map((l) => {
                const active = l.slug === current;
                return (
                  <li key={l.slug}>
                    <Link
                      href={`/courses/${course.slug}/lessons/${l.slug}`}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-accent",
                        active ? "bg-primary/10 font-medium text-foreground ring-1 ring-inset ring-primary/20" : "text-muted-foreground",
                      )}
                    >
                      <LessonStatusIcon status={l.status} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{l.title}</span>
                      {l.has_task && <Code2 className="size-3.5 shrink-0 opacity-60" aria-label="Есть практика" />}
                    </Link>
                  </li>
                );
              })}
            </ol>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ------------------------------------------------------------------ steps */

function StepsCard({ lesson }: { lesson: LessonDetail }) {
  const reduce = useReducedMotion();
  const steps = [
    { key: "read", label: "Теория прочитана", done: lesson.progress.read, icon: BookOpen, href: "#theory" },
    ...(lesson.quiz.length
      ? [{ key: "quiz", label: "Тест пройден", done: lesson.progress.quiz_passed && lesson.progress.quiz_total !== null, icon: ListChecks, href: "#quiz" }]
      : []),
    ...(lesson.task ? [{ key: "task", label: "Практика решена", done: lesson.task.status === "solved", icon: Code2, href: "#practice" }] : []),
  ];
  const done = lesson.progress.completed;
  return (
    <motion.div
      layout={!reduce}
      className={cn("rounded-2xl border p-4 shadow-sm", done ? "border-success/30 bg-success/8" : "bg-card")}
      aria-label="Прогресс урока"
    >
      <div className="flex flex-wrap items-center gap-3">
        {done ? (
          <div className="flex items-center gap-2 font-semibold text-success">
            <Trophy className="size-5" aria-hidden />
            Урок пройден
          </div>
        ) : (
          <div className="font-semibold">Чтобы завершить урок</div>
        )}
        <XpBadge xp={lesson.xp} prefix={done ? "получено " : "+"} className="ml-auto" />
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-3">
        {steps.map((s) => (
          <li key={s.key}>
            <a
              href={s.href}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors hover:bg-accent/50",
                s.done ? "border-success/30 text-foreground" : "text-muted-foreground",
              )}
            >
              {s.done ? <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden /> : <CircleDashed className="size-4 shrink-0" aria-hidden />}
              <span className="min-w-0 flex-1">{s.label}</span>
              <span className="sr-only">{s.done ? "выполнено" : "не выполнено"}</span>
            </a>
          </li>
        ))}
      </ol>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ quiz */

function Quiz({ lesson, onFinished }: { lesson: LessonDetail; onFinished: (r: QuizResult) => void }) {
  const [answers, setAnswers] = React.useState<(number | null)[]>(() => lesson.quiz.map(() => null));
  const [result, setResult] = React.useState<QuizResult | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const reduce = useReducedMotion();
  const complete = answers.every((a) => a !== null);
  const p = lesson.progress;

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const r = await post<QuizResult>(`/courses/${encodeURIComponent(lesson.course.slug)}/lessons/${encodeURIComponent(lesson.slug)}/quiz`, { answers });
      setResult(r);
      onFinished(r);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setResult(null);
    setAnswers(lesson.quiz.map(() => null));
  }

  return (
    <section id="quiz" aria-labelledby="quiz-title" className="scroll-mt-24 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-chart-2/15 text-chart-2">
          <ListChecks className="size-5" />
        </div>
        <div>
          <h2 id="quiz-title" className="font-display text-xl font-semibold">
            Проверьте себя
          </h2>
          <p className="text-sm text-muted-foreground">
            {lesson.quiz.length} {lesson.quiz.length === 1 ? "вопрос" : lesson.quiz.length < 5 ? "вопроса" : "вопросов"}
            {p.quiz_total ? ` · лучший результат: ${p.quiz_score ?? 0} из ${p.quiz_total}` : ""}
          </p>
        </div>
        {p.quiz_total !== null && p.quiz_passed && !result && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-1 text-xs font-medium text-success">
            <CheckCircle2 className="size-3.5" aria-hidden />
            Тест пройден
          </span>
        )}
      </div>

      <ol className="mt-5 space-y-5">
        {lesson.quiz.map((q, qi) => {
          const r = result?.results[qi];
          return (
            <li key={qi} className="space-y-2.5">
              <div className="flex gap-2 font-medium">
                <span className="text-muted-foreground">{qi + 1}.</span>
                <Markdown className="text-[15px] [&_p]:my-0">{q.question}</Markdown>
              </div>
              <RadioGroup
                value={answers[qi] === null ? "" : String(answers[qi])}
                onValueChange={(v) => setAnswers((a) => a.map((x, i) => (i === qi ? Number(v) : x)))}
                disabled={!!result || busy}
                aria-label={`Вопрос ${qi + 1}`}
                className="gap-1.5"
              >
                {q.options.map((opt, oi) => {
                  const id = `q${qi}-o${oi}`;
                  const chosen = answers[qi] === oi;
                  const isRight = r && r.answer === oi;
                  const isWrongChoice = r && chosen && !r.correct;
                  return (
                    <Label
                      key={oi}
                      htmlFor={id}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-normal transition-colors hover:bg-accent/50",
                        chosen && !r && "border-primary/50 bg-primary/5",
                        isRight && "border-success/50 bg-success/10",
                        isWrongChoice && "border-destructive/50 bg-destructive/10",
                        r && "cursor-default hover:bg-transparent",
                      )}
                    >
                      <RadioGroupItem id={id} value={String(oi)} />
                      <span className="flex-1">{opt}</span>
                      {isRight && <CheckCircle2 className="size-4 text-success" aria-label="Правильный ответ" />}
                      {isWrongChoice && <XCircle className="size-4 text-destructive" aria-label="Неверный ответ" />}
                    </Label>
                  );
                })}
              </RadioGroup>
              {r && (
                <motion.div
                  initial={reduce ? false : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={cn("rounded-xl px-3.5 py-2.5 text-sm", r.correct ? "bg-success/10" : "bg-destructive/10")}
                >
                  <span className={cn("font-semibold", r.correct ? "text-success" : "text-destructive")}>{r.correct ? "Верно. " : "Неверно. "}</span>
                  {r.explanation ? <Markdown className="inline text-sm [&>p]:inline">{r.explanation}</Markdown> : !r.correct && "Правильный ответ отмечен зелёным."}
                </motion.div>
              )}
            </li>
          );
        })}
      </ol>

      {err && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {err}
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {result ? (
          <>
            <div className={cn("font-semibold", result.passed ? "text-success" : "text-destructive")} aria-live="polite">
              {result.score} из {result.total}: {result.passed ? "тест пройден!" : "пока не хватает правильных ответов"}
            </div>
            <Button variant="outline" onClick={retry} className="ml-auto">
              <RotateCcw />
              Пройти ещё раз
            </Button>
          </>
        ) : (
          <Button onClick={() => void submit()} disabled={!complete || busy}>
            {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            Проверить ответы
          </Button>
        )}
        {!result && !complete && <span className="text-xs text-muted-foreground">Ответьте на все вопросы</span>}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ page */

function LessonSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[17rem_1fr]" aria-busy aria-label="Загружаем урок">
      <div className="hidden space-y-3 lg:block">
        <Skeleton className="h-10 w-full" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-7 w-full" />
        ))}
      </div>
      <div className="space-y-5">
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    </div>
  );
}

export default function LessonPage({ params }: { params: Promise<{ slug: string; lesson: string }> }) {
  const { slug, lesson: lessonSlug } = React.use(params);
  const base = `/courses/${encodeURIComponent(slug)}`;
  const lessonRes = useApiGet<LessonDetail>(`${base}/lessons/${encodeURIComponent(lessonSlug)}`);
  const courseRes = useApiGet<CourseOutline>(base);
  const { refresh } = useAuth();
  const aiStatus = useAiStatus();
  const [marking, setMarking] = React.useState(false);
  const [explainOpen, setExplainOpen] = React.useState(false);
  const [sheetOpen, setSheetOpen] = React.useState(false);

  const lesson = lessonRes.data;
  const course = courseRes.data;
  const reloadLesson = lessonRes.reload;
  const reloadCourse = courseRes.reload;

  const afterProgress = React.useCallback(
    (res: LessonFinish) => {
      if (announceRewards(res.rewards, "Урок пройден!")) void refresh();
      reloadLesson();
      reloadCourse();
    },
    [refresh, reloadLesson, reloadCourse],
  );

  async function markRead() {
    if (!lesson) return;
    setMarking(true);
    try {
      const res = await post<LessonFinish>(`${base}/lessons/${encodeURIComponent(lesson.slug)}/read`);
      if (!res.rewards.xp) toast.success("Теория отмечена как прочитанная");
      afterProgress(res);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setMarking(false);
    }
  }

  const onSolved = React.useCallback(() => {
    reloadLesson();
    reloadCourse();
  }, [reloadLesson, reloadCourse]);

  if (lessonRes.error && !lesson) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <ErrorAlert title="Не удалось загрузить урок" message={lessonRes.error} onRetry={reloadLesson} />
        <Button variant="ghost" asChild className="mt-4">
          <Link href={`/courses/${slug}`}>
            <ArrowLeft />
            Вернуться к курсу
          </Link>
        </Button>
      </div>
    );
  }
  if (lessonRes.initialLoading || !lesson) return <LessonSkeleton />;

  const outline = course ? <CourseOutlineNav course={course} current={lesson.slug} onNavigate={() => setSheetOpen(false)} /> : null;

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:py-8">
      {/* Sidebar */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pr-1">
          {courseRes.error ? (
            <ErrorAlert message={courseRes.error} onRetry={reloadCourse} title="Содержание не загрузилось" />
          ) : outline ? (
            outline
          ) : (
            <div className="space-y-2">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-7 w-full" />
              ))}
            </div>
          )}
        </div>
      </aside>

      <div className="min-w-0 space-y-6">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2">
          <nav aria-label="Навигация" className="min-w-0 flex-1">
            <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
              <li>
                <Link href="/courses" className="hover:text-foreground">
                  Курсы
                </Link>
              </li>
              <ChevronRight className="size-3.5" aria-hidden />
              <li className="max-w-[14rem] truncate">
                <Link href={`/courses/${lesson.course.slug}`} className="hover:text-foreground">
                  {lesson.course.title}
                </Link>
              </li>
              <ChevronRight className="size-3.5" aria-hidden />
              <li className="max-w-[14rem] truncate text-foreground" aria-current="page">
                {lesson.title}
              </li>
            </ol>
          </nav>
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="lg:hidden">
                <ListTree />
                Содержание
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="overflow-y-auto p-5">
              <SheetTitle className="sr-only">Содержание курса</SheetTitle>
              {outline ?? <Skeleton className="h-64 w-full" />}
            </SheetContent>
          </Sheet>
        </div>

        {/* Header */}
        <header>
          {lesson.module && <div className="text-sm font-medium text-primary">{lesson.module}</div>}
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight sm:text-4xl">{lesson.title}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <GraduationCap className="size-4" aria-hidden />
              Урок {lesson.position.index} из {lesson.position.total}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-4" aria-hidden />~{lesson.minutes} мин
            </span>
            {lesson.progress.completed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-0.5 text-xs font-medium text-success">
                <CheckCircle2 className="size-3.5" aria-hidden />
                Пройден
              </span>
            ) : null}
          </div>
        </header>

        <StepsCard lesson={lesson} />

        {/* Theory */}
        <section id="theory" aria-label="Теория" className="scroll-mt-24 rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
          <Markdown className="text-[15.5px] leading-relaxed">{lesson.theory || "_Теория для этого урока пока не написана._"}</Markdown>
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t pt-5">
            {lesson.progress.read ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-success">
                <CheckCircle2 className="size-4" aria-hidden />
                Теория прочитана
              </span>
            ) : (
              <Button onClick={() => void markRead()} disabled={marking}>
                {marking ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                Я прочитал(а) теорию
              </Button>
            )}
            <Button variant="outline" onClick={() => setExplainOpen(true)} className="ml-auto">
              <Bot />
              Объяснить проще
            </Button>
          </div>
        </section>

        {lesson.quiz.length > 0 && <Quiz key={`${lesson.id}`} lesson={lesson} onFinished={afterProgress} />}

        {lesson.task && (
          <section id="practice" aria-labelledby="practice-title" className="scroll-mt-20 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-primary/12 text-primary">
                <Code2 className="size-5" />
              </div>
              <div>
                <h2 id="practice-title" className="font-display text-xl font-semibold">
                  Практика
                </h2>
                <p className="text-sm text-muted-foreground">Напишите код и отправьте решение: тесты проверят его автоматически.</p>
              </div>
              <Button variant="ghost" size="sm" asChild className="ml-auto">
                <Link href={`/problems/${lesson.task.slug}`}>Открыть на весь экран</Link>
              </Button>
            </div>
            <div className="-mx-2 overflow-hidden rounded-2xl border bg-background/50 sm:mx-0">
              <TaskWorkspace slug={lesson.task.slug} variant="embedded" onSolved={onSolved} courseSlug={lesson.course.slug} lessonSlug={lesson.slug} />
            </div>
          </section>
        )}

        {/* Prev / next */}
        <nav aria-label="Соседние уроки" className="grid gap-3 border-t pt-6 sm:grid-cols-2">
          {lesson.prev ? (
            <Link
              href={`/courses/${lesson.course.slug}/lessons/${lesson.prev.slug}`}
              className="group flex items-center gap-3 rounded-2xl border bg-card p-4 transition-colors hover:bg-accent/50"
            >
              <ArrowLeft className="size-5 text-muted-foreground transition-transform group-hover:-translate-x-0.5" aria-hidden />
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Предыдущий урок</div>
                <div className="truncate font-medium">{lesson.prev.title}</div>
              </div>
            </Link>
          ) : (
            <div />
          )}
          {lesson.next ? (
            <Link
              href={`/courses/${lesson.course.slug}/lessons/${lesson.next.slug}`}
              className={cn(
                "group flex items-center justify-end gap-3 rounded-2xl border p-4 text-right transition-colors hover:bg-accent/50",
                lesson.progress.completed ? "border-primary/30 bg-primary/5" : "bg-card",
              )}
            >
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Следующий урок</div>
                <div className="truncate font-medium">{lesson.next.title}</div>
              </div>
              <ArrowRight className="size-5 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          ) : (
            <Link
              href={`/courses/${lesson.course.slug}`}
              className="group flex items-center justify-end gap-3 rounded-2xl border bg-card p-4 text-right transition-colors hover:bg-accent/50"
            >
              <div>
                <div className="text-xs text-muted-foreground">Это последний урок</div>
                <div className="font-medium">Вернуться к курсу</div>
              </div>
              <Trophy className="size-5 text-xp" aria-hidden />
            </Link>
          )}
        </nav>
      </div>

      <Dialog open={explainOpen} onOpenChange={setExplainOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bot className="size-5 text-primary" />
              ИИ объяснит тему
            </DialogTitle>
            <DialogDescription>ИИ-преподаватель учтёт текст этого урока и ваш уровень.</DialogDescription>
          </DialogHeader>
          <AiExplain defaultTopic={lesson.title} courseSlug={lesson.course.slug} lessonSlug={lesson.slug} status={aiStatus} autoFocus />
        </DialogContent>
      </Dialog>
    </div>
  );
}
