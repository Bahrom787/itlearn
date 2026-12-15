"use client";

import { ExternalLink, Loader2, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/blocks/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { AdminProblem } from "@/lib/admin-types";

import { adminApi, deleteErrorMessage, errorList, errorMessage } from "./admin-api";
import { ErrorsAlert, PublishedBadge, SourceBadge, useUnsavedWarning } from "./shared";
import { emptyTaskForm, hasErrors, taskFormFromContent, taskFormToProblem, validateTaskForm, type TaskForm } from "./task-form";
import { TaskEditor } from "./task-editor";

/** Standalone problem: the task editor plus slug/category/interview, publication, save and delete. */
export function ProblemEditor({
  problem,
  onSaved,
  onDeleted,
}: {
  problem?: AdminProblem;
  onSaved: (saved: AdminProblem, created: boolean) => void;
  onDeleted?: () => void;
}) {
  const init = React.useMemo(() => (problem ? taskFormFromContent(problem.problem) : emptyTaskForm("python")), [problem]);
  const [form, setForm] = React.useState<TaskForm>(init);
  const [published, setPublished] = React.useState(problem?.published ?? true);
  const [baseline, setBaseline] = React.useState(() => JSON.stringify([init, problem?.published ?? true]));
  const [showErrors, setShowErrors] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const dirty = JSON.stringify([form, published]) !== baseline;
  useUnsavedWarning(dirty);
  const errors = validateTaskForm(form, { problem: true });

  async function save() {
    setShowErrors(true);
    setServerErrors([]);
    if (hasErrors(errors)) {
      toast.error("Исправьте ошибки в задаче");
      return;
    }
    setSaving(true);
    try {
      const body = { problem: taskFormToProblem(form), published };
      const res = problem ? await adminApi.put<AdminProblem>(`/problems/${problem.slug}`, body) : await adminApi.post<AdminProblem>("/problems", body);
      const next = taskFormFromContent(res.problem);
      setForm(next);
      setPublished(res.published);
      setBaseline(JSON.stringify([next, res.published]));
      setShowErrors(false);
      toast.success(problem ? "Задача сохранена" : "Задача создана");
      onSaved(res, !problem);
    } catch (e) {
      const list = errorList(e);
      setServerErrors(list.length ? list : [errorMessage(e)]);
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!problem) return;
    try {
      await adminApi.del(`/problems/${problem.slug}`);
      setBaseline(JSON.stringify([form, published]));
      toast.success("Задача удалена");
      onDeleted?.();
    } catch (e) {
      toast.error(deleteErrorMessage(e));
      throw e;
    }
  }

  return (
    <div className="space-y-5">
      <div className="sticky top-16 z-20 -mx-4 flex flex-wrap items-center gap-2 border-b bg-background/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate font-display text-xl font-semibold tracking-tight">{form.title.trim() || (problem ? "Задача" : "Новая задача")}</h1>
          {problem && <SourceBadge source={problem.source} />}
          <PublishedBadge published={published} />
          {dirty && (
            <Badge variant="warning" className="font-normal">
              не сохранено
            </Badge>
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm">
            <Switch checked={published} onCheckedChange={setPublished} />
            Опубликована
          </label>
          {problem && (
            <Button variant="outline" asChild>
              <Link href={`/problems/${problem.slug}`} target="_blank">
                <ExternalLink />
                На сайте
              </Link>
            </Button>
          )}
          {problem && (
            <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleteOpen(true)}>
              <Trash2 />
              Удалить
            </Button>
          )}
          <Button onClick={() => void save()} disabled={saving || (!dirty && !!problem)}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />}
            {problem ? "Сохранить" : "Создать задачу"}
          </Button>
        </div>
      </div>

      <ErrorsAlert title="Сервер не принял задачу" errors={serverErrors} />
      <TaskEditor value={form} onChange={setForm} variant="problem" modelKey={`problem-${problem?.id ?? "new"}`} errors={showErrors ? errors : undefined} />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Удалить задачу?"
        description={
          problem?.source === "file"
            ? "Задача загружена из файлов контента — сервер не даст её удалить. Снимите её с публикации, если она не нужна."
            : `Задача «${problem?.title}» будет удалена вместе с решениями учеников. Это действие нельзя отменить.`
        }
        onConfirm={remove}
      />
    </div>
  );
}
