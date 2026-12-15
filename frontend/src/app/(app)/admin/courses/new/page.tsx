"use client";

import { useRouter } from "next/navigation";

import { AdminPage, Crumbs } from "@/components/admin/admin-nav";
import { useAdminResource } from "@/components/admin/admin-api";
import { CourseForm } from "@/components/admin/course-form";
import { PageHeader } from "@/components/layout/app-shell";
import type { AdminCourse } from "@/lib/admin-types";

export default function NewCoursePage() {
  const router = useRouter();
  const courses = useAdminResource<AdminCourse[]>("/courses");
  return (
    <AdminPage>
      <Crumbs items={[{ label: "Курсы", href: "/admin/courses" }, { label: "Новый курс" }]} />
      <PageHeader title="Новый курс" description="Заполните карточку курса и модули. Уроки добавляются после создания." />
      <CourseForm allCourses={courses.data ?? []} onSaved={(c) => router.push(`/admin/courses/${c.slug}`)} />
    </AdminPage>
  );
}
