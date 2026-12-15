"use client";

import { BookOpenText, Code2, ListChecks, Loader2, Save, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/blocks/confirm-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AdminCourse, AdminLesson, DraftLessonResponse, LessonInput, QuizQuestion } from "@/lib/admin-types";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";

import { adminApi, deleteErrorMessage, errorList, errorMessage } from "./admin-api";
import { AIDraftDialog } from "./ai-draft-dialog";
import { MarkdownEditor } from "./markdown-editor";
import { QuizBuilder, validateQuiz } from "./quiz-builder";
import { ErrorsAlert, Field, LANGUAGES, NumberInput, PublishedBadge, SLUG_RE, slugify, SourceBadge, useUnsavedWarning } from "./shared";
import { emptyTaskForm, hasErrors, taskFormFromContent, taskFormToContent, validateTaskForm, type TaskForm } from "./task-form";
import { TaskEditor } from "./task-editor";

type LessonForm = {
  slug: string;
  slugTouched: boolean;
  title: string;
  minutes: number | null;
  xp: number | null;
  theory: string;
  quiz: QuizQuestion[];
  hasTask: boolean;
  task: TaskForm;
  module_index: number;
  published: boolean;
};

type LessonErrors = Partial<Record<"slug" | "title" | "minutes" | "xp" | "theory" | "quiz", string>>;

function courseLanguage(course: AdminCourse): Language {
  return (LANGUAGES as string[]).includes(course.language) ? (course.language as Language) : "python";
}

function formFromLesson(course: AdminCourse, l: AdminLesson | undefined, moduleIndex: number): LessonForm {
  const lang = courseLanguage(course);
  if (!l) {
    return {
      slug: "",
      slugTouched: false,
      title: "",
      minutes: 10,
      xp: 10,
      theory: "",
      quiz: [],
      hasTask: false,
      task: emptyTaskForm(lang),
      module_index: moduleIndex,
      published: true,
    };
  }
  const c = l.lesson;
  return {
    slug: c.slug,
    slugTouched: true,
    title: c.title,
    minutes: c.minutes,
    xp: c.xp,
    theory: c.theory,
    quiz: (c.quiz ?? []).map((q) => ({ question: q.question, options: [...q.options], answer: q.answer, explanation: q.explanation ?? "" })),
    hasTask: Boolean(c.task),
    task: c.task ? taskFormFromContent(c.task) : emptyTaskForm(lang),
    module_index: l.module_index,
    published: l.published,
  };
}

function validateLesson(f: LessonForm): { lesson: LessonErrors; quiz: Record<number, string> } {
  const e: LessonErrors = {};
  if (!f.slug) e.slug = "Укажите slug";
  else if (!SLUG_RE.test(f.slug)) e.slug = "Только латиница в нижнем регистре, цифры и дефисы";
  if (f.title.trim().length < 2) e.title = "Название — от 2 символов";
  else if (f.title.length > 200) e.title = "Название — до 200 символов";
  if (f.minutes === null || f.minutes < 1 || f.minutes > 240) e.minutes = "От 1 до 240";
  if (f.xp === null || f.xp < 0 || f.xp > 200) e.xp = "От 0 до 200";
  if (f.theory.trim().length < 20) e.theory = "Теория — от 20 символов";
  const quiz = validateQuiz(f.quiz);
  if (Object.keys(quiz).length) e.quiz = "Исправьте вопросы квиза";
  return { lesson: e, quiz };
}

function toInput(f: LessonForm, existing?: AdminLesson): LessonInput {
  return {
    lesson: {
      slug: f.slug,
      title: f.title.trim(),
      minutes: f.minutes ?? 10,
      xp: f.xp ?? 10,
      theory: f.theory,
      quiz: f.quiz.map((q) => ({ question: q.question.trim(), options: q.options.map((o) => o.trim()), answer: q.answer, explanation: q.explanation.trim() })),
      ...(f.hasTask ? { task: taskFormToContent(f.task) } : {}),
    },
    module_index: f.module_index,
    order: existing && existing.module_index === f.module_index ? existing.order : null,
    published: f.published,
  };
}

