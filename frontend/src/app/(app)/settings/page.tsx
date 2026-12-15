"use client";

import { Check, KeyRound, Laptop, Loader2, Moon, Palette, Save, Sun, UserRound } from "lucide-react";
import { useTheme } from "next-themes";
import * as React from "react";
import { toast } from "sonner";

import { Page, PageHeader } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { post, patch } from "@/lib/api";
import type { PathGraph } from "@/lib/core-types";
import { SKILL_LABELS } from "@/lib/core/labels";
import { errorText, useApi } from "@/lib/core/use-api";
import type { SkillLevel, User } from "@/lib/types";
import { LANGUAGE_LABELS, cn, formatDate } from "@/lib/utils";

const NO_PATH = "__none";
const DAILY_GOALS = [10, 20, 30, 50, 75, 100, 150, 200, 300];

type Form = {
  name: string;
  skill_level: SkillLevel;
  goal: string;
  path_slug: string;
  preferred_language: string;
  daily_goal_xp: string;
};

function formFrom(u: User): Form {
  return {
    name: u.name,
    skill_level: u.skill_level ?? "beginner",
    goal: u.goal ?? "",
    path_slug: u.path_slug ?? NO_PATH,
    preferred_language: u.preferred_language ?? "python",
    daily_goal_xp: String(u.daily_goal_xp),
  };
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ProfileCard({ user }: { user: User }) {
  const { setUser } = useAuth();
  const paths = useApi<PathGraph[]>("/paths");
  const [form, setForm] = React.useState<Form>(() => formFrom(user));
  const [saving, setSaving] = React.useState(false);
  const initial = React.useMemo(() => formFrom(user), [user]);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const goals = DAILY_GOALS.includes(Number(form.daily_goal_xp)) ? DAILY_GOALS : [...DAILY_GOALS, Number(form.daily_goal_xp)].sort((a, b) => a - b);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Имя не может быть пустым");
      return;
    }
    setSaving(true);
    try {
      const u = await patch<User>("/auth/me", {
        name: form.name.trim(),
        skill_level: form.skill_level,
        goal: form.goal.trim(),
        path_slug: form.path_slug === NO_PATH ? null : form.path_slug,
        preferred_language: form.preferred_language,
        daily_goal_xp: Number(form.daily_goal_xp),
      });
      setUser(u);
      setForm(formFrom(u));
      toast.success("Профиль сохранён");
    } catch (err) {
      toast.error(errorText(err, "Не удалось сохранить профиль"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <form onSubmit={save} className="contents">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display text-lg">
            <UserRound className="size-5 text-primary" /> Профиль и обучение
          </CardTitle>
          <CardDescription>От этих настроек зависят рекомендации, сложность задач и дорожная карта.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <Field id="name" label="Имя">
            <Input id="name" value={form.name} maxLength={120} onChange={(e) => set("name", e.target.value)} autoComplete="name" />
          </Field>
          <Field id="email" label="Email" hint="Email изменить нельзя">
            <Input id="email" value={user.email} disabled readOnly />
          </Field>
          <Field id="level" label="Уровень подготовки">
            <Select value={form.skill_level} onValueChange={(v) => set("skill_level", v as SkillLevel)}>
              <SelectTrigger id="level">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(SKILL_LABELS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="path" label="Путь обучения">
            <Select value={form.path_slug} onValueChange={(v) => set("path_slug", v)} disabled={!paths.data}>
              <SelectTrigger id="path">
                <SelectValue placeholder={paths.error ? "Не удалось загрузить" : "Загрузка…"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_PATH}>Подобрать автоматически</SelectItem>
                {paths.data?.map((p) => (
                  <SelectItem key={p.slug} value={p.slug}>
                    {p.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="lang" label="Основной язык">
            <Select value={form.preferred_language} onValueChange={(v) => set("preferred_language", v)}>
              <SelectTrigger id="lang">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(LANGUAGE_LABELS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="daily" label="Дневная цель" hint="Сколько XP в день вы хотите набирать">
            <Select value={form.daily_goal_xp} onValueChange={(v) => set("daily_goal_xp", v)}>
              <SelectTrigger id="daily">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {goals.map((g) => (
                  <SelectItem key={g} value={String(g)}>
                    {g} XP в день
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field id="goal" label="Цель обучения" hint="Её учитывает ИИ, когда составляет персональный план">
              <Input id="goal" value={form.goal} maxLength={300} onChange={(e) => set("goal", e.target.value)} placeholder="Например: перейти в разработку из аналитики" />
            </Field>
          </div>
        </CardContent>
        <CardFooter className="justify-between gap-3 border-t pt-5">
          <span className="text-xs text-muted-foreground">С нами с {formatDate(user.created_at)}</span>
          <Button type="submit" disabled={!dirty || saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />} Сохранить
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const [values, setValues] = React.useState({ current: "", next: "", repeat: "" });
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!values.current) return setError("Введите текущий пароль");
    if (values.next.length < 8) return setError("Новый пароль должен быть не короче 8 символов");
    if (values.next !== values.repeat) return setError("Пароли не совпадают");
    setBusy(true);
    try {
      await post("/auth/change-password", { current_password: values.current, new_password: values.next });
      setValues({ current: "", next: "", repeat: "" });
      toast.success("Пароль изменён");
    } catch (err) {
      setError(errorText(err, "Не удалось изменить пароль"));
    } finally {
      setBusy(false);
    }
  }

  const upd = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [k]: e.target.value }));

  return (
    <Card>
      <form onSubmit={submit} className="contents" noValidate>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display text-lg">
            <KeyRound className="size-5 text-primary" /> Пароль
          </CardTitle>
          <CardDescription>Минимум 8 символов.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field id="pwd-current" label="Текущий пароль">
            <Input id="pwd-current" type="password" autoComplete="current-password" value={values.current} onChange={upd("current")} />
          </Field>
          <Field id="pwd-new" label="Новый пароль">
            <Input id="pwd-new" type="password" autoComplete="new-password" value={values.next} onChange={upd("next")} />
          </Field>
          <Field id="pwd-repeat" label="Повторите новый пароль">
            <Input id="pwd-repeat" type="password" autoComplete="new-password" value={values.repeat} onChange={upd("repeat")} />
          </Field>
          {error && (
            <p className="text-sm font-medium text-destructive" role="alert">
              {error}
            </p>
          )}
        </CardContent>
        <CardFooter className="justify-end border-t pt-5">
          <Button type="submit" variant="outline" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Изменить пароль
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

const THEMES = [
  { value: "light", label: "Светлая", icon: Sun },
  { value: "dark", label: "Тёмная", icon: Moon },
  { value: "system", label: "Как в системе", icon: Laptop },
];

function ThemeCard() {
  const { theme, setTheme } = useTheme();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-lg">
          <Palette className="size-5 text-primary" /> Оформление
        </CardTitle>
        <CardDescription>Тема применяется сразу и запоминается на этом устройстве.</CardDescription>
      </CardHeader>
      <CardContent>
        <div role="radiogroup" aria-label="Тема" className="grid grid-cols-3 gap-3">
          {THEMES.map((t) => {
            const active = theme === t.value;
            return (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(t.value)}
                className={cn(
                  "relative flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                  active && "border-primary bg-primary/5 text-primary",
                )}
              >
                {active && <Check className="absolute right-2 top-2 size-4" />}
                <t.icon className="size-5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Page className="max-w-4xl space-y-6">
      <PageHeader title="Настройки" description="Профиль, параметры обучения, пароль и оформление." />
      <ProfileCard key={user.id} user={user} />
      <div className="grid gap-6 md:grid-cols-2">
        <PasswordCard />
        <ThemeCard />
      </div>
      <Separator />
      <p className="text-xs text-muted-foreground">
        Уровень {user.level.level} · {user.level.title} · {user.xp} XP · роль: {user.role === "admin" ? "администратор" : "ученик"}
      </p>
    </Page>
  );
}
