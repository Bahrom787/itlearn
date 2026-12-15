"use client";

import { ArrowDown, ArrowUp, Loader2, Plus, Save, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { CourseIcon } from "@/components/blocks/course-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AdminCourse, AdminLessonRow, CourseInput, CourseLanguage, ReorderItem } from "@/lib/admin-types";
import type { SkillLevel } from "@/lib/types";
import { plural } from "@/lib/utils";

import { adminApi, errorList, errorMessage } from "./admin-api";
import { MarkdownEditor } from "./markdown-editor";
import { COURSE_LANGUAGES, ErrorsAlert, Field, languageLabel, LEVEL_LABELS, moveItem, NumberInput, SLUG_RE, slugify, StringListEditor, TagInput, useUnsavedWarning } from "./shared";

const ICONS = ["python", "javascript", "typescript", "react", "html", "css", "sql", "git", "algorithms", "book"];

type ModuleRow = { key: string; title: string; description: string; /** index in the saved course, null for new modules */ orig: number | null };

type CourseFormState = Omit<CourseInput, "modules" | "order"> & { order: number | null; modules: ModuleRow[]; slugTouched: boolean };

let keySeq = 0;
const newKey = () => `m${++keySeq}`;

function initial(c?: AdminCourse): CourseFormState {
  return {
    slug: c?.slug ?? "",
    slugTouched: Boolean(c),
    title: c?.title ?? "",
    short: c?.short ?? "",
    description: c?.description ?? "",
    language: c?.language ?? "python",
    level: c?.level ?? "beginner",
    color: c?.color ?? "#6366f1",
    icon: c?.icon ?? "python",
    order: c?.order ?? 100,
    prerequisites: c?.prerequisites ?? [],
    tags: c?.tags ?? [],
    outcomes: c?.outcomes ?? [],
    published: c?.published ?? false,
    modules: (c?.modules?.length ? c.modules : [{ title: "Модуль 1", description: "" }]).map((m, i) => ({
      key: newKey(),
      title: m.title,
      description: m.description ?? "",
      orig: c ? i : null,
    })),
  };
}

type Errors = Partial<Record<"slug" | "title" | "short" | "color" | "order" | "modules", string>>;

function validate(f: CourseFormState): Errors {
  const e: Errors = {};
  if (!f.slug) e.slug = "Укажите slug";
  else if (!SLUG_RE.test(f.slug)) e.slug = "Только латиница в нижнем регистре, цифры и дефисы";
  if (f.title.trim().length < 2) e.title = "Название — от 2 символов";
  else if (f.title.length > 120) e.title = "Название — до 120 символов";
  if (f.short.trim().length < 5) e.short = "Краткое описание — от 5 символов";
  else if (f.short.length > 300) e.short = "Краткое описание — до 300 символов";
  if (!/^#[0-9a-fA-F]{6}$/.test(f.color)) e.color = "Цвет в формате #RRGGBB";
  if (f.order === null) e.order = "Укажите порядок";
  if (!f.modules.length) e.modules = "Нужен хотя бы один модуль";
  else if (f.modules.some((m) => m.title.trim().length < 2)) e.modules = "Название модуля — от 2 символов";
  return e;
}

function toInput(f: CourseFormState): CourseInput {
  return {
    slug: f.slug,
    title: f.title.trim(),
    short: f.short.trim(),
    description: f.description,
    language: f.language,
    level: f.level,
    color: f.color,
    icon: f.icon,
    order: f.order ?? 100,
    prerequisites: f.prerequisites,
    tags: f.tags,
    outcomes: f.outcomes.map((o) => o.trim()).filter(Boolean),
    modules: f.modules.map((m) => ({ title: m.title.trim(), description: m.description.trim() })),
    published: f.published,
  };
}

/**
 * Course meta + modules editor. Creates (POST) or updates (PUT) the course; when modules were
 * reordered or removed, moves lessons to their modules' new indices (POST …/reorder).
 */
export function CourseForm({
  course,
  lessons = [],
  allCourses = [],
  onSaved,
}: {
  course?: AdminCourse;
  lessons?: AdminLessonRow[];
  allCourses?: { slug: string; title: string }[];
  onSaved: (course: AdminCourse) => void;
}) {
  const [form, setForm] = React.useState<CourseFormState>(() => initial(course));
  const [baseline, setBaseline] = React.useState(() => JSON.stringify(toInput(initial(course))));
  const [showErrors, setShowErrors] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);
  const dirty = JSON.stringify(toInput(form)) !== baseline;
  useUnsavedWarning(dirty);

  const errors = validate(form);
  const shown = showErrors ? errors : {};
  const set = <K extends keyof CourseFormState>(k: K, v: CourseFormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const lessonCount = (orig: number | null) => (orig === null ? 0 : lessons.filter((l) => l.module_index === orig).length);
  const setModule = (i: number, patch: Partial<ModuleRow>) => set("modules", form.modules.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  async function submit() {
    setShowErrors(true);
    setServerErrors([]);
    if (Object.values(errors).some(Boolean)) {
      toast.error("Исправьте ошибки в форме");
      return;
    }
    setSaving(true);
    try {
      const body = toInput(form);
      let saved: AdminCourse;
      if (course) {
        saved = await adminApi.put<AdminCourse>(`/courses/${course.slug}`, body);
        // Lessons keep module_index: remap them when modules moved or were removed.
        const map = new Map<number, number>();
        form.modules.forEach((m, i) => m.orig !== null && map.set(m.orig, i));
        const moved: ReorderItem[] = lessons.map((l) => ({ id: l.id, module_index: map.get(l.module_index) ?? l.module_index, order: l.order }));
        if (moved.some((m, i) => m.module_index !== lessons[i].module_index)) {
          await adminApi.post(`/courses/${saved.slug}/reorder`, { lessons: moved });
        }
      } else {
        saved = await adminApi.post<AdminCourse>("/courses", body);
      }
      const next = initial(saved);
      setForm(next);
      setBaseline(JSON.stringify(toInput(next)));
      setShowErrors(false);
      toast.success(course ? "Курс сохранён" : "Курс создан");
      onSaved(saved);
    } catch (e) {
      const list = errorList(e);
      setServerErrors(list.length ? list : [errorMessage(e)]);
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const others = allCourses.filter((c) => c.slug !== course?.slug);

  return (
    <div className="space-y-5">
      <ErrorsAlert title="Сервер не принял курс" errors={serverErrors} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader>
            <CardTitle>Основное</CardTitle>
            <CardDescription>Как курс выглядит в каталоге</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Название" error={shown.title} className="sm:col-span-2">
              <Input
                value={form.title}
                placeholder="Python с нуля"
                aria-invalid={!!shown.title || undefined}
                onChange={(e) => {
                  const title = e.target.value;
                  setForm((f) => ({ ...f, title, slug: f.slugTouched ? f.slug : slugify(title) }));
                }}
              />
            </Field>
            <Field label="Slug" error={shown.slug} hint={course ? "Смена slug меняет адрес курса" : "Адрес: /courses/<slug>"}>
              <Input
                value={form.slug}
                className="font-mono"
                placeholder="python-basics"
                aria-invalid={!!shown.slug || undefined}
                onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value.toLowerCase(), slugTouched: true }))}
              />
            </Field>
            <Field label="Порядок в каталоге" error={shown.order} hint="Меньше — выше">
              <NumberInput value={form.order} onChange={(v) => set("order", v)} invalid={!!shown.order} />
            </Field>
            <Field label="Кратко" error={shown.short} hint={`${form.short.length}/300`} className="sm:col-span-2">
              <Textarea value={form.short} onChange={(e) => set("short", e.target.value)} className="min-h-16" placeholder="Переменные, условия, циклы, функции и коллекции" />
            </Field>
            <Field label="Язык">
              <Select value={form.language} onValueChange={(v) => set("language", v as CourseLanguage)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COURSE_LANGUAGES.map((l) => (
                    <SelectItem key={l} value={l}>
                      {languageLabel(l)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Уровень">
              <Select value={form.level} onValueChange={(v) => set("level", v as SkillLevel)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(LEVEL_LABELS) as SkillLevel[]).map((l) => (
                    <SelectItem key={l} value={l}>
                      {LEVEL_LABELS[l]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Иконка">
              <Select value={form.icon} onValueChange={(v) => set("icon", v)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...new Set([...ICONS, form.icon])].map((i) => (
                    <SelectItem key={i} value={i}>
                      <CourseIcon icon={i} color={form.color} size="sm" className="size-5 rounded-md [&_svg]:size-3" />
                      {i}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Цвет" error={shown.color}>
              <div className="flex gap-2">
                <input
                  type="color"
                  aria-label="Выбрать цвет"
                  value={/^#[0-9a-fA-F]{6}$/.test(form.color) ? form.color : "#6366f1"}
                  onChange={(e) => set("color", e.target.value)}
                  className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border bg-card p-1"
                />
                <Input value={form.color} onChange={(e) => set("color", e.target.value)} className="font-mono" aria-invalid={!!shown.color || undefined} />
              </div>
            </Field>
            <Field label="Теги" className="sm:col-span-2">
              <TagInput value={form.tags} onChange={(v) => set("tags", v)} />
            </Field>
            <Field label="Пререквизиты — slug курсов, которые стоит пройти раньше" className="sm:col-span-2">
              <TagInput value={form.prerequisites} onChange={(v) => set("prerequisites", v)} suggestions={others.map((c) => c.slug)} placeholder="Например: python-basics" />
            </Field>
            <Field label="Описание (markdown)" className="sm:col-span-2">
              <MarkdownEditor value={form.description} onChange={(v) => set("description", v)} codeLanguage={form.language === "algorithms" ? "python" : form.language} minHeight={200} />
            </Field>
            <Field label="Чему научитесь" className="sm:col-span-2">
              <StringListEditor value={form.outcomes} onChange={(v) => set("outcomes", v)} placeholder="Писать функции и разбивать задачу на шаги" addLabel="Результат" />
            </Field>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Предпросмотр</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-start gap-3 rounded-xl border bg-background/50 p-3.5">
                <CourseIcon icon={form.icon} color={form.color} />
                <div className="min-w-0">
                  <div className="font-display font-semibold">{form.title || "Название курса"}</div>
                  <div className="line-clamp-2 text-sm text-muted-foreground">{form.short || "Краткое описание"}</div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <Badge variant="secondary">{languageLabel(form.language)}</Badge>
                    <Badge variant="outline">{LEVEL_LABELS[form.level]}</Badge>
                  </div>
                </div>
              </div>
              <label className="mt-4 flex items-center gap-3 text-sm">
                <Switch checked={form.published} onCheckedChange={(v) => set("published", v)} />
                Опубликован в каталоге
              </label>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Модули</CardTitle>
              <CardDescription>Порядок и названия разделов курса</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {form.modules.map((m, i) => {
                const n = lessonCount(m.orig);
                return (
                  <div key={m.key} className="space-y-2 rounded-xl border bg-background/50 p-3">
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 text-xs font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                      <Input value={m.title} onChange={(e) => setModule(i, { title: e.target.value })} placeholder="Название модуля" className="h-8" />
                      <Button type="button" variant="ghost" size="icon-sm" aria-label="Выше" disabled={i === 0} onClick={() => set("modules", moveItem(form.modules, i, i - 1))}>
                        <ArrowUp />
                      </Button>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label="Ниже" disabled={i === form.modules.length - 1} onClick={() => set("modules", moveItem(form.modules, i, i + 1))}>
                        <ArrowDown />
                      </Button>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Удалить модуль"
                              disabled={n > 0 || form.modules.length === 1}
                              onClick={() => set("modules", form.modules.filter((_, j) => j !== i))}
                            >
                              <Trash2 />
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>{n > 0 ? "Сначала перенесите уроки в другой модуль" : form.modules.length === 1 ? "Нужен хотя бы один модуль" : "Удалить модуль"}</TooltipContent>
                      </Tooltip>
                    </div>
                    <Textarea value={m.description} onChange={(e) => setModule(i, { description: e.target.value })} placeholder="Описание (необязательно)" className="min-h-12 text-xs" />
                    <div className="text-xs text-muted-foreground">
                      {n} {plural(n, ["урок", "урока", "уроков"])}
                    </div>
                  </div>
                );
              })}
              {shown.modules && <p className="text-xs text-destructive">{shown.modules}</p>}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => set("modules", [...form.modules, { key: newKey(), title: `Модуль ${form.modules.length + 1}`, description: "", orig: null }])}
              >
                <Plus />
                Модуль
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-end gap-3 border-t bg-background/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        {dirty && <span className="text-sm text-muted-foreground">Есть несохранённые изменения</span>}
        <Button onClick={() => void submit()} disabled={saving || (!!course && !dirty)}>
          {saving ? <Loader2 className="animate-spin" /> : <Save />}
          {course ? "Сохранить курс" : "Создать курс"}
        </Button>
      </div>
    </div>
  );
}