/** Full lesson form: meta, theory (markdown with live preview), quiz builder, practice task, AI draft. */
export function LessonEditor({
  course,
  lesson,
  defaultModule = 0,
  onSaved,
  onDeleted,
}: {
  course: AdminCourse;
  lesson?: AdminLesson;
  defaultModule?: number;
  onSaved: (saved: AdminLesson, created: boolean) => void;
  onDeleted?: () => void;
}) {
  const [form, setForm] = React.useState<LessonForm>(() => formFromLesson(course, lesson, defaultModule));
  const [saved, setSaved] = React.useState(() => JSON.stringify(formFromLesson(course, lesson, defaultModule)));
  const [showErrors, setShowErrors] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<string[]>([]);
  const [draftNotice, setDraftNotice] = React.useState<string[] | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [tab, setTab] = React.useState("theory");
  const [aiOpen, setAIOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const dirty = JSON.stringify(form) !== saved;
  useUnsavedWarning(dirty);
  const set = <K extends keyof LessonForm>(k: K, v: LessonForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const v = validateLesson(form);
  const taskErrors = form.hasTask ? validateTaskForm(form.task) : {};
  const shown = showErrors ? v.lesson : {};
  const modules = course.modules.length ? course.modules : [{ title: "Модуль 1", description: "" }];

  function onTitle(title: string) {
    setForm((f) => ({ ...f, title, slug: f.slugTouched ? f.slug : slugify(title) }));
  }

  async function save() {
    setShowErrors(true);
    setServerErrors([]);
    const lessonErrs = Object.values(v.lesson).filter(Boolean) as string[];
    const taskErrs = Object.values(taskErrors).filter(Boolean) as string[];
    if (lessonErrs.length || taskErrs.length) {
      if (v.lesson.theory) setTab("theory");
      else if (v.lesson.quiz) setTab("quiz");
      else if (taskErrs.length) setTab("task");
      toast.error("Исправьте ошибки в форме");
      return;
    }
    setSaving(true);
    try {
      const body = toInput(form, lesson);
      const res = lesson ? await adminApi.put<AdminLesson>(`/lessons/${lesson.id}`, body) : await adminApi.post<AdminLesson>(`/courses/${course.slug}/lessons`, body);
      const next = formFromLesson(course, res, res.module_index);
      setForm(next);
      setSaved(JSON.stringify(next));
      setShowErrors(false);
      setDraftNotice(null);
      toast.success(lesson ? "Урок сохранён" : "Урок создан");
      onSaved(res, !lesson);
    } catch (e) {
      const list = errorList(e);
      setServerErrors(list.length ? list : [errorMessage(e)]);
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function applyDraft(res: DraftLessonResponse) {
    const d = res.draft;
    setForm((f) => ({
      ...f,
      slug: typeof d.slug === "string" && d.slug ? d.slug : f.slug,
      slugTouched: Boolean(d.slug) || f.slugTouched,
      title: d.title ?? f.title,
      minutes: typeof d.minutes === "number" ? d.minutes : f.minutes,
      theory: d.theory ?? f.theory,
      quiz: Array.isArray(d.quiz)
        ? d.quiz.map((q) => ({
            question: String(q?.question ?? ""),
            options: Array.isArray(q?.options) ? q.options.map(String) : ["", ""],
            answer: typeof q?.answer === "number" ? q.answer : 0,
            explanation: String(q?.explanation ?? ""),
          }))
        : f.quiz,
      hasTask: Boolean(d.task),
      task: d.task ? taskFormFromContent(d.task) : f.task,
    }));
    setDraftNotice(res.valid ? [] : res.errors);
    setShowErrors(true);
    setTab("theory");
    toast.success("Черновик от ИИ загружен в форму — проверьте его перед сохранением");
  }

  async function remove() {
    if (!lesson) return;
    try {
      await adminApi.del(`/lessons/${lesson.id}`);
      setSaved(JSON.stringify(form));
      toast.success("Урок удалён");
      onDeleted?.();
    } catch (e) {
      toast.error(deleteErrorMessage(e));
      throw e;
    }
  }

  const hasContent = Boolean(form.theory.trim() || form.title.trim());

  return (
    <div className="space-y-5">
      {/* action bar */}
      <div className="sticky top-16 z-20 -mx-4 flex flex-wrap items-center gap-2 border-b bg-background/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate font-display text-xl font-semibold tracking-tight">{form.title.trim() || (lesson ? "Урок" : "Новый урок")}</h1>
          {lesson && <SourceBadge source={lesson.source} />}
          <PublishedBadge published={form.published} />
          {dirty && (
            <Badge variant="warning" className="font-normal">
              не сохранено
            </Badge>
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setAIOpen(true)}>
            <Sparkles />
            Черновик от ИИ
          </Button>
          {lesson && (
            <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleteOpen(true)}>
              <Trash2 />
              Удалить
            </Button>
          )}
          <Button onClick={() => void save()} disabled={saving || (!dirty && !!lesson)}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />}
            {lesson ? "Сохранить" : "Создать урок"}
          </Button>
        </div>
      </div>

      {draftNotice && draftNotice.length > 0 && (
        <Alert>
          <TriangleAlert />
          <AlertTitle>Черновик ИИ не прошёл проверку схемы</AlertTitle>
          <AlertDescription>
            <p>Исправьте эти места перед сохранением:</p>
            <ul className="mt-1 list-disc pl-4">
              {draftNotice.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      <ErrorsAlert title="Сервер не принял урок" errors={serverErrors} />

      {/* meta */}
      <div className="grid gap-4 rounded-2xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-12">
        <Field label="Название урока" error={shown.title} className="sm:col-span-2 lg:col-span-5">
          <Input value={form.title} onChange={(e) => onTitle(e.target.value)} placeholder="Переменные и типы" aria-invalid={!!shown.title || undefined} />
        </Field>
        <Field label="Slug" error={shown.slug} hint={form.hasTask ? `Задача: ${course.slug}-${form.slug || "…"}` : "Часть адреса урока"} className="lg:col-span-3">
          <Input
            value={form.slug}
            className="font-mono"
            placeholder="variables"
            aria-invalid={!!shown.slug || undefined}
            onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value.toLowerCase(), slugTouched: true }))}
          />
        </Field>
        <Field label="Минут" error={shown.minutes} className="lg:col-span-1">
          <NumberInput value={form.minutes} onChange={(x) => set("minutes", x)} min={1} max={240} invalid={!!shown.minutes} />
        </Field>
        <Field label="XP за урок" error={shown.xp} className="lg:col-span-1">
          <NumberInput value={form.xp} onChange={(x) => set("xp", x)} min={0} max={200} invalid={!!shown.xp} />
        </Field>
        <Field label="Модуль" className="lg:col-span-2">
          <Select value={String(form.module_index)} onValueChange={(x) => set("module_index", Number(x))}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {modules.map((m, i) => (
                <SelectItem key={i} value={String(i)}>
                  {i + 1}. {m.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <label className="flex items-center gap-3 text-sm sm:col-span-2 lg:col-span-12">
          <Switch checked={form.published} onCheckedChange={(x) => set("published", x)} />
          Опубликован — виден ученикам
        </label>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="theory">
            <BookOpenText />
            Теория
            {shown.theory && <span className="size-1.5 rounded-full bg-destructive" />}
          </TabsTrigger>
          <TabsTrigger value="quiz">
            <ListChecks />
            Квиз
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px] tabular-nums">
              {form.quiz.length}
            </Badge>
            {shown.quiz && <span className="size-1.5 rounded-full bg-destructive" />}
          </TabsTrigger>
          <TabsTrigger value="task">
            <Code2 />
            Практика
            {form.hasTask && <span className={cn("size-1.5 rounded-full", showErrors && hasErrors(taskErrors) ? "bg-destructive" : "bg-success")} />}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="theory" className="space-y-2">
          <MarkdownEditor
            value={form.theory}
            onChange={(x) => set("theory", x)}
            codeLanguage={courseLanguage(course)}
            minHeight={520}
            invalid={!!shown.theory}
            placeholder={"## Идея\n\nКороткое объяснение и аналогия.\n\n## Синтаксис\n\n```python\nx = 10\n```\n\n## Типичные ошибки\n\n- …"}
          />
          {shown.theory && <p className="text-xs text-destructive">{shown.theory}</p>}
        </TabsContent>

        <TabsContent value="quiz">
          <QuizBuilder value={form.quiz} onChange={(q) => set("quiz", q)} errors={showErrors ? v.quiz : undefined} />
        </TabsContent>

        <TabsContent value="task" forceMount className="space-y-4 data-[state=inactive]:hidden">
          <label className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
            <Switch checked={form.hasTask} onCheckedChange={(x) => set("hasTask", x)} />
            <span>
              <span className="font-medium">Практическая задача в уроке</span>
              <span className="block text-xs text-muted-foreground">
                {form.hasTask ? "Ученик решает её после теории." : lesson?.lesson.task ? "При сохранении задача урока будет удалена вместе с попытками учеников." : "Без задачи урок состоит из теории и квиза."}
              </span>
            </span>
          </label>
          {form.hasTask && (
            <TaskEditor value={form.task} onChange={(t) => set("task", t)} modelKey={`lesson-${lesson?.id ?? "new"}`} errors={showErrors ? taskErrors : undefined} />
          )}
        </TabsContent>
      </Tabs>

      {aiOpen && (
        <AIDraftDialog
        open={aiOpen}
        onOpenChange={setAIOpen}
        defaultLanguage={courseLanguage(course)}
        defaultLevel={course.level}
        defaultTopic={form.title}
        replacing={hasContent}
        onDraft={applyDraft}
      />
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Удалить урок?"
        description={
          lesson?.source === "file"
            ? "Урок загружен из файлов контента — сервер не даст его удалить. Снимите его с публикации, если он не нужен."
            : `Урок «${lesson?.lesson.title}» и его задача будут удалены вместе с прогрессом учеников. Это действие нельзя отменить.`
        }
        onConfirm={remove}
      />
    </div>
  );
}
