"use client";

import { Search, ShieldCheck, Users } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { AdminPage } from "@/components/admin/admin-nav";
import { adminApi, errorMessage, useAdminResource } from "@/components/admin/admin-api";
import { formatDateTime, TableSkeleton } from "@/components/admin/shared";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { PageHeader } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AdminUser, UserPatch } from "@/lib/admin-types";
import { formatDate, formatNumber, plural } from "@/lib/utils";

type RoleFilter = "all" | "admin" | "student" | "inactive";

export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const [query, setQuery] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [filter, setFilter] = React.useState<RoleFilter>("all");
  const [busy, setBusy] = React.useState<string | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const users = useAdminResource<AdminUser[]>(debounced ? `/users?q=${encodeURIComponent(debounced)}` : "/users");

  const rows = (users.data ?? []).filter((u) =>
    filter === "all" ? true : filter === "inactive" ? !u.is_active : u.role === filter,
  );

  async function update(u: AdminUser, patch: UserPatch, success: string) {
    setBusy(u.id);
    try {
      const res = await adminApi.patch<Partial<AdminUser>>(`/users/${u.id}`, patch);
      users.mutate((list) => list.map((x) => (x.id === u.id ? { ...x, ...patch, role: res.role ?? x.role, is_active: res.is_active ?? x.is_active } : x)));
      toast.success(success);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminPage>
      <PageHeader title="Пользователи" description="Поиск по имени и email, роли и доступ к платформе. Показываются последние 200 регистраций." />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Имя или email" className="pl-9" maxLength={100} aria-label="Поиск пользователей" />
        </div>
        <Select value={filter} onValueChange={(v) => setFilter(v as RoleFilter)}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все</SelectItem>
            <SelectItem value="student">Ученики</SelectItem>
            <SelectItem value="admin">Администраторы</SelectItem>
            <SelectItem value="inactive">Отключённые</SelectItem>
          </SelectContent>
        </Select>
        {users.data && (
          <span className="ml-auto text-sm text-muted-foreground">
            {rows.length} {plural(rows.length, ["пользователь", "пользователя", "пользователей"])}
          </span>
        )}
      </div>

      {users.error && !users.data ? (
        <ErrorAlert message={users.error} onRetry={users.reload} />
      ) : !users.data ? (
        <TableSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState icon={Users} title="Никого не нашли" description={debounced ? `По запросу «${debounced}» пользователей нет.` : "Под фильтр не попал ни один пользователь."} />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Пользователь</TableHead>
                <TableHead className="w-40">Роль</TableHead>
                <TableHead className="w-28">Доступ</TableHead>
                <TableHead className="text-right">Уровень / XP</TableHead>
                <TableHead className="text-right">Решено</TableHead>
                <TableHead className="text-right">Серия</TableHead>
                <TableHead>Регистрация</TableHead>
                <TableHead>Активность</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((u) => {
                const self = u.id === me?.id;
                return (
                  <TableRow key={u.id} className={!u.is_active ? "opacity-60" : undefined}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                          {(u.name || u.email).slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 truncate font-medium">
                            {u.name || "—"}
                            {self && <Badge variant="outline">вы</Badge>}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">{u.email}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span>
                            <Select
                              value={u.role}
                              disabled={self || busy === u.id}
                              onValueChange={(v) => void update(u, { role: v as "student" | "admin" }, v === "admin" ? `${u.email} — администратор` : `${u.email} — ученик`)}
                            >
                              <SelectTrigger className="h-8 w-36">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="student">Ученик</SelectItem>
                                <SelectItem value="admin">
                                  <ShieldCheck className="text-primary" />
                                  Администратор
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </span>
                        </TooltipTrigger>
                        {self && <TooltipContent>Нельзя снять права с самого себя</TooltipContent>}
                      </Tooltip>
                    </TableCell>
                    <TableCell>
                      <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Switch
                          checked={u.is_active}
                          disabled={self || busy === u.id}
                          aria-label={u.is_active ? "Отключить" : "Включить"}
                          onCheckedChange={(v) => void update(u, { is_active: v }, v ? `${u.email}: доступ включён` : `${u.email}: доступ отключён`)}
                        />
                        {u.is_active ? "активен" : "отключён"}
                      </label>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <div>{u.level.level} ур.</div>
                      <div className="text-xs text-muted-foreground">{formatNumber(u.xp)} XP</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(u.solved)}</TableCell>
                    <TableCell className="text-right tabular-nums">{u.streak.current}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{formatDate(u.created_at)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{formatDateTime(u.last_activity_at)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </AdminPage>
  );
}
