"use client";

import {
  BookKey,
  Bot,
  Check,
  CloudOff,
  FileText,
  History,
  Lightbulb,
  Loader2,
  Lock,
  MonitorPlay,
  Play,
  RotateCcw,
  Send,
  TerminalSquare,
} from "lucide-react";
import * as React from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/blocks/confirm-dialog";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { CodeEditor } from "@/components/editor/code-editor";
import { useAuth } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError, post, put } from "@/lib/api";
import type { AiStatus, RunResult, TaskDetail } from "@/lib/practice-types";
import { clearLocalDraft, initialDrafts, writeLocalDraft } from "@/lib/practice/drafts";
import { errorText, languageLabel } from "@/lib/practice/format";
import { useAiStatus, useApiGet, useDebouncedCallback, useIsDesktop } from "@/lib/practice/hooks";
import { announceRewards } from "@/lib/practice/rewards";
import { cn } from "@/lib/utils";

import { AiPanel } from "./ai-panel";
import { DifficultyBadge } from "./badges";
import { Celebration } from "./celebration";
import { HintsTab } from "./hints-tab";
import { LivePreview, hasLivePreview } from "./live-preview";
import { ResultPanel } from "./result-panel";
import { SolutionTab } from "./solution-tab";
import { StatementTab } from "./statement-tab";
import { SubmissionsTab } from "./submissions-tab";

export type TaskWorkspaceProps = {
  slug: string;
  /** full: fills the viewport under the app header (problem page). embedded: fixed height inside a page (lesson, project, daily). */
  variant?: "full" | "embedded";
  /** Called after the first successful submission (XP already awarded and the user refreshed). */
  onSolved?: (result: RunResult) => void;
  /** Called whenever the task detail is (re)loaded. */
  onTaskLoaded?: (task: TaskDetail) => void;
  /** Lesson context for "Объяснить тему". */
  courseSlug?: string;
  lessonSlug?: string;
  /** Extra content at the left of the toolbar (breadcrumb, back link). */
  toolbarStart?: React.ReactNode;
  className?: string;
};

type LeftTab = "statement" | "hints" | "submissions" | "solution";
type BottomTab = "result" | "preview" | "ai";
type SaveState = "idle" | "saving" | "saved" | "error";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl";

function heightClass(variant: "full" | "embedded") {
  return variant === "full" ? "lg:h-[calc(100dvh-4rem)]" : "lg:h-[min(860px,calc(100dvh-5rem))]";
}

