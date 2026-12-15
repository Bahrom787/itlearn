import {
  ArrowRight,
  Award,
  Bot,
  BookOpenText,
  CalendarCheck,
  CheckCheck,
  Code2,
  FolderKanban,
  Map,
  MessagesSquare,
  Sparkles,
  Zap,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CourseIcon } from "@/components/blocks/course-icon";
import { HeroEditor } from "@/components/landing/hero-editor";
import { InView } from "@/components/landing/in-view";
import { HeroActions, LandingNav } from "@/components/landing/landing-nav";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { DIRECTIONS } from "@/lib/core/labels";

export const metadata: Metadata = {
  title: { absolute: "ITLearn — программирование с ИИ-преподавателем" },
};

const STEPS = [
  {
    icon: BookOpenText,
    title: "Короткая теория",
    text: "Одна идея за урок, живые примеры и мини-тест, чтобы проверить понимание до практики.",
    accent: "var(--chart-1)",
  },
  {
    icon: Code2,
    title: "Код прямо в браузере",
    text: "Полноценный редактор с подсветкой и автодополнением. Ничего не нужно устанавливать.",
    accent: "var(--chart-2)",
  },
  {
    icon: CheckCheck,
    title: "Автопроверка",
    text: "Решение прогоняется по тестам в изолированной песочнице. Видно, какой случай не прошёл и почему.",
    accent: "var(--chart-5)",
  },
  {
    icon: Bot,
    title: "Подсказка от ИИ",
    text: "Застряли — ИИ-преподаватель задаст наводящий вопрос или укажет на ошибку, но не напишет код за вас.",
    accent: "var(--chart-4)",
  },
];

const FEATURES = [
  { icon: Zap, title: "Опыт и уровни", text: "XP за уроки, задачи и проекты. Дневная цель и серия занятий помогают не бросить.", tone: "text-xp bg-xp/15" },
  { icon: Award, title: "Достижения", text: "Больше двадцати наград: от первой решённой задачи до месяца занятий без пропусков.", tone: "text-chart-4 bg-chart-4/15" },
  { icon: CalendarCheck, title: "Задача дня", text: "Каждый день новая задача с бонусным опытом. Сложность меняется по дням недели.", tone: "text-streak bg-streak/15" },
  { icon: FolderKanban, title: "Мини-проекты", text: "Небольшие приложения из нескольких шагов: каждый шаг проверяется отдельно.", tone: "text-chart-2 bg-chart-2/15" },
  { icon: MessagesSquare, title: "Собеседования", text: "Вопросы с разбором, алгоритмические задачи и пробное интервью с ИИ.", tone: "text-primary bg-primary/15" },
  { icon: Map, title: "Дорожная карта", text: "Наглядный путь от первого курса до уровня junior и персональный план на недели.", tone: "text-success bg-success/15" },
];

