"use client";

import { FolderKanban, MessagesSquare } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { AdminPage } from "@/components/admin/admin-nav";
import { adminApi, errorMessage, useAdminResource } from "@/components/admin/admin-api";
import { languageLabel, SourceBadge, TableSkeleton } from "@/components/admin/shared";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AdminProject, AdminTrack } from "@/lib/admin-types";
import { plural } from "@/lib/utils";

function PublishSwitch({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label="Опубликовано" />
      {checked ? "опубликовано" : "скрыто"}
    </label>
  );
}

export default function AdminProjectsPage() {
  const projects = useAdminResource<AdminProject[]>("/projects");
  const tracks = useAdminResource<AdminTrack[]>("/interview");
  const [busy, setBusy] = React.useState<string | null>(null);

  async function publish(kind: "projects" | "interview", slug: string, title: string, published: boolean) {
    setBusy(`${kind}:${slug}`);
    try {
      await adminApi.patch(`/${kind}/${slug}`, { published });
      if (kind === "projects") projects.mutate((l) => l.map((p) => (p.slug === slug ? { ...p, published } : p)));
      else tracks.mutate((l) => l.map((t) => (t.slug === slug ? { ...t, published } : t)));
      toast.success(published ? `«${title}» опубликован` : `«${title}» скрыт`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminPage>
      <PageHeader
        title="Проекты и треки"
        description="Мини-проекты и треки подготовки к собеседованиям создаются в файлах контента (docs/CONTENT.md). Здесь можно скрыть или опубликовать их."
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderKanban className="size-5 text-primary" />
              Мини-проекты
            </CardTitle>
            <CardDescription>
              {projects.data ? `${projects.data.length} ${plural(projects.data.length, ["проект", "проекта", "проектов"])}` : "Пошаговые проекты из нескольких задач"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {projects.error && !projects.data ? (
              <ErrorAlert message={projects.error} onRetry={projects.reload} />
            ) : !projects.data ? (
              <TableSkeleton rows={3} className="border-0 p-0" />
            ) : projects.data.length === 0 ? (
              <EmptyState icon={FolderKanban} title="Проектов нет" description="Добавьте YAML в backend/app/content/projects/." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Проект</TableHead>
                    <TableHead>Язык</TableHead>
                    <TableHead>Источник</TableHead>
                    <TableHead>Публикация</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {projects.data.map((p) => (
                    <TableRow key={p.slug}>
                      <TableCell>
                        <div className="font-medium">{p.title}</div>
                        <div className="font-mono text-xs text-muted-foreground">{p.slug}</div>
                      </TableCell>
                      <TableCell>{languageLabel(p.language)}</TableCell>
                      <TableCell>
                        <SourceBadge source={p.source} />
                      </TableCell>
                      <TableCell>
                        <PublishSwitch checked={p.published} disabled={busy === `projects:${p.slug}`} onChange={(v) => void publish("projects", p.slug, p.title, v)} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessagesSquare className="size-5 text-primary" />
              Треки собеседований
            </CardTitle>
            <CardDescription>
              {tracks.data ? `${tracks.data.length} ${plural(tracks.data.length, ["трек", "трека", "треков"])}` : "Вопросы и задачи для подготовки"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {tracks.error && !tracks.data ? (
              <ErrorAlert message={tracks.error} onRetry={tracks.reload} />
            ) : !tracks.data ? (
              <TableSkeleton rows={3} className="border-0 p-0" />
            ) : tracks.data.length === 0 ? (
              <EmptyState icon={MessagesSquare} title="Треков нет" description="Добавьте YAML в backend/app/content/interview/." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Трек</TableHead>
                    <TableHead>Тема</TableHead>
                    <TableHead className="text-right">Вопросы</TableHead>
                    <TableHead>Публикация</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tracks.data.map((t) => (
                    <TableRow key={t.slug}>
                      <TableCell>
                        <div className="font-medium">{t.title}</div>
                        <div className="font-mono text-xs text-muted-foreground">{t.slug}</div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{t.topic}</TableCell>
                      <TableCell className="text-right tabular-nums">{t.questions}</TableCell>
                      <TableCell>
                        <PublishSwitch checked={t.published} disabled={busy === `interview:${t.slug}`} onChange={(v) => void publish("interview", t.slug, t.title, v)} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminPage>
  );
}
