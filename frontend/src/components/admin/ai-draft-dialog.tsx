"use client";

import { BotOff, Loader2, Sparkles } from "lucide-react";
import * as React from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { DraftLessonResponse, SystemStatus } from "@/lib/admin-types";
import type { Language, SkillLevel } from "@/lib/types";

import { adminApi, errorMessage, isStatus } from "./admin-api";
import { Field, LANGUAGES, languageLabel, LEVEL_LABELS } from "./shared";

type AIState = { status: "loading" } | { status: "ready" } | { status: "off"; reason: string };

/** "Черновик урока от ИИ": topic → POST /admin/ai/draft-lesson. Shows an unavailable state when AI is not configured. */
export function AIDraftDialog({
  open,
  onOpenChange,
  defaultLanguage,
  defaultLevel = "beginner",
  defaultTopic = "",
  replacing,
  onDraft,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultLanguage: Language;
  defaultLevel?: SkillLevel;
  defaultTopic?: string;
  /** The form already has content that the draft will replace. */
  replacing?: boolean;
  onDraft: (draft: DraftLessonResponse) => void;
}) {
  const [ai, setAI] = React.useState<AIState>({ status: "loading" });
  const [topic, setTopic] = React.useState(defaultTopic);
  const [language, setLanguage] = React.useState<Language>(defaultLanguage);
  const [level, setLevel] = React.useState<SkillLevel>(defaultLevel);
  const [withTask, setWithTask] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    adminApi.get<SystemStatus>("/system").then(
      (s) => alive && setAI(s.ai.configured ? { status: "ready" } : { status: "off", reason: s.ai.error ?? "ИИ не настроен на сервере" }),
      // If the status check fails, let the admin try: the draft request reports its own error.
      () => alive && setAI({ status: "ready" }),
    );
    return () => {
      alive = false;
    };
  }, [open]);

  async function generate() {
    if (topic.trim().length < 2) return setError("Опишите тему: от 2 символов");
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.post<DraftLessonResponse>("/ai/draft-lesson", { topic: topic.trim(), language, level, with_task: withTask });
      onDraft(res);
      onOpenChange(false);
    } catch (e) {
      if (isStatus(e, 503)) setAI({ status: "off", reason: errorMessage(e) });
      else if (isStatus(e, 429)) setError("Слишком много запросов к ИИ. Подождите минуту и попробуйте снова.");
      else if (isStatus(e, 502)) setError(`ИИ вернул ошибку: ${errorMessage(e)}. Попробуйте ещё раз или переформулируйте тему.`);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-5 text-primary" />
            Черновик урока от ИИ
          </DialogTitle>
          <DialogDescription>ИИ напишет теорию, квиз и практическую задачу. Черновик заполнит форму — проверьте и отредактируйте его перед сохранением.</DialogDescription>
        </DialogHeader>

        {ai.status === "loading" ? (
          <div className="space-y-3">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-2/3" />
          </div>
        ) : ai.status === "off" ? (
          <Alert>
            <BotOff />
            <AlertTitle>ИИ недоступен</AlertTitle>
            <AlertDescription>
              {ai.reason}. Черновики появятся, когда администратор сервера настроит ключ OpenRouter. Урок можно написать вручную.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-4">
            <Field label="Тема урока" error={error}>
              <Input
                autoFocus
                value={topic}
                maxLength={200}
                placeholder="Например: циклы for и while"
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !busy && void generate()}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Язык">
                <Select value={language} onValueChange={(v) => setLanguage(v as Language)}>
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
              <Field label="Уровень">
                <Select value={level} onValueChange={(v) => setLevel(v as SkillLevel)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(LEVEL_LABELS) as SkillLevel[]).map((l) => (
                      <SelectItem key={l} value={l}>
                        {LEVEL_LABELS[l]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <label className="flex items-center gap-2.5 text-sm">
              <Checkbox checked={withTask} onCheckedChange={(v) => setWithTask(v === true)} />
              С практической задачей
              <span className="text-xs text-muted-foreground">(Python, JavaScript, TypeScript, SQL)</span>
            </label>
            {replacing && <p className="text-xs text-highlight-foreground dark:text-highlight">Черновик заменит текущее содержимое формы (несохранённые изменения пропадут).</p>}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {ai.status === "off" ? "Закрыть" : "Отмена"}
          </Button>
          {ai.status !== "off" && (
            <Button onClick={() => void generate()} disabled={busy || ai.status === "loading"}>
              {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {busy ? "Пишем черновик…" : "Создать черновик"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
