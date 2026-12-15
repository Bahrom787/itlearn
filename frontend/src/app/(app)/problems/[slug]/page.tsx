"use client";

import { ArrowLeft, BookOpen, FolderKanban } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { TaskWorkspace } from "@/components/task/task-workspace";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { TaskDetail } from "@/lib/practice-types";

function backLink(task: TaskDetail | null): { href: string; label: string; icon: typeof ArrowLeft } {
  const ctx = task?.context;
  if (ctx?.type === "lesson" && typeof ctx.course_slug === "string" && typeof ctx.lesson_slug === "string") {
    return { href: `/courses/${ctx.course_slug}/lessons/${ctx.lesson_slug}`, label: `К уроку «${String(ctx.lesson_title ?? "")}»`, icon: BookOpen };
  }
  if (ctx?.type === "project" && typeof ctx.project_slug === "string") {
    return { href: `/projects/${ctx.project_slug}`, label: `К проекту «${String(ctx.project_title ?? "")}»`, icon: FolderKanban };
  }
  if (task?.daily) return { href: "/daily", label: "К задаче дня", icon: ArrowLeft };
  return { href: "/problems", label: "Ко всем задачам", icon: ArrowLeft };
}

export default function ProblemPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = React.use(params);
  const [task, setTask] = React.useState<TaskDetail | null>(null);
  const back = backLink(task?.slug === slug ? task : null);

  return (
    <TaskWorkspace
      slug={slug}
      variant="full"
      onTaskLoaded={setTask}
      toolbarStart={
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" asChild>
              <Link href={back.href} aria-label={back.label}>
                <back.icon />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>{back.label}</TooltipContent>
        </Tooltip>
      }
    />
  );
}
