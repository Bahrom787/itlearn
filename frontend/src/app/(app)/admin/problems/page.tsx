"use client";

import { Briefcase, Code2, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { AdminPage } from "@/components/admin/admin-nav";
import { adminApi, deleteErrorMessage, errorMessage, useAdminResource } from "@/components/admin/admin-api";
import { DifficultyBadge, LANGUAGES, languageLabel, SourceBadge, TableSkeleton } from "@/components/admin/shared";
import { ConfirmDialog } from "@/components/blocks/confirm-dialog";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AdminProblem, AdminProblemRow } from "@/lib/admin-types";
import { plural } from "@/lib/utils";

const ALL = "all";

export default function AdminProblemsPage() {
  const router = useRouter();
  const problems = useAdminResource<AdminProblemRow[]>("/problems");
  const [query, setQuery] = React.useState("");
  const [language, setLanguage] = React.useState(ALL);
  const [difficulty, setDifficulty] = React.useState(ALL);
  const [category, setCategory] = React.useState(ALL);
  const [status, setStatus] = React.useState(ALL);
  const [interviewOnly, setInterviewOnly] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [toDelete, setToDelete] = React.useState<AdminProblemRow | null>(null);

  const list = problems.data ?? [];
  const categories = [...new Set(list.map((p) => p.category).filter((c): c is string => Boolean(c)))].sort();
  const q = query.trim().toLowerCase();
  const rows = list.filter(
    (p) =>
      (!q || p.title.toLowerCase().includes(q) || p.slug.includes(q)) &&
      (language === ALL || p.language === language) &&
      (difficulty === ALL || p.difficulty === difficulty) &&
      (category === ALL || p.category === category) &&
      (status === ALL || (status === "published" ? p.published : !p.published)) &&
      (!interviewOnly || p.interview),
  );
  const filtered = q || language !== ALL || difficulty !== ALL || category !== ALL || status !== ALL || interviewOnly;

  function resetFilters() {
    setQuery("");
    setLanguage(ALL);
    setDifficulty(ALL);
    setCategory(ALL);
    setStatus(ALL);
    setInterviewOnly(false);
  }

  async function togglePublished(p: AdminProblemRow, published: boolean) {
    setBusy(p.slug);
    try {
      // The API saves a problem as a whole: read it, then write it back with the new flag.
      const full = await adminApi.get<AdminProblem>(`/tasks/${p.slug}`);
      await adminApi.put(`/problems/${p.slug}`, { problem: full.problem, published });
      problems.mutate((l) => l.map((x) => (x.slug === p.slug ? { ...x, published, source: "admin" } : x)));
      toast.success(published ? `«${p.title}» опубликована` : `«${p.title}» снята с публикации`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function remove(p: AdminProblemRow) {
    try {
      await adminApi.del(`/problems/${p.slug}`);
      problems.mutate((l) => l.filter((x) => x.slug !== p.slug));
      toast.success(`Задача «${p.title}» удалена`);
    } catch (e) {
      toast.error(deleteErrorMessage(e));
      throw e;
    }
  }

  return (
    <AdminPage>
      <PageHeader
        title="Задачи"
        description="Отдельные задачи для раздела «Задачи», задачи дня и собеседований."
        actions={
          <Button asChild>
            <Link href="/admin/problems/new">
              <Plus />
              Новая задача
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Название или slug" className="pl-9" aria-label="Поиск задач" />
        </div>
        <Select value={language} onValueChange={setLanguage}>
          <SelectTrigger className="w-36" aria-label="Язык">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Все языки</SelectItem>
            {LANGUAGES.map((l) => (
              <SelectItem key={l} value={l}>
                {languageLabel(l)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={difficulty} onValueChange={setDifficulty}>
          <SelectTrigger className="w-36" aria-label="Сложность">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Любая сложность</SelectItem>
            <SelectItem value="easy">Лёгкие</SelectItem>
            <SelectItem value="medium">Средние</SelectItem>
            <SelectItem value="hard">Сложные</SelectItem>
          </SelectContent>
        </Select>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-40" aria-label="Категория">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Все категории</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-40" aria-label="Публикация">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Любой статус</SelectItem>
            <SelectItem value="published">Опубликованы</SelectItem>
            <SelectItem value="draft">Черновики</SelectItem>
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm">
          <Switch checked={interviewOnly} onCheckedChange={setInterviewOnly} />
          Для собеседований
        </label>
        {problems.data && (
          <span className="ml-auto text-sm text-muted-foreground">
            {rows.length} {plural(rows.length, ["задача", "задачи", "задач"])}
          </span>
        )}
      </div>

      {problems.error && !problems.data ? (
        <ErrorAlert message={problems.error} onRetry={problems.reload} />
      ) : !problems.data ? (
        <TableSkeleton />
      ) : list.length === 0 ? (
        <EmptyState
          icon={Code2}
          title="Задач пока нет"
          description="Создайте первую задачу: условие, заготовка, эталонное решение и тесты."
          action={
            <Button asChild>
              <Link href="/admin/problems/new">
                <Plus />
                Новая задача
              </Link>
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Ничего не нашли"
          description="Под выбранные фильтры не попала ни одна задача."
          action={
            filtered && (
              <Button variant="outline" onClick={resetFilters}>
                Сбросить фильтры
              </Button>
            )
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Задача</TableHead>
                <TableHead>Язык</TableHead>
                <TableHead>Сложность</TableHead>
                <TableHead>Категория</TableHead>
                <TableHead>Публикация</TableHead>
                <TableHead>Источник</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.id} className="cursor-pointer" onClick={() => router.push(`/admin/problems/${p.slug}`)}>
                  <TableCell>
                    <Link href={`/admin/problems/${p.slug}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                      {p.title}
                    </Link>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs text-muted-foreground">{p.slug}</span>
                      {p.interview && (
                        <Badge variant="outline" className="gap-1 font-normal">
                          <Briefcase className="size-3" />
                          собеседование
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>{languageLabel(p.language)}</TableCell>
                  <TableCell>
                    <DifficultyBadge difficulty={p.difficulty} />
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{p.category ?? "—"}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Switch checked={p.published} disabled={busy === p.slug} onCheckedChange={(v) => void togglePublished(p, v)} aria-label="Опубликована" />
                      {p.published ? "опубликована" : "черновик"}
                    </label>
                  </TableCell>
                  <TableCell>
                    <SourceBadge source={p.source} />
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label="Действия">
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link href={`/admin/problems/${p.slug}`}>
                            <Pencil />
                            Редактировать
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(p)}>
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
        title={`Удалить задачу «${toDelete?.title ?? ""}»?`}
        description={
          toDelete?.source === "file"
            ? "Задача загружена из файлов контента — сервер не даст её удалить. Снимите её с публикации."
            : "Задача будет удалена вместе с решениями учеников. Это действие нельзя отменить."
        }
        onConfirm={() => (toDelete ? remove(toDelete) : undefined)}
      />
    </AdminPage>
  );
}
