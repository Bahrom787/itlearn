"use client";

import { ArrowLeft, ArrowRight, Check, Compass, GraduationCap, Loader2, Rocket, Sprout, Target, Timer } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { CourseIcon } from "@/components/blocks/course-icon";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { useAuth } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { patch } from "@/lib/api";
import type { PathGraph } from "@/lib/core-types";
import { DIRECTIONS } from "@/lib/core/labels";
import { errorText, useApi } from "@/lib/core/use-api";
import type { Language, SkillLevel, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const LEVELS: { value: SkillLevel; title: string; text: string; icon: typeof Sprout }[] = [
  { value: "beginner", title: "Только начинаю", text: "Никогда не писал(а) код или пробовал(а) совсем немного.", icon: Sprout },
  { value: "intermediate", title: "Есть база", text: "Знаю переменные, циклы и функции, решал(а) простые задачи.", icon: GraduationCap },
  { value: "advanced", title: "Уверенно пишу код", text: "Делал(а) проекты, хочу углубиться и подготовиться к собеседованиям.", icon: Rocket },
];

const LANGS: Language[] = ["python", "javascript", "typescript", "react", "html", "css", "sql", "git"];

const GOALS = [
  { xp: 20, title: "Лёгкий темп", text: "≈ 10 минут в день" },
  { xp: 50, title: "Стабильно", text: "≈ 20–30 минут в день" },
  { xp: 100, title: "Интенсив", text: "≈ 45–60 минут в день" },
  { xp: 200, title: "Марафон", text: "больше часа в день" },
];

const STEPS = ["Уровень", "Цель", "Язык", "Темп"] as const;

type Draft = { skill_level: SkillLevel; path_slug: string | null; goal: string; preferred_language: Language; daily_goal_xp: number };

function initialDraft(user: User | null): Draft {
  return {
    skill_level: user?.skill_level ?? "beginner",
    path_slug: user?.path_slug ?? null,
    goal: user?.goal ?? "",
    preferred_language: (LANGS.includes(user?.preferred_language as Language) ? user?.preferred_language : "python") as Language,
    daily_goal_xp: user?.daily_goal_xp ?? 50,
  };
}

function OptionCard({ selected, onSelect, children, className }: { selected: boolean; onSelect: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "relative flex w-full items-start gap-4 rounded-2xl border bg-card p-4 text-left transition-all hover:border-primary/50 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
        selected && "border-primary bg-primary/5 shadow-md shadow-primary/10 ring-1 ring-primary/40",
        className,
      )}
    >
      {children}
      <span
        className={cn(
          "ml-auto grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
          selected ? "border-primary bg-primary text-primary-foreground" : "border-input",
        )}
        aria-hidden
      >
        {selected && <Check className="size-3" />}
      </span>
    </button>
  );
}

