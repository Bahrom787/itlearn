"use client";

import { BookOpen, Download, ExternalLink, Plus, Settings2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { AdminPage, Crumbs } from "@/components/admin/admin-nav";
import { adminApi, deleteErrorMessage, useAdminResource } from "@/components/admin/admin-api";
import { exportCourseYaml, setCoursePublished } from "@/components/admin/course-actions";
import { CourseForm } from "@/components/admin/course-form";
import { LessonsBoard } from "@/components/admin/lessons-board";
import { languageLabel, LEVEL_LABELS, PublishedBadge, SourceBadge } from "@/components/admin/shared";
import { ConfirmDialog } from "@/components/blocks/confirm-dialog";
import { CourseIcon } from "@/components/blocks/course-icon";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AdminCourse } from "@/lib/admin-types";

export default function AdminCoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = React.use(params);
  const router = useRouter();
  const course = useAdminResource<AdminCourse>(`/courses/${slug}`);
  const all = useAdminResource<AdminCourse[]>("/courses");
  const [tab, setTab] = React.useState("lessons");
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);
  const c = course.data;

  async function togglePublished(v: boolean) {
    if (!c) return;
    setPublishing(true);
    const res = await setCoursePublished(c, v);
    if (res) course.mutate((x) => ({ ...x, ...res, lessons: x.lessons }));
    setPublishing(false);
  }

  async function remove() {
    if (!c) return;
    try {
      await adminApi.del(`/courses/${c.slug}`);
      toast.success(`Курс «${c.title}» удалён`);
      router.push("/admin/courses");
    } catch (e) {
      toast.error(deleteErrorMessage(e));
      throw e;
    }
  }

  if (course.error && !c) {
    return (
      <AdminPage>
        <Crumbs items={[{ label: "Курсы", href: "/admin/courses" }, { label: slug }]} />
        {course.status === 404 ? (
          <EmptyState
            icon={BookOpen}
            title="Курс не найден"
            description={`Курса со slug «${slug}» нет. Возможно, его удалили или переименовали.`}
            action={
              <Button asChild variant="outline">
                <Link href="/admin/courses">К списку курсов</Link>
              </Button>
            }
          />
        ) : (
          <ErrorAlert message={course.error} onRetry={course.reload} />
        )}
      </AdminPage>
    );
  }

  if (!c) {
    return (
      <AdminPage className="space-y-4">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-16 w-full max-w-xl" />
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-64 w-full" />
      </AdminPage>
    );
  }

  const lessonsKey = JSON.stringify((c.lessons ?? []).map((l) => [l.id, l.module_index, l.order, l.title, l.published])) + c.modules.length;

  return (
    <AdminPage>
      <Crumbs items={[{ label: "Курсы", href: "/admin/courses" }, { label: c.title }]} />
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="flex min-w-0 items-center gap-4">
          <CourseIcon icon={c.icon} color={c.color} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate font-display text-3xl font-semibold tracking-tight">{c.title}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="font-mono">{c.slug}</span>
              <span>·</span>
              <span>{languageLabel(c.language)}</span>
              <span>·</span>
              <span>{LEVEL_LABELS[c.level]}</span>
              <PublishedBadge published={c.published} />
              <SourceBadge source={c.source} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <label className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm">
            <Switch checked={c.published} disabled={publishing} onCheckedChange={(v) => void togglePublished(v)} />
            Опубликован
          </label>
          <Button variant="outline" onClick={() => void exportCourseYaml(c.slug)}>
            <Download />
            YAML
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/courses/${c.slug}`} target="_blank">
              <ExternalLink />
              На сайте
            </Link>
          </Button>
          <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 />
            Удалить
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center gap-2">
          <TabsList>
            <TabsTrigger value="lessons">
              <BookOpen />
              Уроки
            </TabsTrigger>
            <TabsTrigger value="settings">
              <Settings2 />
              Настройки и модули
            </TabsTrigger>
          </TabsList>
          {tab === "lessons" && (
            <Button asChild className="ml-auto">
              <Link href={`/admin/courses/${c.slug}/lessons/new`}>
                <Plus />
                Новый урок
              </Link>
            </Button>
          )}
        </div>
        <TabsContent value="lessons">
          <LessonsBoard key={lessonsKey} course={c} onChanged={course.reload} />
        </TabsContent>
        <TabsContent value="settings" forceMount className="data-[state=inactive]:hidden">
          <CourseForm
            key={c.updated_at ?? ""}
            course={c}
            lessons={c.lessons}
            allCourses={all.data ?? []}
            onSaved={(saved) => {
              if (saved.slug !== slug) router.replace(`/admin/courses/${saved.slug}`);
              else course.reload();
            }}
          />
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Удалить курс «${c.title}»?`}
        description={
          c.source === "file"
            ? "Курс загружен из файлов контента — сервер не даст его удалить (он вернётся при следующей загрузке). Снимите его с публикации."
            : `Курс, все его уроки (${c.lessons?.length ?? 0}) и задачи будут удалены вместе с прогрессом учеников. Это действие нельзя отменить.`
        }
        onConfirm={remove}
      />
    </AdminPage>
  );
}
