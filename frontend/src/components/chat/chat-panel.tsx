"use client";

import { AlertCircle, ArrowUp, Bot, Square, User as UserIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import * as React from "react";

import { Markdown } from "@/components/blocks/markdown";
import { AIUnavailable } from "@/components/chat/ai-unavailable";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { streamSSE } from "@/lib/api";
import type { AIStatus, ChatMessage, Conversation, ConversationDetail } from "@/lib/core-types";
import { errorText, useApi } from "@/lib/core/use-api";
import { cn } from "@/lib/utils";

let tempCounter = 0;
const tempId = (p: string) => `${p}-${Date.now()}-${++tempCounter}`;

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-1" aria-label="ИИ печатает">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1.5 animate-bounce rounded-full bg-muted-foreground/70" style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  );
}

function Bubble({ m, assistantName }: { m: ChatMessage; assistantName: string }) {
  const reduce = useReducedMotion();
  const mine = m.role === "user";
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn("flex gap-3", mine && "flex-row-reverse")}
    >
      <span
        className={cn(
          "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full",
          mine ? "bg-primary/15 text-primary" : "bg-gradient-to-br from-primary to-chart-2 text-primary-foreground",
        )}
        aria-hidden
      >
        {mine ? <UserIcon className="size-4" /> : <Bot className="size-4" />}
      </span>
      <div className={cn("min-w-0 max-w-[85%]", mine && "flex flex-col items-end")}>
        <div className="sr-only">{mine ? "Вы" : assistantName}:</div>
        <div
          className={cn(
            "rounded-2xl px-4 py-3",
            mine ? "rounded-tr-md bg-primary text-primary-foreground" : "rounded-tl-md border bg-card",
            m.error && "border-destructive/40",
          )}
        >
          {mine ? (
            <div className="whitespace-pre-wrap break-words text-[15px]">{m.content}</div>
          ) : m.content ? (
            <Markdown>{m.content}</Markdown>
          ) : m.pending ? (
            <TypingDots />
          ) : null}
          {m.pending && m.content && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-primary align-middle" aria-hidden />}
        </div>
        {m.error && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive">
            <AlertCircle className="size-3.5" /> {m.error}
          </p>
        )}
      </div>
    </motion.div>
  );
}

export type ChatPanelProps = {
  /** Open conversation, or null for a new one (created on the first message via onCreate). */
  conversationId: string | null;
  onCreate: () => Promise<Conversation>;
  /** Called when the server confirms a reply (title may have changed). */
  onReply?: (conversationId: string, title: string | null) => void;
  ai: AIStatus | undefined;
  suggestions?: string[];
  emptyTitle?: string;
  emptyDescription?: string;
  placeholder?: string;
  assistantName?: string;
  className?: string;
};

