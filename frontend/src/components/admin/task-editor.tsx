"use client";

import {
  BookOpenText,
  Braces,
  ChevronDown,
  Code2,
  EyeOff,
  FlaskConical,
  Languages,
  Lightbulb,
  Loader2,
  Plus,
  ServerCrash,
  Trash2,
  WandSparkles,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/blocks/confirm-dialog";
import { CodeEditor } from "@/components/editor/code-editor";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TaskMode, TestCase, ValidateResponse } from "@/lib/admin-types";
import type { Difficulty, Language } from "@/lib/types";
import { cn } from "@/lib/utils";

import { adminApi, errorMessage, isStatus } from "./admin-api";
import { MarkdownEditor } from "./markdown-editor";
import { ErrorsAlert, Field, LANGUAGES, languageLabel, NumberInput, StringListEditor, TagInput } from "./shared";
import { TaskCheckResults } from "./task-check-results";
import {
  effectiveMode,
  parseSpec,
  parseTests,
  taskFormToContent,
  taskFormToProblem,
  validateTaskForm,
  VARIANT_LANGUAGES,
  XP_BY_DIFFICULTY,
  type TaskFieldErrors,
  type TaskForm,
} from "./task-form";
import { ALLOWED_MODES, blankTest, describeTest, MODE_LABELS, TEMPLATES, type TaskTemplate } from "./task-templates";

export type { TaskForm } from "./task-form";

const MODE_HELP: Record<TaskMode, string> = {
  function: "Каждый тест: args (или args_expr) и expected (или expected_expr). spec.function — имя функции.",
  class: "Каждый тест: ops — список [метод, [аргументы]] (первый — конструктор) и expected той же длины. spec.class — имя класса.",
  io: "Каждый тест: stdin и expected_stdout. Пробелы в конце строк не важны.",
  render: "Каждый тест: props, events и непустой checks. spec.component — имя компонента.",
  checks: "Каждый тест: непустой checks — проверки селекторов (HTML) или свойств (CSS, разметка в spec.html).",
  query: "spec.setup — таблицы и данные. Каждый тест: expected {columns?, rows}, можно setup и check.",
  shell: "spec.setup — подготовка репозитория. Каждый тест: checks из {cmd, expected | contains | exit_code}.",
};

const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: "easy", label: "Лёгкая" },
  { value: "medium", label: "Средняя" },
  { value: "hard", label: "Сложная" },
];

function isPristine(f: TaskForm): boolean {
  if (!f.starter.trim() && !f.solution.trim()) return true;
  return Object.values(TEMPLATES)
    .flat()
    .some((t) => t.starter === f.starter && t.solution === f.solution);
}

function applyTemplate(f: TaskForm, t: TaskTemplate, withCode: boolean): TaskForm {
  return {
    ...f,
    specText: JSON.stringify(t.spec, null, 2),
    testsText: JSON.stringify(t.tests, null, 2),
    ...(withCode ? { starter: t.starter, solution: t.solution } : {}),
  };
}

function TabDot({ show }: { show: boolean }) {
  return show ? <span className="size-1.5 rounded-full bg-destructive" aria-label="есть ошибки" /> : null;
}

