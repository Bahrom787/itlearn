"use client";

import { toast } from "sonner";

import type { AdminCourse, CourseInput } from "@/lib/admin-types";

import { adminApi, errorMessage } from "./admin-api";
import { downloadText } from "./shared";

export function courseInput(c: AdminCourse): CourseInput {
  return {
    slug: c.slug,
    title: c.title,
    short: c.short,
    description: c.description ?? "",
    language: c.language,
    level: c.level,
    color: c.color,
    icon: c.icon,
    order: c.order,
    prerequisites: c.prerequisites ?? [],
    tags: c.tags ?? [],
    outcomes: c.outcomes ?? [],
    modules: (c.modules ?? []).map((m) => ({ title: m.title, description: m.description ?? "" })),
    published: c.published,
  };
}

/** PUT the whole course with `published` changed (the API has no separate publish endpoint). */
export async function setCoursePublished(c: AdminCourse, published: boolean): Promise<AdminCourse | null> {
  try {
    const res = await adminApi.put<AdminCourse>(`/courses/${c.slug}`, { ...courseInput(c), published });
    toast.success(published ? `«${c.title}» опубликован` : `«${c.title}» снят с публикации`);
    return res;
  } catch (e) {
    toast.error(errorMessage(e));
    return null;
  }
}

/** Downloads GET /admin/courses/{slug}/export as <slug>.yaml (format of backend/app/content/courses). */
export async function exportCourseYaml(slug: string) {
  try {
    const yaml = await adminApi.text(`/courses/${slug}/export`);
    downloadText(`${slug}.yaml`, yaml);
    toast.success(`Скачан ${slug}.yaml`, { description: "Положите файл в backend/app/content/courses/, чтобы курс стал частью контента." });
  } catch (e) {
    toast.error(errorMessage(e));
  }
}