/** Chat with streaming answers (SSE events: delta / done / error). */
export function ChatPanel({
  conversationId: conversationProp,
  onCreate,
  onReply,
  ai,
  suggestions = [],
  emptyTitle = "Спросите что угодно о программировании",
  emptyDescription = "Объясню тему простыми словами, разберу ошибку или помогу составить план. Готовых решений задач не даю — только подсказки.",
  placeholder = "Напишите сообщение…",
  assistantName = "ИИ-преподаватель",
  className,
}: ChatPanelProps) {
  const [threads, setThreads] = React.useState<Record<string, ChatMessage[]>>({});
  const [draft, setDraft] = React.useState("");
  const [streaming, setStreaming] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);
  // Conversation created by this panel on the first message (the parent may or may not adopt it).
  const [createdId, setCreatedId] = React.useState<string | null>(null);
  const conversationId = conversationProp ?? createdId;
  const abortRef = React.useRef<AbortController | null>(null);
  const bottomRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);

  const local = conversationId ? threads[conversationId] : undefined;
  const history = useApi<ConversationDetail>(conversationId && !local ? `/ai/conversations/${conversationId}` : null);
  const messages: ChatMessage[] = local ?? (conversationId ? (history.data?.messages ?? []) : []);
  const loadingHistory = !!conversationId && !local && !history.data && !history.error;
  const aiOff = ai ? !ai.configured : false;
  const lastContent = messages[messages.length - 1]?.content;

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, lastContent]);

  // Stop a running stream when the panel goes away.
  React.useEffect(() => () => abortRef.current?.abort(), []);

  const update = (id: string, fn: (list: ChatMessage[]) => ChatMessage[]) => setThreads((t) => ({ ...t, [id]: fn(t[id] ?? []) }));

  async function send(text: string) {
    const content = text.trim();
    if (!content || streaming || aiOff) return;
    setStreaming(true);
    setDraft("");
    setCreateError(null);
    const userMsg: ChatMessage = { id: tempId("u"), role: "user", content, created_at: new Date().toISOString() };
    const botId = tempId("a");
    const botMsg: ChatMessage = { id: botId, role: "assistant", content: "", created_at: null, pending: true };
    const base = messages;
    let cid = conversationId;
    if (!cid) {
      try {
        cid = (await onCreate()).id;
        setCreatedId(cid);
      } catch (e) {
        setDraft(content);
        setCreateError(errorText(e, "Не удалось начать диалог"));
        setStreaming(false);
        return;
      }
    }
    const id = cid;
    update(id, () => [...base, userMsg, botMsg]);
    const finish = (patch: Partial<ChatMessage>) => update(id, (list) => list.map((m) => (m.id === botId ? { ...m, ...patch } : m)));
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await streamSSE(
        `/ai/conversations/${id}/messages`,
        { content },
        (event, data) => {
          if (event === "delta") {
            const piece = typeof data.text === "string" ? data.text : "";
            update(id, (list) => list.map((m) => (m.id === botId ? { ...m, content: m.content + piece } : m)));
          } else if (event === "done") {
            const final = typeof data.content === "string" ? data.content : undefined;
            update(id, (list) =>
              list.map((m) => (m.id === botId ? { ...m, id: String(data.message_id ?? botId), content: final ?? m.content, pending: false } : m)),
            );
            onReply?.(id, typeof data.title === "string" ? data.title : null);
          } else if (event === "error") {
            finish({ pending: false, error: typeof data.detail === "string" ? data.detail : "ИИ не смог ответить" });
          }
        },
        ctrl.signal,
      );
      // The stream closed without a final event (e.g. a proxy cut it): keep what arrived.
      update(id, (list) => list.map((m) => (m.id === botId && m.pending ? { ...m, pending: false, error: m.content ? undefined : "Ответ прервался" } : m)));
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === "AbortError";
      update(id, (list) =>
        list.map((m) =>
          m.id === botId ? { ...m, pending: false, error: aborted ? (m.content ? undefined : "Остановлено") : errorText(e, "Не удалось получить ответ") } : m,
        ),
      );
    } finally {
      abortRef.current = null;
      setStreaming(false);
      inputRef.current?.focus();
    }
  }

  const submit = (text: string) => void send(text);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(draft);
    }
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite" aria-busy={streaming}>
        {aiOff && <AIUnavailable reason={ai?.error} className="mb-6" />}
        {history.error && !local ? (
          <ErrorAlert message={history.error} onRetry={history.reload} />
        ) : loadingHistory ? (
          <div className="space-y-4">
            <Skeleton className="ml-auto h-12 w-2/3 rounded-2xl" />
            <Skeleton className="h-28 w-3/4 rounded-2xl" />
            <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
          </div>
        ) : messages.length === 0 ? (
          <div className="mx-auto flex max-w-xl flex-col items-center py-6 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-primary to-chart-2 text-primary-foreground shadow-lg shadow-primary/25">
              <Bot className="size-7" />
            </span>
            <h3 className="mt-4 font-display text-xl font-semibold">{emptyTitle}</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">{emptyDescription}</p>
            {suggestions.length > 0 && (
              <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={aiOff || streaming}
                    onClick={() => submit(s)}
                    className="rounded-xl border bg-card px-4 py-3 text-left text-sm transition-colors hover:border-primary/50 hover:bg-accent disabled:pointer-events-none disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-5">
            {messages.map((m) => (
              <Bubble key={m.id} m={m} assistantName={assistantName} />
            ))}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        className="border-t bg-background/80 p-3 backdrop-blur sm:p-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
      >
        {createError && (
          <p className="mx-auto mb-2 flex max-w-3xl items-center gap-1.5 text-xs text-destructive">
            <AlertCircle className="size-3.5" /> {createError}
          </p>
        )}
        <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border bg-card p-2 shadow-sm focus-within:ring-[3px] focus-within:ring-ring/30">
          <label htmlFor="chat-input" className="sr-only">
            Сообщение
          </label>
          <Textarea
            id="chat-input"
            ref={inputRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (createError) setCreateError(null);
            }}
            onKeyDown={onKeyDown}
            placeholder={aiOff ? "ИИ недоступен" : placeholder}
            disabled={aiOff}
            rows={1}
            maxLength={8000}
            className="max-h-48 min-h-10 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0"
          />
          {streaming ? (
            <Button type="button" size="icon" variant="secondary" onClick={() => abortRef.current?.abort()} aria-label="Остановить ответ">
              <Square className="size-3.5 fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={aiOff || !draft.trim()} aria-label="Отправить">
              <ArrowUp />
            </Button>
          )}
        </div>
        <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-muted-foreground">Enter — отправить, Shift+Enter — новая строка. ИИ может ошибаться: проверяйте важное.</p>
      </form>
    </div>
  );
}