function JsonPane({
  label,
  value,
  onChange,
  error,
  modelKey,
  height,
  actions,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  modelKey: string;
  height: number;
  actions?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <div className="ml-auto flex items-center gap-1">{actions}</div>
      </div>
      <div className={cn("overflow-hidden rounded-xl border", error && "border-destructive")} style={{ height }}>
        <CodeEditor value={value} onChange={onChange} language="json" modelKey={modelKey} fontSize={13} />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function TestsList({ tests, mode, onChange }: { tests: TestCase[]; mode: TaskMode; onChange: (t: TestCase[]) => void }) {
  if (!tests.length) return <p className="text-sm text-muted-foreground">Тестов пока нет.</p>;
  return (
    <ul className="divide-y rounded-xl border">
      {tests.map((t, i) => (
        <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
          <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{t.name || `Тест ${i + 1}`}</div>
            <div className="truncate font-mono text-xs text-muted-foreground">{describeTest(t, mode)}</div>
          </div>
          <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <EyeOff className="size-3.5" />
            скрытый
            <Switch checked={Boolean(t.hidden)} onCheckedChange={(v) => onChange(tests.map((x, j) => (j === i ? { ...x, hidden: v } : x)))} />
          </label>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Удалить тест" onClick={() => onChange(tests.filter((_, j) => j !== i))}>
            <Trash2 />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Editor of a practice task (lesson task or standalone problem): meta, statement, starter and
 * reference solution, hints and tags, spec/tests JSON with templates per language, other-language
 * variants, and "Проверить задачу" (POST /admin/tasks/validate) with per-test results.
 */
export function TaskEditor({
  value,
  onChange,
  variant = "lesson",
  modelKey = "task",
  errors,
}: {
  value: TaskForm;
  onChange: (next: TaskForm) => void;
  variant?: "lesson" | "problem";
  /** Distinct per editor on the page: keys Monaco models. */
  modelKey?: string;
  /** Errors to show next to fields (usually after a save attempt). */
  errors?: TaskFieldErrors;
}) {
  const f = value;
  const set = <K extends keyof TaskForm>(k: K, v: TaskForm[K]) => onChange({ ...f, [k]: v });
  const [tab, setTab] = React.useState("statement");
  const [pendingTemplate, setPendingTemplate] = React.useState<{ t: TaskTemplate; withCode: boolean } | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [check, setCheck] = React.useState<{ result?: ValidateResponse; errors?: string[]; unavailable?: string; key: string } | null>(null);

  const spec = React.useMemo(() => parseSpec(f.specText), [f.specText]);
  const tests = React.useMemo(() => parseTests(f.testsText), [f.testsText]);
  const mode = effectiveMode(f.language, spec.value);
  const e = errors ?? {};
  const live = { spec: spec.error, tests: tests.error };
  const variantsAllowed = (VARIANT_LANGUAGES as readonly string[]).includes(f.language) && ["function", "class", "io"].includes(mode);
  const formKey = JSON.stringify(f);

  function changeLanguage(lang: Language) {
    if (lang === f.language) return;
    const next = { ...f, language: lang };
    if (isPristine(f)) {
      onChange(applyTemplate(next, TEMPLATES[lang][0], true));
      toast.info(`Подставлен пример задачи для ${languageLabel(lang)}`);
    } else {
      onChange(next);
      if (!ALLOWED_MODES[lang].includes(mode)) toast.warning(`Режим «${MODE_LABELS[mode]}» недоступен для ${languageLabel(lang)} — выберите шаблон тестов`);
    }
  }

  function chooseTemplate(t: TaskTemplate, withCode: boolean) {
    const empty = (tests.value?.length ?? 0) === 0;
    if (empty && (!withCode || isPristine(f))) onChange(applyTemplate(f, t, withCode));
    else setPendingTemplate({ t, withCode });
  }

  function setTests(list: TestCase[]) {
    set("testsText", JSON.stringify(list, null, 2));
  }

  function formatJson() {
    const next = { ...f };
    if (spec.value) next.specText = JSON.stringify(spec.value, null, 2);
    if (tests.value) next.testsText = JSON.stringify(tests.value, null, 2);
    onChange(next);
  }

  async function runCheck() {
    const clientErrors = validateTaskForm(f, { problem: variant === "problem" });
    const list = Object.values(clientErrors).filter(Boolean) as string[];
    if (list.length) {
      setCheck({ errors: list, key: formKey });
      return;
    }
    setChecking(true);
    try {
      const task = variant === "problem" ? taskFormToProblem(f) : taskFormToContent(f);
      const result = await adminApi.post<ValidateResponse>("/tasks/validate", { task });
      setCheck({ result, key: formKey });
      if (result.ok) toast.success("Задача прошла проверку");
      else toast.error("Задача не прошла проверку");
    } catch (err) {
      if (isStatus(err, 503)) setCheck({ unavailable: errorMessage(err), key: formKey });
      else {
        setCheck({ errors: [errorMessage(err)], key: formKey });
        toast.error(errorMessage(err));
      }
    } finally {
      setChecking(false);
    }
  }

  const otherLangs = VARIANT_LANGUAGES.filter((l) => l !== f.language);

  return (
    <div className="space-y-5">
      {/* meta */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Название задачи" error={e.title} className="sm:col-span-2 lg:col-span-3">
          <Input value={f.title} onChange={(ev) => set("title", ev.target.value)} placeholder="Например: Сумма двух" aria-invalid={!!e.title || undefined} />
        </Field>
        <Field label="Язык">
          <Select value={f.language} onValueChange={(v) => changeLanguage(v as Language)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map((l) => (
                <SelectItem key={l} value={l}>
                  {languageLabel(l)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Сложность">
          <Select value={f.difficulty} onValueChange={(v) => set("difficulty", v as Difficulty)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DIFFICULTIES.map((d) => (
                <SelectItem key={d.value} value={d.value}>
                  {d.label} · {XP_BY_DIFFICULTY[d.value]} XP
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Минут" error={e.minutes}>
            <NumberInput value={f.minutes} onChange={(v) => set("minutes", v)} min={1} max={240} invalid={!!e.minutes} />
          </Field>
          <Field label="XP" error={e.xp}>
            <NumberInput value={f.xp} onChange={(v) => set("xp", v)} min={0} max={500} placeholder={`авто ${XP_BY_DIFFICULTY[f.difficulty]}`} invalid={!!e.xp} />
          </Field>
        </div>
        {variant === "problem" && (
          <>
            <Field label="Slug задачи" error={e.slug} hint="Адрес: /problems/<slug>" className="sm:col-span-1 lg:col-span-2">
              <Input value={f.slug} onChange={(ev) => set("slug", ev.target.value.toLowerCase())} placeholder="two-sum" className="font-mono" aria-invalid={!!e.slug || undefined} />
            </Field>
            <Field label="Категория" error={e.category} hint="algorithms, data-structures, sql, web…" className="lg:col-span-2">
              <Input value={f.category} onChange={(ev) => set("category", ev.target.value.toLowerCase())} className="font-mono" list="admin-problem-categories" aria-invalid={!!e.category || undefined} />
              <datalist id="admin-problem-categories">
                {["algorithms", "data-structures", "strings", "arrays", "python", "javascript", "typescript", "sql", "web", "react", "git"].map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <label className="flex items-center gap-3 self-end rounded-lg border px-3 py-2 text-sm lg:col-span-2">
              <Switch checked={f.interview} onCheckedChange={(v) => set("interview", v)} />
              Типична для собеседований
            </label>
          </>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center gap-2">
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="statement">
              <BookOpenText />
              Условие
              <TabDot show={!!e.statement} />
            </TabsTrigger>
            <TabsTrigger value="code">
              <Code2 />
              Код
              <TabDot show={!!e.solution} />
            </TabsTrigger>
            <TabsTrigger value="tests">
              <FlaskConical />
              Тесты
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px] tabular-nums">
                {tests.value?.length ?? "?"}
              </Badge>
              <TabDot show={!!(e.spec || e.tests || live.spec || live.tests)} />
            </TabsTrigger>
            <TabsTrigger value="hints">
              <Lightbulb />
              Подсказки и теги
              <TabDot show={!!e.hints} />
            </TabsTrigger>
            {(variantsAllowed || f.variantsText.trim() !== "{}") && (
              <TabsTrigger value="variants">
                <Languages />
                Другие языки
                <TabDot show={!!e.variants} />
              </TabsTrigger>
            )}
          </TabsList>
          <Button type="button" className="ml-auto" variant="secondary" onClick={() => void runCheck()} disabled={checking}>
            {checking ? <Loader2 className="animate-spin" /> : <FlaskConical />}
            Проверить задачу
          </Button>
        </div>

        <TabsContent value="statement" className="space-y-2">
          <MarkdownEditor
            value={f.statement}
            onChange={(v) => set("statement", v)}
            codeLanguage={f.language}
            minHeight={320}
            invalid={!!e.statement}
            placeholder={"Опишите задачу: что дано, что вернуть.\n\n**Пример:** `two_sum([2, 7, 11, 15], 9)` → `[0, 1]`\n\n**Ограничения:** …"}
          />
          {e.statement && <p className="text-xs text-destructive">{e.statement}</p>}
        </TabsContent>

        <TabsContent value="code">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">Заготовка — видит ученик</div>
              <div className="h-80 overflow-hidden rounded-xl border">
                <CodeEditor value={f.starter} onChange={(v) => set("starter", v)} language={f.language} modelKey={`${modelKey}-starter`} fontSize={13} />
              </div>
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">Эталонное решение — ученику не показывается</div>
              <div className={cn("h-80 overflow-hidden rounded-xl border", e.solution && "border-destructive")}>
                <CodeEditor value={f.solution} onChange={(v) => set("solution", v)} language={f.language} modelKey={`${modelKey}-solution`} fontSize={13} />
              </div>
              {e.solution && <p className="text-xs text-destructive">{e.solution}</p>}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="tests" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2 text-sm">
            <span className="text-muted-foreground">Режим проверки:</span>
            <Badge variant={ALLOWED_MODES[f.language].includes(mode) ? "secondary" : "destructive"}>
              {MODE_LABELS[mode] ?? mode} <span className="font-mono opacity-70">({mode})</span>
            </Badge>
            <span className="text-xs text-muted-foreground">{MODE_HELP[mode]}</span>
            <div className="ml-auto flex flex-wrap gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="sm">
                    <WandSparkles />
                    Шаблон
                    <ChevronDown />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  <DropdownMenuLabel>Spec, тесты и код-пример</DropdownMenuLabel>
                  {TEMPLATES[f.language].map((t) => (
                    <DropdownMenuItem key={t.id} onSelect={() => chooseTemplate(t, true)}>
                      {t.label}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Только spec и тесты</DropdownMenuLabel>
                  {TEMPLATES[f.language].map((t) => (
                    <DropdownMenuItem key={t.id + "-tests"} onSelect={() => chooseTemplate(t, false)}>
                      {t.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button type="button" variant="outline" size="sm" disabled={!tests.value} onClick={() => tests.value && setTests([...tests.value, blankTest(mode)])}>
                <Plus />
                Тест
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={!spec.value && !tests.value} onClick={formatJson}>
                <Braces />
                Форматировать
              </Button>
            </div>
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="space-y-4">
              <JsonPane label="spec — как проверять (JSON)" value={f.specText} onChange={(v) => set("specText", v)} error={live.spec ?? e.spec} modelKey={`${modelKey}-spec`} height={220} />
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-muted-foreground">Список тестов</div>
                {tests.value ? <TestsList tests={tests.value} mode={mode} onChange={setTests} /> : <p className="text-sm text-muted-foreground">Исправьте JSON тестов, чтобы увидеть список.</p>}
              </div>
            </div>
            <JsonPane label="tests — массив тестов (JSON)" value={f.testsText} onChange={(v) => set("testsText", v)} error={live.tests ?? e.tests} modelKey={`${modelKey}-tests`} height={480} />
          </div>
        </TabsContent>

        <TabsContent value="hints" className="grid gap-6 lg:grid-cols-2">
          <Field label="Подсказки — от лёгкого намёка к почти готовому шагу (до 6)" error={e.hints}>
            <StringListEditor value={f.hints} onChange={(v) => set("hints", v)} placeholder="Подумайте, что нужно запомнить при проходе по списку…" addLabel="Подсказка" max={6} multiline />
          </Field>
          <Field label="Теги — темы задачи" hint="Например: массивы, хеш-таблица, рекурсия">
            <TagInput value={f.tags} onChange={(v) => set("tags", v)} />
          </Field>
        </TabsContent>

        <TabsContent value="variants" className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Та же задача на других языках с теми же тестами: у каждого языка свои starter и solution, а function/class — если имя отличается (например,{" "}
            <code className="font-mono">twoSum</code> вместо <code className="font-mono">two_sum</code>). Оставьте <code className="font-mono">{"{}"}</code>, если не нужно.
          </p>
          {!variantsAllowed && <ErrorsAlert title="Варианты недоступны" errors={["Другие языки возможны только для задач-функций, классов и ввода/вывода на Python, JavaScript и TypeScript."]} />}
          <JsonPane
            label="variants (JSON)"
            value={f.variantsText}
            onChange={(v) => set("variantsText", v)}
            error={e.variants}
            modelKey={`${modelKey}-variants`}
            height={360}
            actions={otherLangs.map((l) => (
              <Button
                key={l}
                type="button"
                variant="outline"
                size="sm"
                disabled={!variantsAllowed}
                onClick={() => {
                  let current: Record<string, unknown> = {};
                  try {
                    current = JSON.parse(f.variantsText || "{}") as Record<string, unknown>;
                  } catch {
                    return toast.error("Сначала исправьте JSON вариантов");
                  }
                  const tpl = TEMPLATES[l].find((t) => t.mode === mode);
                  const name = mode === "class" ? spec.value?.class : spec.value?.function;
                  const camel = typeof name === "string" ? name.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()) : undefined;
                  const item: Record<string, unknown> = { starter: tpl?.starter ?? "", solution: "" };
                  if (mode === "function" && camel && l !== "python") item.function = camel;
                  set("variantsText", JSON.stringify({ ...current, [l]: item }, null, 2));
                }}
              >
                <Plus />
                {languageLabel(l)}
              </Button>
            ))}
          />
        </TabsContent>
      </Tabs>

      {(checking || check) && (
        <div className="space-y-3 rounded-2xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <FlaskConical className="size-4 text-primary" />
            Проверка задачи
            {checking && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
          </div>
          {checking && !check && <p className="text-sm text-muted-foreground">Запускаем эталонное решение и заготовку на всех тестах, включая скрытые…</p>}
          {check?.unavailable && (
            <Alert variant="destructive">
              <ServerCrash />
              <AlertTitle>Песочница недоступна</AlertTitle>
              <AlertDescription>{check.unavailable}. Задачу можно сохранить, но проверить её сейчас нельзя.</AlertDescription>
            </Alert>
          )}
          {check?.errors && <ErrorsAlert title="Задачу нельзя проверить" errors={check.errors} />}
          {check?.result && <TaskCheckResults result={check.result} stale={check.key !== formKey} />}
        </div>
      )}

      <ConfirmDialog
        open={pendingTemplate !== null}
        onOpenChange={(o) => !o && setPendingTemplate(null)}
        title={`Заменить шаблоном «${pendingTemplate?.t.label ?? ""}»?`}
        description={
          pendingTemplate?.withCode
            ? "Текущие spec, тесты, заготовка и решение будут заменены примером. Это действие нельзя отменить."
            : "Текущие spec и тесты будут заменены примером. Это действие нельзя отменить."
        }
        confirmLabel="Заменить"
        onConfirm={() => {
          if (pendingTemplate) onChange(applyTemplate(f, pendingTemplate.t, pendingTemplate.withCode));
          setPendingTemplate(null);
        }}
      />
    </div>
  );
}