export default function LandingPage() {
  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <LandingNav />

      {/* Hero */}
      <section className="relative">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_60%_60%_at_50%_30%,black,transparent)]" aria-hidden />
        <div className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[34rem] w-[60rem] -translate-x-1/2 rounded-full bg-gradient-to-br from-primary/25 via-chart-2/10 to-transparent blur-3xl" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-16 px-4 pb-24 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <InView>
            <span className="inline-flex items-center gap-2 rounded-full border bg-card/70 px-3 py-1 text-sm text-muted-foreground backdrop-blur">
              <Sparkles className="size-4 text-primary" /> Учебная платформа с ИИ-наставником
            </span>
            <h1 className="mt-6 font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              Программирование, которое{" "}
              <span className="bg-gradient-to-r from-primary via-chart-2 to-chart-4 bg-clip-text text-transparent">понимаешь</span>, а не заучиваешь
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground">
              Читаете короткий урок, пишете код в браузере, тесты сразу показывают результат. Если что-то не выходит, ИИ-преподаватель подскажет направление — а
              решение вы найдёте сами.
            </p>
            <div className="mt-8">
              <HeroActions />
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <li className="flex items-center gap-1.5">
                <CheckCheck className="size-4 text-success" /> 9 направлений
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCheck className="size-4 text-success" /> Проверка кода за секунды
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCheck className="size-4 text-success" /> Бесплатно
              </li>
            </ul>
          </InView>
          <InView delay={0.15} className="relative mx-auto w-full max-w-lg pb-10 lg:pb-0">
            <HeroEditor />
          </InView>
        </div>
      </section>

      {/* Directions */}
      <section id="directions" className="scroll-mt-20 border-y bg-muted/30 py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <InView className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">Направления</p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">От первой веб-страницы до алгоритмов</h2>
            <p className="mt-3 text-muted-foreground">Выберите, с чего начать: курсы связаны между собой, а дорожная карта подскажет, что изучать дальше.</p>
          </InView>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {DIRECTIONS.map((d, i) => (
              <InView key={d.key} delay={(i % 3) * 0.06}>
                <div
                  className="group relative flex items-center gap-4 overflow-hidden rounded-2xl border bg-card p-5 transition-all hover:-translate-y-0.5 hover:shadow-lg"
                  style={{ backgroundImage: `linear-gradient(120deg, color-mix(in oklch, ${d.color} 10%, transparent), transparent 60%)` }}
                >
                  <CourseIcon icon={d.key} color={d.color} size="lg" />
                  <div>
                    <h3 className="font-display text-lg font-semibold">{d.label}</h3>
                    <p className="text-sm text-muted-foreground">{d.blurb}</p>
                  </div>
                </div>
              </InView>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20 py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <InView className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">Как это устроено</p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Каждый урок — маленький цикл практики</h2>
          </InView>
          <ol className="relative mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            <div className="pointer-events-none absolute left-0 right-0 top-8 hidden h-px bg-gradient-to-r from-transparent via-border to-transparent lg:block" aria-hidden />
            {STEPS.map((s, i) => (
              <InView key={s.title} delay={i * 0.08}>
                <li className="relative flex h-full flex-col rounded-2xl border bg-card p-6 shadow-sm">
                  <span
                    className="grid size-14 place-items-center rounded-2xl text-white shadow-lg"
                    style={{ background: `linear-gradient(135deg, ${s.accent}, color-mix(in oklch, ${s.accent} 60%, black))` }}
                  >
                    <s.icon className="size-6" />
                  </span>
                  <span className="mt-5 font-mono text-xs text-muted-foreground">шаг {i + 1}</span>
                  <h3 className="mt-1 font-display text-lg font-semibold">{s.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{s.text}</p>
                </li>
              </InView>
            ))}
          </ol>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-20 border-t bg-muted/30 py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <InView className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">Возможности</p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Мотивация встроена в процесс</h2>
            <p className="mt-3 text-muted-foreground">Прогресс виден каждый день, а практика не ограничивается уроками.</p>
          </InView>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <InView key={f.title} delay={(i % 3) * 0.06}>
                <div className="h-full rounded-2xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-md">
                  <span className={`grid size-12 place-items-center rounded-xl ${f.tone}`}>
                    <f.icon className="size-6" />
                  </span>
                  <h3 className="mt-5 font-display text-lg font-semibold">{f.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{f.text}</p>
                </div>
              </InView>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <InView>
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[oklch(0.45_0.2_270)] to-[oklch(0.38_0.13_215)] px-6 py-16 text-center text-primary-foreground shadow-2xl shadow-primary/25 sm:px-12">
              <div className="bg-grid absolute inset-0 opacity-15 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" aria-hidden />
              <div className="absolute -left-20 -top-20 size-72 rounded-full bg-chart-2/30 blur-3xl" aria-hidden />
              <div className="absolute -bottom-24 -right-16 size-72 rounded-full bg-xp/25 blur-3xl" aria-hidden />
              <div className="relative mx-auto max-w-2xl">
                <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Первая задача решается за 10 минут</h2>
                <p className="mt-4 text-lg text-white/80">Создайте аккаунт, выберите направление — и через пару минут вы уже пишете код.</p>
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  <Button asChild size="lg" className="bg-white text-[oklch(0.3_0.12_262)] hover:bg-white/90">
                    <Link href="/register">
                      Создать аккаунт <ArrowRight />
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white">
                    <Link href="/login">Войти</Link>
                  </Button>
                </div>
              </div>
            </div>
          </InView>
        </div>
      </section>

      <footer className="border-t py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm text-muted-foreground sm:flex-row sm:px-6">
          <Logo />
          <p>Учебный контент ITLearn написан командой платформы. ИИ помогает понять, а не списать.</p>
        </div>
      </footer>
    </div>
  );
}
