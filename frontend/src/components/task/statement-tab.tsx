import { CalendarCheck, CheckCircle2, Clock, Code2, EyeOff, FlaskConical, Hash, Repeat2 } from "lucide-react";

import { Markdown } from "@/components/blocks/markdown";
import type { TaskDetail } from "@/lib/practice-types";
import { categoryLabel, formatDateTime } from "@/lib/practice/format";

import { DifficultyBadge, InterviewBadge, XpBadge } from "./badges";
import { TestsPreview } from "./result-panel";

export function StatementTab({ task }: { task: TaskDetail }) {
  const entry = task.spec.function || task.spec.class || task.spec.component;
  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-semibold leading-tight tracking-tight">{task.title}</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <DifficultyBadge difficulty={task.difficulty} />
          <XpBadge xp={task.reward} />
          {task.reward < task.xp && !task.solved && (
            <span className="text-xs text-muted-foreground" title="Подсказки снижают награду">
              из {task.xp} XP
            </span>
          )}
          {task.daily && task.daily_bonus > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-streak/15 px-2.5 py-0.5 text-xs font-medium text-streak ring-1 ring-inset ring-streak/30">
              <CalendarCheck className="size-3" aria-hidden />
              Задача дня +{task.daily_bonus} XP
            </span>
          )}
          {task.interview && <InterviewBadge />}
          {task.solved && (
            <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-0.5 text-xs font-medium text-success ring-1 ring-inset ring-success/25">
              <CheckCircle2 className="size-3" aria-hidden />
              Решена
            </span>
          )}
        </div>
        <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          <div className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden />
            <dt className="sr-only">Время</dt>
            <dd>~{task.minutes} мин</dd>
          </div>
          {task.category && (
            <div className="inline-flex items-center gap-1">
              <Hash className="size-3.5" aria-hidden />
              <dt className="sr-only">Категория</dt>
              <dd>{categoryLabel(task.category)}</dd>
            </div>
          )}
          <div className="inline-flex items-center gap-1">
            <Repeat2 className="size-3.5" aria-hidden />
            <dt className="sr-only">Попытки</dt>
            <dd>Отправок: {task.attempts}</dd>
          </div>
          {task.solved_at && (
            <div className="inline-flex items-center gap-1">
              <CheckCircle2 className="size-3.5" aria-hidden />
              <dt className="sr-only">Решена</dt>
              <dd>{formatDateTime(task.solved_at)}</dd>
            </div>
          )}
        </dl>
        {task.revealed && !task.solved && (
          <p className="mt-3 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground/90">
            Вы открыли эталонное решение: за эту задачу XP не начисляется, но решить её всё равно полезно.
          </p>
        )}
      </div>

      <Markdown>{task.statement || "_Условие не заполнено._"}</Markdown>

      {entry && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <Code2 className="size-4 text-primary" aria-hidden />
          {task.spec.class ? "Класс" : task.spec.component ? "Компонент" : "Функция"}:
          <code className="font-mono text-[13px] font-medium">{entry}</code>
        </div>
      )}

      {(task.tests.length > 0 || task.hidden_tests > 0) && (
        <section aria-labelledby="examples-title" className="space-y-2">
          <h3 id="examples-title" className="flex items-center gap-2 font-semibold">
            <FlaskConical className="size-4 text-primary" aria-hidden />
            Примеры
          </h3>
          {task.tests.length > 0 ? (
            <TestsPreview tests={task.tests.slice(0, 3)} hidden={task.hidden_tests} />
          ) : (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <EyeOff className="size-4" aria-hidden />
              Все тесты скрытые ({task.hidden_tests}): ориентируйтесь на условие.
            </p>
          )}
        </section>
      )}

      {task.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {task.tags.map((t) => (
            <span key={t} className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              #{t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
