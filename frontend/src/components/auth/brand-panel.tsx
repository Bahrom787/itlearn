import { Braces, Database, GitBranch, Sparkles, Terminal } from "lucide-react";

const TRACKS = [
  { icon: Braces, label: "JavaScript · TypeScript · React" },
  { icon: Terminal, label: "Python" },
  { icon: Database, label: "SQL" },
  { icon: GitBranch, label: "Git" },
];

/** Decorative right-hand panel of the auth screens. */
export function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-gradient-to-br from-primary via-[oklch(0.45_0.2_270)] to-[oklch(0.35_0.14_220)] p-12 text-primary-foreground lg:flex lg:flex-col">
      <div className="bg-grid absolute inset-0 opacity-15 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" aria-hidden />
      <div className="absolute -right-32 -top-32 size-96 rounded-full bg-xp/25 blur-3xl" aria-hidden />
      <div className="absolute -bottom-40 -left-20 size-96 rounded-full bg-chart-2/25 blur-3xl" aria-hidden />

      <div className="relative mt-auto max-w-lg">
        <div className="flex flex-wrap gap-2">
          {TRACKS.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-sm backdrop-blur">
              <s.icon className="size-3.5" />
              {s.label}
            </span>
          ))}
        </div>
        <h2 className="mt-6 font-display text-4xl font-semibold leading-tight tracking-tight">Пишите код с первого урока</h2>
        <p className="mt-4 text-lg text-primary-foreground/80">
          Короткая теория, задание в редакторе и мгновенная проверка тестами. Ошибся — ИИ-преподаватель объяснит, в чём дело, и даст подсказку, а не готовый ответ.
        </p>

        <figure className="mt-10 rounded-2xl border border-white/15 bg-white/10 p-6 font-mono text-sm backdrop-blur">
          <div className="flex items-center gap-2 text-primary-foreground/60">
            <Sparkles className="size-4 text-xp" /> ИИ-преподаватель
          </div>
          <blockquote className="mt-3 font-sans text-base text-primary-foreground/90">
            «Тест упал на пустом списке. Что вернёт ваша функция, если цикл не выполнится ни разу?»
          </blockquote>
          <figcaption className="mt-3 font-sans text-sm text-primary-foreground/60">Подсказка вместо готового решения</figcaption>
        </figure>
      </div>
    </aside>
  );
}
