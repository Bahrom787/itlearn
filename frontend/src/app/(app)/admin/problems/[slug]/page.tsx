"use client";

import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { AdminPage, Crumbs } from "@/components/admin/admin-nav";
import { useAdminResource } from "@/components/admin/admin-api";
import { ProblemEditor } from "@/components/admin/problem-editor";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdminProblem } from "@/lib/admin-types";

export default function EditProblemPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = React.use(params);
  const router = useRouter();
  const problem = useAdminResource<AdminProblem>(`/tasks/${slug}`);
  const p = problem.data;
  const wrongKind = p && p.kind !== "problem";

  return (
    <AdminPage>
      <Crumbs items={[{ label: "Задачи", href: "/admin/problems" }, { label: p?.title ?? slug }]} />
      {(problem.error && !p) || wrongKind ? (
        problem.status === 404 || wrongKind ? (
          <EmptyState
            icon={FileQuestion}
            title="Задача не найдена"
            description={wrongKind ? "Это задача урока или проекта — она редактируется в своём уроке." : `Задачи со slug «${slug}» нет.`}
            action={
              <Button asChild variant="outline">
                <Link href="/admin/problems">К списку задач</Link>
              </Button>
            }
          />
        ) : (
          <ErrorAlert message={problem.error ?? ""} onRetry={problem.reload} />
        )
      ) : !p ? (
        <div className="space-y-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      ) : (
        <ProblemEditor
          key={p.id}
          problem={p}
          onSaved={(saved) => {
            if (saved.slug !== slug) router.replace(`/admin/problems/${saved.slug}`);
            else problem.mutate(() => saved);
          }}
          onDeleted={() => router.push("/admin/problems")}
        />
      )}
    </AdminPage>
  );
}