function WorkspaceSkeleton({ variant }: { variant: "full" | "embedded" }) {
  return (
    <div className={cn("flex flex-col gap-3 p-3", heightClass(variant))} aria-busy aria-label="Загружаем задачу">
      <Skeleton className="h-10 w-full" />
      <div className="grid min-h-[60dvh] flex-1 gap-3 lg:grid-cols-[2fr_3fr]">
        <div className="space-y-3 rounded-xl border p-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/6" />
          <Skeleton className="h-28 w-full" />
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="min-h-60 flex-[3] rounded-xl" />
          <Skeleton className="min-h-32 flex-[2] rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/** Reusable task workspace: statement/hints/attempts/solution on the left, editor and results on the right. */
export function TaskWorkspace({ slug, variant = "embedded", ...rest }: TaskWorkspaceProps) {
  const { data: task, error, initialLoading, reload, mutate } = useApiGet<TaskDetail>(`/tasks/${encodeURIComponent(slug)}`);
  const onTaskLoaded = rest.onTaskLoaded;
  React.useEffect(() => {
    if (task) onTaskLoaded?.(task);
  }, [task, onTaskLoaded]);

  if (error && !task) {
    return (
      <div className={cn("p-4", rest.className)}>
        <ErrorAlert title="Не удалось загрузить задачу" message={error} onRetry={reload} />
      </div>
    );
  }
  if (initialLoading || !task) return <WorkspaceSkeleton variant={variant} />;
  return <Workspace key={task.slug} task={task} variant={variant} reload={reload} mutate={mutate} {...rest} />;
}

function PanelShell({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card shadow-sm", className)}>{children}</div>;
}

function ResizeHandle({ direction }: { direction: "horizontal" | "vertical" }) {
  return (
    <Separator
      className={cn(
        "group relative flex items-center justify-center outline-none",
        direction === "horizontal" ? "w-2.5" : "h-2.5",
      )}
    >
      <span
        className={cn(
          "rounded-full bg-border transition-colors group-data-[separator=active]:bg-primary group-data-[separator=focus]:bg-primary/70 group-data-[separator=hover]:bg-primary/50",
          direction === "horizontal" ? "h-10 w-1" : "h-1 w-10",
        )}
      />
    </Separator>
  );
}

function Workspace({
  task,
  variant,
  reload,
  mutate,
  onSolved,
  courseSlug,
  lessonSlug,
  toolbarStart,
  className,
}: Omit<TaskWorkspaceProps, "slug" | "onTaskLoaded"> & {
  task: TaskDetail;
  variant: "full" | "embedded";
  reload: () => void;
  mutate: (fn: (t: TaskDetail) => TaskDetail) => void;
}) {
  const { refresh } = useAuth();
  const isDesktop = useIsDesktop();
  const aiStatus: AiStatus | null = useAiStatus();
  const encoded = encodeURIComponent(task.slug);

  const [language, setLanguage] = React.useState(() => {
    const l = task.draft?.language;
    return l && task.languages.includes(l) ? l : task.language;
  });
  const [drafts, setDrafts] = React.useState<Record<string, string>>(() =>
    initialDrafts(task.slug, task.starters, task.languages, task.draft, task.language),
  );
  const code = drafts[language] ?? "";

  const [leftTab, setLeftTab] = React.useState<LeftTab>("statement");
  const [bottomTab, setBottomTab] = React.useState<BottomTab>("result");
  const [running, setRunning] = React.useState<"run" | "submit" | null>(null);
  const [result, setResult] = React.useState<RunResult | null>(null);
  const [runError, setRunError] = React.useState<string | null>(null);
  const [lastFailedId, setLastFailedId] = React.useState<string | null>(null);
  const [subsVersion, setSubsVersion] = React.useState(0);
  const [celebrate, setCelebrate] = React.useState<RunResult["rewards"] | null>(null);
  const [saveState, setSaveState] = React.useState<SaveState>("idle");
  const [confirmReset, setConfirmReset] = React.useState(false);
  const preview = hasLivePreview(language);
  const Heading = variant === "full" ? "h1" : "h3";

  // ------------------------------------------------------------------ drafts
  const saveDraft = useDebouncedCallback((lang: string, value: string) => {
    writeLocalDraft(task.slug, lang, value);
    setSaveState("saving");
    put(`/tasks/${encoded}/draft`, { code: value, language: lang }).then(
      () => setSaveState("saved"),
      () => setSaveState("error"),
    );
  }, 1200);

  const setCode = React.useCallback(
    (value: string) => {
      setDrafts((d) => ({ ...d, [language]: value }));
      saveDraft.call(language, value);
    },
    [language, saveDraft],
  );

  function switchLanguage(lang: string) {
    saveDraft.flush();
    setLanguage(lang);
    saveDraft.call(lang, drafts[lang] ?? task.starters[lang] ?? "");
  }

  function resetToStarter() {
    const starter = task.starters[language] ?? "";
    clearLocalDraft(task.slug, language);
    setDrafts((d) => ({ ...d, [language]: starter }));
    saveDraft.call(language, starter);
    toast("Код сброшен к начальному шаблону");
  }

  const loadCode = React.useCallback(
    (value: string, lang: string) => {
      const l = task.languages.includes(lang) ? lang : language;
      setLanguage(l);
      setDrafts((d) => ({ ...d, [l]: value }));
      saveDraft.call(l, value);
      toast("Код попытки загружен в редактор");
    },
    [task.languages, language, saveDraft],
  );

  // ------------------------------------------------------------------ run / submit
  const execute = React.useCallback(
    async (kind: "run" | "submit") => {
      if (running) return;
      setRunning(kind);
      setRunError(null);
      setBottomTab("result");
      try {
        const res = await post<RunResult>(`/tasks/${encoded}/${kind}`, { code, language });
        setResult(res);
        if (res.status !== "passed") setLastFailedId(res.submission_id);
        setSubsVersion((v) => v + 1);
        mutate((t) => ({
          ...t,
          attempts: res.attempts,
          solved: res.solved,
          status: res.solved ? "solved" : t.status === "new" && kind === "submit" ? "attempted" : t.status,
        }));
        if (res.first_solve) {
          setCelebrate(res.rewards);
          announceRewards(res.rewards, "Задача решена!");
          void refresh();
          reload();
          onSolved?.(res);
        } else if (kind === "submit" && res.status === "passed") {
          toast.success("Решение принято", { description: "Задача уже была решена раньше, XP начисляется только за первое решение." });
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 429) setRunError(e.message);
        else if (e instanceof ApiError && e.status === 503) setRunError(`Проверка кода временно недоступна. ${e.message}`);
        else setRunError(errorText(e));
      } finally {
        setRunning(null);
      }
    },
    [running, encoded, code, language, mutate, refresh, reload, onSolved],
  );

  const run = React.useCallback(() => void execute("run"), [execute]);
  const submit = React.useCallback(() => void execute("submit"), [execute]);

  // Ctrl/Cmd+Enter outside the editor (inside Monaco the editor's own commands handle it).
  const runRef = React.useRef(run);
  const submitRef = React.useRef(submit);
  React.useEffect(() => {
    runRef.current = run;
    submitRef.current = submit;
  }, [run, submit]);
  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.key !== "Enter") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(".monaco-editor")) return;
      if (target?.closest("textarea, input, [contenteditable='true'], [role='dialog']")) return;
      e.preventDefault();
      if (e.shiftKey) submitRef.current();
      else runRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const dismissCelebration = React.useCallback(() => setCelebrate(null), []);

  // ------------------------------------------------------------------ pieces
  const hintsCount = task.hints.length + task.ai_hints.length;
  const solutionLocked = !task.solved && !task.revealed;

  const leftPanel = (
    <PanelShell>
      <Tabs value={leftTab} onValueChange={(v) => setLeftTab(v as LeftTab)} className="flex h-full min-h-0 flex-col gap-0">
        <div className="border-b px-2 py-2">
          <TabsList className="h-9 w-full justify-start overflow-x-auto bg-transparent p-0">
            <TabsTrigger value="statement" className="flex-none px-2.5 data-[state=active]:bg-muted">
              <FileText aria-hidden />
              Условие
            </TabsTrigger>
            <TabsTrigger value="hints" className="flex-none px-2.5 data-[state=active]:bg-muted">
              <Lightbulb aria-hidden />
              Подсказки
              {hintsCount > 0 && <span className="rounded-full bg-xp/20 px-1.5 text-[10px] font-semibold tabular-nums text-highlight-foreground dark:text-xp">{hintsCount}</span>}
            </TabsTrigger>
            <TabsTrigger value="submissions" className="flex-none px-2.5 data-[state=active]:bg-muted">
              <History aria-hidden />
              Попытки
            </TabsTrigger>
            <TabsTrigger value="solution" className="flex-none px-2.5 data-[state=active]:bg-muted">
              {solutionLocked ? <Lock aria-hidden /> : <BookKey aria-hidden />}
              Решение
            </TabsTrigger>
          </TabsList>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <TabsContent value="statement">
            <StatementTab task={task} />
          </TabsContent>
          <TabsContent value="hints">
            <HintsTab task={task} code={code} language={language} aiStatus={aiStatus} onUpdate={mutate} />
          </TabsContent>
          <TabsContent value="submissions">
            <SubmissionsTab slug={task.slug} refreshKey={subsVersion} onLoadCode={loadCode} />
          </TabsContent>
          <TabsContent value="solution" className="h-full">
            <SolutionTab task={task} language={language} onUpdate={mutate} />
          </TabsContent>
        </div>
      </Tabs>
    </PanelShell>
  );

  const editorPanel = (
    <PanelShell className="bg-code-bg">
      <div className="flex items-center gap-2 border-b bg-card px-3 py-1.5 text-xs text-muted-foreground">
        <TerminalSquare className="size-4" aria-hidden />
        <span className="font-mono">{languageLabel(language)}</span>
        <span className="ml-auto inline-flex items-center gap-1" aria-live="polite">
          {saveState === "saving" && (
            <>
              <Loader2 className="size-3 animate-spin" aria-hidden />
              Сохраняем…
            </>
          )}
          {saveState === "saved" && (
            <>
              <Check className="size-3 text-success" aria-hidden />
              Черновик сохранён
            </>
          )}
          {saveState === "error" && (
            <>
              <CloudOff className="size-3 text-warning" aria-hidden />
              Сохранено только в браузере
            </>
          )}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <CodeEditor value={code} onChange={setCode} language={language} modelKey={`task-${task.slug}-${language}`} onRun={run} onSubmit={submit} />
      </div>
    </PanelShell>
  );

  const bottomPanel = (
    <PanelShell>
      <Tabs value={bottomTab} onValueChange={(v) => setBottomTab(v as BottomTab)} className="flex h-full min-h-0 flex-col gap-0">
        <div className="flex items-center border-b px-2 py-2">
          <TabsList className="h-9 justify-start bg-transparent p-0">
            <TabsTrigger value="result" className="flex-none px-2.5 data-[state=active]:bg-muted">
              <TerminalSquare aria-hidden />
              Результат
              {result && !running && (
                <span className={cn("size-2 rounded-full", result.status === "passed" ? "bg-success" : "bg-destructive")} aria-label={result.status === "passed" ? "успешно" : "ошибка"} />
              )}
            </TabsTrigger>
            {preview && (
              <TabsTrigger value="preview" className="flex-none px-2.5 data-[state=active]:bg-muted">
                <MonitorPlay aria-hidden />
                Предпросмотр
              </TabsTrigger>
            )}
            <TabsTrigger value="ai" className="flex-none px-2.5 data-[state=active]:bg-muted">
              <Bot aria-hidden />
              ИИ-помощник
            </TabsTrigger>
          </TabsList>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <TabsContent value="result">
            <ResultPanel result={result} running={running} tests={task.tests} hiddenTests={task.hidden_tests} error={runError} />
          </TabsContent>
          {preview && (
            <TabsContent value="preview" className="h-full">
              <LivePreview language={language} code={code} specHtml={task.spec.html} />
            </TabsContent>
          )}
          <TabsContent value="ai" forceMount className="data-[state=inactive]:hidden">
            <AiPanel
              task={task}
              code={code}
              language={language}
              status={aiStatus}
              lastFailedSubmissionId={lastFailedId}
              hasRuns={task.attempts > 0 || !!result}
              courseSlug={courseSlug}
              lessonSlug={lessonSlug}
            />
          </TabsContent>
        </div>
      </Tabs>
    </PanelShell>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2 px-1">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {toolbarStart}
        <Heading className="min-w-0 truncate font-display text-base font-semibold sm:text-lg">{task.title}</Heading>
        <DifficultyBadge difficulty={task.difficulty} className="hidden sm:inline-flex" />
        {task.solved && (
          <span className="hidden items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-xs font-medium text-success sm:inline-flex">
            <Check className="size-3" aria-hidden />
            Решена
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {task.languages.length > 1 ? (
          <Select value={language} onValueChange={switchLanguage}>
            <SelectTrigger className="h-8 w-36" aria-label="Язык решения">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {task.languages.map((l) => (
                <SelectItem key={l} value={l}>
                  {languageLabel(l)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="rounded-md border bg-muted/50 px-2 py-1 font-mono text-xs text-muted-foreground">{languageLabel(language)}</span>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={() => setConfirmReset(true)} aria-label="Сбросить к шаблону">
              <RotateCcw />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Сбросить к шаблону</TooltipContent>
        </Tooltip>
        <Button variant="outline" size="sm" onClick={() => setBottomTab("ai")} aria-pressed={bottomTab === "ai"}>
          <Bot />
          <span className="hidden sm:inline">Спросить ИИ</span>
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="secondary" size="sm" onClick={run} disabled={!!running}>
              {running === "run" ? <Loader2 className="animate-spin" /> : <Play />}
              Запустить
            </Button>
          </TooltipTrigger>
          <TooltipContent>Открытые тесты · {MOD}+Enter</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="sm" onClick={submit} disabled={!!running} className="bg-success text-white shadow-success/20 hover:bg-success/90 dark:text-background">
              {running === "submit" ? <Loader2 className="animate-spin" /> : <Send />}
              Отправить
            </Button>
          </TooltipTrigger>
          <TooltipContent>Все тесты и XP · {MOD}+Shift+Enter</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );

  return (
    <div className={cn("flex flex-col gap-2 p-2 sm:p-3", heightClass(variant), className)}>
      {toolbar}
      {isDesktop ? (
        <Group orientation="horizontal" className="min-h-0 flex-1">
          <Panel className="h-full" id="ws-left" defaultSize="40%" minSize="22%">
            {leftPanel}
          </Panel>
          <ResizeHandle direction="horizontal" />
          <Panel className="h-full" id="ws-right" defaultSize="60%" minSize="30%">
            <Group orientation="vertical" className="h-full">
              <Panel className="h-full" id="ws-editor" defaultSize="62%" minSize="20%">
                {editorPanel}
              </Panel>
              <ResizeHandle direction="vertical" />
              <Panel className="h-full" id="ws-bottom" defaultSize="38%" minSize="12%">
                {bottomPanel}
              </Panel>
            </Group>
          </Panel>
        </Group>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="h-[65dvh] min-h-72">{leftPanel}</div>
          <div className="h-[60dvh] min-h-80">{editorPanel}</div>
          <div className="h-[55dvh] min-h-72">{bottomPanel}</div>
        </div>
      )}
      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Сбросить код к шаблону?"
        description={`Текущий код на ${languageLabel(language)} будет заменён начальным шаблоном. Прошлые попытки останутся во вкладке «Попытки».`}
        confirmLabel="Сбросить"
        onConfirm={resetToStarter}
      />
      <Celebration rewards={celebrate} onDone={dismissCelebration} />
    </div>
  );
}
