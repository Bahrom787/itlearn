"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

import { AdminPage, Crumbs } from "@/components/admin/admin-nav";
import { useAdminResource } from "@/components/admin/admin-api";
import { LessonEditor } from "@/components/admin/lesson-editor";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdminCourse } from "@/lib/admin-types";

export default function NewLessonPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ module?: string }>;
}) {
  const { slug } = React.use(params);
  const { module } = React.use(searchParams);
  const router = useRouter();
  const course = useAdminResource<AdminCourse>(`/courses/${slug}`);
  const c = course.data;
  const moduleIndex = Math.max(0, Number.parseInt(module ?? "0", 10) || 0);

  return (
    <AdminPage>
      <Crumbs items={[{ label: "Курсы", href: "/admin/courses" }, { label: c?.title ?? slug, href: `/admin/courses/${slug}` }, { label: "Новый урок" }]} />
      {course.error && !c ? (
        <ErrorAlert message={course.error} onRetry={course.reload} />
      ) : !c ? (
        <div className="space-y-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      ) : (
        <LessonEditor
          course={c}
          defaultModule={Math.min(moduleIndex, Math.max(0, c.modules.length - 1))}
          onSaved={(saved) => router.replace(`/admin/courses/${slug}/lessons/${saved.id}`)}
        />
      )}
    </AdminPage>
  );
}
