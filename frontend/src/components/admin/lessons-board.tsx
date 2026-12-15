"use client";

import { ArrowDown, ArrowUp, BookOpen, Code2, GripVertical, ListChecks, Loader2, Plus, Save, Undo2 } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/blocks/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AdminCourse, AdminLessonRow, ReorderItem } from "@/lib/admin-types";
import { cn, plural } from "@/lib/utils";

import { adminApi, errorMessage } from "./admin-api";
import { moveItem, SourceBadge, useUnsavedWarning } from "./shared";

type Groups = AdminLessonRow[][];

function group(course: AdminCourse): Groups {
  const lessons = course.lessons ?? [];
  const n = Math.max(course.modules.length, ...lessons.map((l) => l.module_index + 1), 1);
  const groups: Groups = Array.from({ length: n }, () => []);
  for (const l of [...lessons].sort((a, b) => a.module_index - b.module_index || a.order - b.order)) groups[l.module_index].push(l);
  return groups;
}

function layout(groups: Groups): ReorderItem[] {
  return groups.flatMap((g, mi) => g.map((l, i) => ({ id: l.id, module_index: mi, order: i })));
}

function LessonItem({
  lesson,
  slug,
  index,
  count,
  moduleIndex,
  modules,
  onMove,
  onMoveModule,
}: {
  lesson: AdminLessonRow;
  slug: string;
  index: number;
  count: number;
  moduleIndex: number;
  modules: string[];
  onMove: (to: number) => void;
  onMoveModule: (to: number) => void;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={lesson}
      dragListener={false}
      dragControls={controls}
      className="relative flex items-center gap-2 rounded-xl border bg-card px-2 py-2 shadow-xs"
      whileDrag={{ scale: 1.01, boxShadow: "0 8px 24px rgb(0 0 0 / 0.25)", zIndex: 10 }}
    >
      <button
        type="button"
        aria-label="Перетащить"
        className="cursor-grab touch-none rounded-md p-1 text-muted-foreground hover:bg-accent active:cursor-grabbing"
        onPointerDown={(e) => controls.start(e)}
      >
        <GripVertical className="size-4" />
      </button>
      <span className="w-6 text-center text-xs tabular-nums text-muted-foreground">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <Link href={`/admin/courses/${slug}/lessons/${lesson.id}`} className="font-medium hover:underline">
          {lesson.title}
        </Link>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="font-mono">{lesson.slug}</span>
          {lesson.quiz > 0 && (
            <span className="flex items-center gap-0.5">
              <ListChecks className="size-3" />
              {lesson.quiz} {plural(lesson.quiz, ["вопрос", "вопроса", "вопросов"])}
            </span>
          )}
          {lesson.has_task && (
            <span className="flex items-center gap-0.5">
              <Code2 className="size-3" />
              задача
            </span>
          )}
        </div>
      </div>
      <div className="hidden items-center gap-1.5 sm:flex">
        {!lesson.published && <Badge variant="secondary">черновик</Badge>}
        <SourceBadge source={lesson.source} />
      </div>
      {modules.length > 1 && (
        <Select value={String(moduleIndex)} onValueChange={(v) => onMoveModule(Number(v))}>
          <SelectTrigger className="h-8 w-36 text-xs" aria-label="Модуль">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {modules.map((m, i) => (
              <SelectItem key={i} value={String(i)}>
                {i + 1}. {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Выше" disabled={index === 0} onClick={() => onMove(index - 1)}>
        <ArrowUp />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Ниже" disabled={index === count - 1} onClick={() => onMove(index + 1)}>
        <ArrowDown />
      </Button>
    </Reorder.Item>
  );
}

/** Lessons grouped by module: drag or arrows to reorder, move between modules, then save (POST …/reorder). */
export function LessonsBoard({ course, onChanged }: { course: AdminCourse; onChanged: () => void }) {
  const [groups, setGroups] = React.useState<Groups>(() => group(course));
  const [saving, setSaving] = React.useState(false);
  const original = React.useMemo(() => JSON.stringify(layout(group(course))), [course]);
  const dirty = JSON.stringify(layout(groups)) !== original;
  useUnsavedWarning(dirty);

  const moduleNames = groups.map((_, i) => course.modules[i]?.title ?? `Модуль ${i + 1}`);
  const total = groups.reduce((n, g) => n + g.length, 0);

  async function save() {
    setSaving(true);
    try {
      await adminApi.post(`/courses/${course.slug}/reorder`, { lessons: layout(groups) });
      toast.success("Порядок уроков сохранён");
      onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function moveToModule(from: number, lesson: AdminLessonRow, to: number) {
    setGroups((gs) => gs.map((g, i) => (i === from ? g.filter((l) => l.id !== lesson.id) : i === to ? [...g, lesson] : g)));
  }

  return (
    <div className="space-y-4">
      <div
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2.5 text-sm transition-colors",
          dirty ? "border-primary/40 bg-primary/5" : "bg-card",
        )}
      >
        <span className="text-muted-foreground">
          {total} {plural(total, ["урок", "урока", "уроков"])} в {groups.length} {plural(groups.length, ["модуле", "модулях", "модулях"])}. Перетаскивайте за ручку или
          используйте стрелки.
        </span>
        {dirty && (
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setGroups(group(course))} disabled={saving}>
              <Undo2 />
              Отменить
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Save />}
              Сохранить порядок
            </Button>
          </div>
        )}
      </div>

      {groups.map((g, mi) => (
        <section key={mi} className="rounded-2xl border bg-muted/20 p-3">
          <header className="mb-2.5 flex flex-wrap items-center gap-2 px-1">
            <span className="grid size-6 place-items-center rounded-md bg-primary/15 text-xs font-semibold text-primary">{mi + 1}</span>
            <h3 className="font-display font-semibold">{moduleNames[mi]}</h3>
            {!course.modules[mi] && <Badge variant="warning">нет в списке модулей</Badge>}
            <span className="text-xs text-muted-foreground">
              {g.length} {plural(g.length, ["урок", "урока", "уроков"])}
            </span>
            <Button asChild variant="ghost" size="sm" className="ml-auto">
              <Link href={`/admin/courses/${course.slug}/lessons/new?module=${mi}`}>
                <Plus />
                Урок
              </Link>
            </Button>
          </header>
          {g.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">В модуле пока нет уроков</p>
          ) : (
            <Reorder.Group axis="y" values={g} onReorder={(next) => setGroups((gs) => gs.map((x, i) => (i === mi ? next : x)))} className="space-y-1.5">
              {g.map((l, i) => (
                <LessonItem
                  key={l.id}
                  lesson={l}
                  slug={course.slug}
                  index={i}
                  count={g.length}
                  moduleIndex={mi}
                  modules={moduleNames}
                  onMove={(to) => setGroups((gs) => gs.map((x, j) => (j === mi ? moveItem(x, i, to) : x)))}
                  onMoveModule={(to) => moveToModule(mi, l, to)}
                />
              ))}
            </Reorder.Group>
          )}
        </section>
      ))}

      {total === 0 && (
        <EmptyState
          icon={BookOpen}
          title="В курсе ещё нет уроков"
          description="Напишите урок вручную или попросите ИИ подготовить черновик."
          action={
            <Button asChild>
              <Link href={`/admin/courses/${course.slug}/lessons/new`}>
                <Plus />
                Первый урок
              </Link>
            </Button>
          }
        />
      )}
    </div>
  );
}
