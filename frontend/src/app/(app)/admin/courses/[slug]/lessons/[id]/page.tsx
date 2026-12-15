"use client";

import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { AdminPage, Crumbs } from "@/components/admin/admin-nav";
import { useAdminResource } from "@/components/admin/admin-api";
import { LessonEditor } from "@/components/admin/lesson-editor";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdminCourse, AdminLesson } from "@/lib/admin-types";

export default function EditLessonPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = React.use(params);
  const router = useRouter();
  const course = useAdminResource<AdminCourse>(`/courses/${slug}`);
  const lesson = useAdminResource<AdminLesson>(`/lessons/${id}`);
  const c = course.data;
  const l = lesson.data;
  const error = course.error ?? lesson.error;
  const notFound = lesson.status === 404 || lesson.status === 422 || course.status === 404;

  return (
    <AdminPage>
      <Crumbs items={[{ label: "Курсы", href: "/admin/courses" }, { label: c?.title ?? slug, href: `/admin/courses/${slug}` }, { label: l?.lesson.title ?? "Урок" }]} />
      {error && (!c || !l) ? (
        notFound ? (
          <EmptyState
            icon={FileQuestion}
            title="Урок не найден"
            description="Возможно, его удалили. Вернитесь к курсу, чтобы выбрать другой урок."
            action={
              <Button asChild variant="outline">
                <Link href={`/admin/courses/${slug}`}>К курсу</Link>
              </Button>
            }
          />
        ) : (
          <ErrorAlert
            message={error}
            onRetry={() => {
              course.reload();
              lesson.reload();
            }}
          />
        )
      ) : !c || !l ? (
        <div className="space-y-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      ) : (
        <LessonEditor key={l.id} course={c} lesson={l} onSaved={(saved) => lesson.mutate(() => saved)} onDeleted={() => router.push(`/admin/courses/${slug}`)} />
      )}
    </AdminPage>
  );
}
