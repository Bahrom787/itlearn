"use client";

import { BookOpen, Download, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { AdminPage } from "@/components/admin/admin-nav";
import { adminApi, deleteErrorMessage, useAdminResource } from "@/components/admin/admin-api";
import { exportCourseYaml, setCoursePublished } from "@/components/admin/course-actions";
import { formatDateTime, languageLabel, LEVEL_LABELS, SourceBadge, TableSkeleton } from "@/components/admin/shared";
import { ConfirmDialog } from "@/components/blocks/confirm-dialog";
import { CourseIcon } from "@/components/blocks/course-icon";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { PageHeader } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AdminCourse } from "@/lib/admin-types";

export default function AdminCoursesPage() {
  const router = useRouter();
  const courses = useAdminResource<AdminCourse[]>("/courses");
  const [query, setQuery] = React.useState("");
  const [toDelete, setToDelete] = React.useState<AdminCourse | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const rows = (courses.data ?? []).filter((c) => !q || c.title.toLowerCase().includes(q) || c.slug.includes(q));

  async function togglePublished(c: AdminCourse, v: boolean) {
    setBusy(c.slug);
    const res = await setCoursePublished(c, v);
    if (res) courses.mutate((list) => list.map((x) => (x.slug === c.slug ? { ...x, ...res, lesson_count: x.lesson_count } : x)));
    setBusy(null);
  }

  async function remove(c: AdminCourse) {
    try {
      await adminApi.del(`/courses/${c.slug}`);
      courses.mutate((list) => list.filter((x) => x.slug !== c.slug));
      toast.success(`Курс «${c.title}» удалён`);
    } catch (e) {
      toast.error(deleteErrorMessage(e));
      throw e;
    }
  }

  return (
    <AdminPage>
      <PageHeader
        title="Курсы и уроки"
        description="Создавайте курсы, собирайте модули и уроки, публикуйте и выгружайте в YAML."
        actions={
          <Button asChild>
            <Link href="/admin/courses/new">
              <Plus />
              Новый курс
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Название или slug" className="pl-9" aria-label="Поиск курсов" />
        </div>
      </div>

      {courses.error && !courses.data ? (
        <ErrorAlert message={courses.error} onRetry={courses.reload} />
      ) : !courses.data ? (
        <TableSkeleton rows={4} />
      ) : courses.data.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Курсов пока нет"
          description="Создайте первый курс: модули, уроки с теорией, квизом и практикой."
          action={
            <Button asChild>
              <Link href="/admin/courses/new">
                <Plus />
                Новый курс
              </Link>
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState icon={Search} title="Ничего не нашли" description={`Нет курсов по запросу «${query}».`} />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Курс</TableHead>
                <TableHead>Язык</TableHead>
                <TableHead>Уровень</TableHead>
                <TableHead className="text-right">Модули</TableHead>
                <TableHead className="text-right">Уроки</TableHead>
                <TableHead className="text-right">Порядок</TableHead>
                <TableHead>Публикация</TableHead>
                <TableHead>Источник</TableHead>
                <TableHead>Изменён</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => router.push(`/admin/courses/${c.slug}`)}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <CourseIcon icon={c.icon} color={c.color} size="sm" />
                      <div className="min-w-0">
                        <Link href={`/admin/courses/${c.slug}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                          {c.title}
                        </Link>
                        <div className="font-mono text-xs text-muted-foreground">{c.slug}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{languageLabel(c.language)}</TableCell>
                  <TableCell className="text-muted-foreground">{LEVEL_LABELS[c.level]}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.modules.length}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.lesson_count ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{c.order}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Switch checked={c.published} disabled={busy === c.slug} onCheckedChange={(v) => void togglePublished(c, v)} aria-label="Опубликован" />
                      {c.published ? "опубликован" : "черновик"}
                    </label>
                  </TableCell>
                  <TableCell>
                    <SourceBadge source={c.source} />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{formatDateTime(c.updated_at)}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label="Действия">
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link href={`/admin/courses/${c.slug}`}>
                            <Pencil />
                            Редактировать
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void exportCourseYaml(c.slug)}>
                          <Download />
                          Скачать YAML
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(c)}>
                          <Trash2 />
                          Удалить
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Удалить курс «${toDelete?.title ?? ""}»?`}
        description={
          toDelete?.source === "file"
            ? "Курс загружен из файлов контента — сервер не даст его удалить (он вернётся при следующей загрузке). Снимите его с публикации."
            : `Курс, все его уроки (${toDelete?.lesson_count ?? 0}) и задачи будут удалены вместе с прогрессом учеников. Это действие нельзя отменить.`
        }
        onConfirm={() => (toDelete ? remove(toDelete) : undefined)}
      />
    </AdminPage>
  );
}
