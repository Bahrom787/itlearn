"use client";

import { useRouter } from "next/navigation";

import { AdminPage, Crumbs } from "@/components/admin/admin-nav";
import { ProblemEditor } from "@/components/admin/problem-editor";

export default function NewProblemPage() {
  const router = useRouter();
  return (
    <AdminPage>
      <Crumbs items={[{ label: "Задачи", href: "/admin/problems" }, { label: "Новая задача" }]} />
      <ProblemEditor onSaved={(saved) => router.replace(`/admin/problems/${saved.slug}`)} />
    </AdminPage>
  );
}