export default function OnboardingPage() {
  const { user, setUser } = useAuth();
  const router = useRouter();
  const reduce = useReducedMotion();
  const paths = useApi<PathGraph[]>("/paths");
  const [step, setStep] = React.useState(0);
  const [dir, setDir] = React.useState(1);
  const [draft, setDraft] = React.useState<Draft>(() => initialDraft(user));
  const [saving, setSaving] = React.useState(false);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(to);
  };

  async function finish(skip = false) {
    setSaving(true);
    try {
      const body = skip
        ? { onboarded: true }
        : {
            skill_level: draft.skill_level,
            path_slug: draft.path_slug,
            goal: draft.goal.trim(),
            preferred_language: draft.preferred_language,
            daily_goal_xp: draft.daily_goal_xp,
            onboarded: true,
          };
      const u = await patch<User>("/auth/me", body);
      setUser(u);
      toast.success(skip ? "Настройки можно поменять в профиле в любой момент" : "Готово! План обучения настроен");
      router.replace("/dashboard");
    } catch (e) {
      toast.error(errorText(e, "Не удалось сохранить настройки"));
      setSaving(false);
    }
  }

  const last = step === STEPS.length - 1;

  return (
    <div className="relative mx-auto w-full max-w-3xl px-4 pb-16 pt-4 sm:px-6">
      <div className="pointer-events-none absolute inset-x-0 -top-24 -z-10 mx-auto h-72 max-w-2xl rounded-full bg-primary/15 blur-3xl" aria-hidden />
      <div className="text-center">
        <p className="text-sm font-medium text-primary">Шаг {step + 1} из {STEPS.length}</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          {user?.name ? `${user.name}, давайте настроим обучение` : "Давайте настроим обучение"}
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-muted-foreground">Четыре коротких вопроса, чтобы рекомендации, задачи и дорожная карта подходили именно вам.</p>
      </div>

      <div className="mt-8">
        <Progress value={((step + 1) / STEPS.length) * 100} className="h-1.5" aria-label="Прогресс настройки" />
        <ol className="mt-3 grid grid-cols-4 gap-2 text-xs">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => i < step && go(i)}
                disabled={i >= step}
                className={cn("w-full text-center font-medium transition-colors", i === step ? "text-foreground" : i < step ? "text-primary hover:underline" : "text-muted-foreground")}
              >
                {s}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="relative mt-8 min-h-[22rem]">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.section
            key={step}
            custom={dir}
            initial={reduce ? false : { opacity: 0, x: 40 * dir }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? undefined : { opacity: 0, x: -40 * dir }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            aria-labelledby={`step-${step}`}
          >
            {step === 0 && (
              <>
                <h2 id="step-0" className="mb-4 font-display text-xl font-semibold">Какой у вас опыт в программировании?</h2>
                <div role="radiogroup" aria-labelledby="step-0" className="grid gap-3">
                  {LEVELS.map((l) => (
                    <OptionCard key={l.value} selected={draft.skill_level === l.value} onSelect={() => set("skill_level", l.value)}>
                      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                        <l.icon className="size-5" />
                      </span>
                      <span>
                        <span className="block font-semibold">{l.title}</span>
                        <span className="mt-0.5 block text-sm text-muted-foreground">{l.text}</span>
                      </span>
                    </OptionCard>
                  ))}
                </div>
              </>
            )}

            {step === 1 && (
              <>
                <h2 id="step-1" className="mb-4 font-display text-xl font-semibold">Куда хотите прийти?</h2>
                {paths.error && !paths.data ? (
                  <ErrorAlert message={paths.error} onRetry={paths.reload} />
                ) : !paths.data ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Array.from({ length: 4 }, (_, i) => (
                      <Skeleton key={i} className="h-28 rounded-2xl" />
                    ))}
                  </div>
                ) : (
                  <div role="radiogroup" aria-labelledby="step-1" className="grid gap-3 sm:grid-cols-2">
                    {paths.data.map((p) => (
                      <OptionCard key={p.slug} selected={draft.path_slug === p.slug} onSelect={() => set("path_slug", p.slug)}>
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 font-semibold">
                            <Compass className="size-4 text-primary" />
                            {p.title}
                          </span>
                          <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">{p.description}</span>
                          <span className="mt-3 flex -space-x-1.5">
                            {p.nodes.slice(0, 6).map((n) => (
                              <CourseIcon key={n.slug} icon={n.language === "algorithms" ? "algorithms" : n.language} color={n.color} size="sm" className="ring-2 ring-card" />
                            ))}
                          </span>
                        </span>
                      </OptionCard>
                    ))}
                    <OptionCard selected={draft.path_slug === null} onSelect={() => set("path_slug", null)}>
                      <span>
                        <span className="block font-semibold">Пока не знаю</span>
                        <span className="mt-1 block text-sm text-muted-foreground">Подберём путь по выбранному языку, сменить его можно в любой момент.</span>
                      </span>
                    </OptionCard>
                  </div>
                )}
                <div className="mt-6 space-y-1.5">
                  <Label htmlFor="goal" className="flex items-center gap-1.5">
                    <Target className="size-4 text-primary" /> Своими словами (необязательно)
                  </Label>
                  <Input
                    id="goal"
                    maxLength={300}
                    value={draft.goal}
                    onChange={(e) => set("goal", e.target.value)}
                    placeholder="Например: устроиться junior-разработчиком к лету"
                    className="h-11"
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <h2 id="step-2" className="mb-4 font-display text-xl font-semibold">С какого языка начнём?</h2>
                <div role="radiogroup" aria-labelledby="step-2" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {LANGS.map((lang) => {
                    const d = DIRECTIONS.find((x) => x.key === lang)!;
                    const selected = draft.preferred_language === lang;
                    return (
                      <button
                        key={lang}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => set("preferred_language", lang)}
                        className={cn(
                          "flex flex-col items-center gap-2 rounded-2xl border bg-card p-4 text-center transition-all hover:border-primary/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                          selected && "border-primary bg-primary/5 ring-1 ring-primary/40",
                        )}
                      >
                        <CourseIcon icon={lang} color={d.color} />
                        <span className="font-semibold">{d.label}</span>
                        <span className="text-xs leading-snug text-muted-foreground">{d.blurb}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <h2 id="step-3" className="mb-4 font-display text-xl font-semibold">Сколько XP в день ставим целью?</h2>
                <div role="radiogroup" aria-labelledby="step-3" className="grid gap-3 sm:grid-cols-2">
                  {GOALS.map((g) => (
                    <OptionCard key={g.xp} selected={draft.daily_goal_xp === g.xp} onSelect={() => set("daily_goal_xp", g.xp)}>
                      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-xp/15 text-highlight-foreground dark:text-xp">
                        <Timer className="size-5" />
                      </span>
                      <span>
                        <span className="block font-semibold">
                          {g.title} · <span className="tabular-nums">{g.xp} XP</span>
                        </span>
                        <span className="mt-0.5 block text-sm text-muted-foreground">{g.text}</span>
                      </span>
                    </OptionCard>
                  ))}
                </div>
                <p className="mt-4 text-sm text-muted-foreground">
                  Урок приносит 10–20 XP, задача — 20–80 XP. Выполняйте цель каждый день, чтобы не терять серию.
                </p>
              </>
            )}
          </motion.section>
        </AnimatePresence>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3 border-t pt-6">
        {step > 0 ? (
          <Button variant="ghost" onClick={() => go(step - 1)} disabled={saving}>
            <ArrowLeft /> Назад
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => void finish(true)} disabled={saving} className="text-muted-foreground">
            Пропустить
          </Button>
        )}
        <Button size="lg" className="ml-auto" disabled={saving} onClick={() => (last ? void finish() : go(step + 1))}>
          {saving && <Loader2 className="animate-spin" />}
          {last ? "Начать обучение" : "Далее"}
          {!saving && <ArrowRight />}
        </Button>
      </div>
    </div>
  );
}
