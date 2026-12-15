"use client";

import { CalendarCheck, CalendarClock, Check, Loader2, Pencil, Search } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { AdminPage } from "@/components/admin/admin-nav";
import { adminApi, errorMessage, useAdminResource } from "@/components/admin/admin-api";
import { DifficultyBadge, Field, languageLabel, NumberInput, TableSkeleton } from "@/components/admin/shared";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { AdminProblemRow, DailyRow } from "@/lib/admin-types";
import { cn } from "@/lib/utils";

const DAYS_AHEAD = 21;
const DAYS_BACK = 7;

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoDay(d);
}

function dayLabel(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return {
    weekday: d.toLocaleDateString("ru-RU", { weekday: "short" }),
    date: d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" }),
  };
}

function AssignDialog({
  day,
  current,
  problems,
  onClose,
  onSaved,
}: {
  day: string;
  current?: DailyRow;
  problems: AdminProblemRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [query, setQuery] = React.useState("");
  const [slug, setSlug] = React.useState(current?.chosen_by === "admin" ? current.task_slug : "");
  const [bonus, setBonus] = React.useState<number | null>(current?.bonus_xp ?? 30);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const list = problems.filter((p) => !q || p.title.toLowerCase().includes(q) || p.slug.includes(q) || (p.category ?? "").includes(q));
  const { weekday, date } = dayLabel(day);
  const bonusInvalid = bonus === null || bonus < 0 || bonus > 500;

  async function save() {
    if (!slug) return setError("Выберите задачу");
    if (bonusInvalid) return setError("Бонус — от 0 до 500 XP");
    setSaving(true);
    setError(null);
    try {
      await adminApi.put(`/daily/${day}`, { task_slug: slug, bonus_xp: bonus });
      toast.success(`Задача дня на ${date} назначена`);
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            Задача дня: {weekday}, {date}
          </DialogTitle>
          <DialogDescription>
            {current ? `Сейчас: «${current.title}» (${current.chosen_by === "admin" ? "назначена вручную" : "выбрана автоматически"}).` : "Если не назначить, задача выберется автоматически."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Найти задачу" className="pl-9" />
          </div>
          <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl border p-1">
            {list.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">Задач не найдено</p>
            ) : (
              list.map((p) => (
                <button
                  key={p.slug}
                  type="button"
                  onClick={() => setSlug(p.slug)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-accent",
                    slug === p.slug && "bg-primary/10 ring-1 ring-primary/40",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.title}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground">
                      {p.slug} · {languageLabel(p.language)}
                    </span>
                  </span>
                  {!p.published && <Badge variant="secondary">скрыта</Badge>}
                  <DifficultyBadge difficulty={p.difficulty} />
                  {slug === p.slug && <Check className="size-4 text-primary" />}
                </button>
              ))
            )}
          </div>
          <Field label="Бонус за решение, XP" hint="от 0 до 500" className="max-w-40">
            <NumberInput value={bonus} onChange={setBonus} min={0} max={500} invalid={bonusInvalid} />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button onClick={() => void save()} disabled={saving || !slug}>
            {saving && <Loader2 className="animate-spin" />}
            Назначить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminDailyPage() {
  const daily = useAdminResource<DailyRow[]>("/daily");
  const problems = useAdminResource<AdminProblemRow[]>("/problems");
  const [showPast, setShowPast] = React.useState(false);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [today] = React.useState(() => isoDay(new Date()));

  const byDay = new Map((daily.data ?? []).map((d) => [d.day, d]));
  const days: string[] = [];
  for (let i = showPast ? -DAYS_BACK : 0; i <= DAYS_AHEAD; i++) days.push(addDays(today, i));
  // Days the server returned beyond the window (e.g. assigned far ahead).
  for (const d of byDay.keys()) if (!days.includes(d) && (showPast || d >= today)) days.push(d);
  days.sort();
  const assignedAhead = [...byDay.values()].filter((d) => d.day > today && d.chosen_by === "admin").length;

  return (
    <AdminPage>
      <PageHeader
        title="Задача дня"
        description="Назначьте конкретную задачу на любой день, начиная с сегодняшнего. Дни без назначения заполняются автоматически."
        actions={
          <label className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm">
            <Switch checked={showPast} onCheckedChange={setShowPast} />
            Прошедшие дни
          </label>
        }
      />
      {daily.data && (
        <p className="-mt-3 mb-4 text-sm text-muted-foreground">
          Вручную назначено на будущее: {assignedAhead}. Показаны {showPast ? `последние ${DAYS_BACK} дней и ` : ""}ближайшие {DAYS_AHEAD} дней.
        </p>
      )}

      {daily.error && !daily.data ? (
        <ErrorAlert message={daily.error} onRetry={daily.reload} />
      ) : !daily.data ? (
        <TableSkeleton rows={8} />
      ) : (
        <div className="divide-y overflow-hidden rounded-2xl border bg-card">
          {days.map((day) => {
            const d = byDay.get(day);
            const past = day < today;
            const isToday = day === today;
            const { weekday, date } = dayLabel(day);
            return (
              <div key={day} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", past && "opacity-60", isToday && "bg-primary/5")}>
                <div className="w-36 shrink-0">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    <span className="capitalize text-muted-foreground">{weekday}</span>
                    {date}
                  </div>
                  {isToday && <Badge className="mt-0.5">сегодня</Badge>}
                </div>
                <div className="min-w-0 flex-1">
                  {d ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium">{d.title}</span>
                      <span className="font-mono text-xs text-muted-foreground">{d.task_slug}</span>
                      <DifficultyBadge difficulty={d.difficulty} />
                    </div>
                  ) : (
                    <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      <CalendarClock className="size-4" />
                      {past ? "Задачи не было" : "Будет выбрана автоматически"}
                    </span>
                  )}
                </div>
                {d && (
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="tabular-nums">
                      +{d.bonus_xp} XP
                    </Badge>
                    <Badge variant={d.chosen_by === "admin" ? "default" : "secondary"}>{d.chosen_by === "admin" ? "вручную" : "авто"}</Badge>
                  </div>
                )}
                {!past && (
                  <Button variant={d?.chosen_by === "admin" ? "outline" : "secondary"} size="sm" onClick={() => setEditing(day)} disabled={!problems.data}>
                    {d ? <Pencil /> : <CalendarCheck />}
                    {d ? "Изменить" : "Назначить"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {problems.error && <ErrorAlert message={`Список задач: ${problems.error}`} onRetry={problems.reload} />}

      {editing && problems.data && (
        <AssignDialog day={editing} current={byDay.get(editing)} problems={problems.data} onClose={() => setEditing(null)} onSaved={daily.reload} />
      )}
    </AdminPage>
  );
}
