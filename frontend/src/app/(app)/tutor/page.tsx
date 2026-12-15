"use client";

import { Bot, MessageSquarePlus, MessagesSquare, PanelLeft, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/blocks/confirm-dialog";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { ChatPanel } from "@/components/chat/chat-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { del, post } from "@/lib/api";
import type { AIStatus, Conversation } from "@/lib/core-types";
import { errorText, useApi } from "@/lib/core/use-api";
import { cn, formatDate } from "@/lib/utils";

const SUGGESTIONS = [
  "Объясни замыкания простыми словами",
  "Составь мне план на неделю",
  "Чем отличаются let, const и var?",
  "Как работает JOIN в SQL? Покажи на примере",
  "Что такое рекурсия и когда её не стоит использовать?",
  "Помоги понять, что такое Big O",
];

function ConversationList({
  items,
  activeId,
  onSelect,
  onNew,
  onDelete,
  loading,
  error,
  onRetry,
}: {
  items: Conversation[] | undefined;
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (c: Conversation) => void;
  loading: boolean;
  error?: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="p-3">
        <Button className="w-full" onClick={onNew}>
          <MessageSquarePlus /> Новый диалог
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {error && !items ? (
          <div className="p-1">
            <ErrorAlert message={error} onRetry={onRetry} />
          </div>
        ) : loading && !items ? (
          <div className="space-y-2 p-1">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-12 rounded-lg" />
            ))}
          </div>
        ) : items && items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">Здесь появятся ваши диалоги с преподавателем.</p>
        ) : (
          <ul className="space-y-0.5" aria-label="Диалоги">
            {items?.map((c) => (
              <li key={c.id} className="group relative">
                <button
                  type="button"
                  onClick={() => onSelect(c.id)}
                  aria-current={c.id === activeId ? "true" : undefined}
                  className={cn(
                    "flex w-full flex-col items-start rounded-lg px-3 py-2 pr-9 text-left text-sm transition-colors hover:bg-accent",
                    c.id === activeId && "bg-accent text-accent-foreground",
                  )}
                >
                  <span className="w-full truncate font-medium">{c.title}</span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {c.mode === "interview" && (
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                        собеседование
                      </Badge>
                    )}
                    {formatDate(c.updated_at, { day: "numeric", month: "short" })}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(c)}
                  aria-label={`Удалить диалог «${c.title}»`}
                  className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function TutorPage() {
  const status = useApi<AIStatus>("/ai/status");
  const list = useApi<Conversation[]>("/ai/conversations");
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [toDelete, setToDelete] = React.useState<Conversation | null>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  // Remounts the chat only on explicit navigation (not when the first message creates a conversation mid-stream).
  const [panelKey, setPanelKey] = React.useState("new-0");

  const active = list.data?.find((c) => c.id === activeId) ?? null;

  const select = (id: string) => {
    setActiveId(id);
    setPanelKey(id);
    setSheetOpen(false);
  };
  const startNew = () => {
    setActiveId(null);
    setPanelKey(`new-${Date.now()}`);
    setSheetOpen(false);
  };

  async function create() {
    const conv = await post<Conversation>("/ai/conversations", { mode: "tutor" });
    list.mutate((prev) => [conv, ...prev]);
    setActiveId(conv.id);
    return conv;
  }

  function onReply(id: string, title: string | null) {
    list.mutate((prev) => {
      const found = prev.find((c) => c.id === id);
      if (!found) return prev;
      const updated = { ...found, title: title ?? found.title, updated_at: new Date().toISOString() };
      return [updated, ...prev.filter((c) => c.id !== id)];
    });
  }

  async function remove(c: Conversation) {
    try {
      await del(`/ai/conversations/${c.id}`);
      list.mutate((prev) => prev.filter((x) => x.id !== c.id));
      if (activeId === c.id) startNew();
      toast.success("Диалог удалён");
    } catch (e) {
      toast.error(errorText(e, "Не удалось удалить диалог"));
      throw e;
    }
  }

  const sidebar = (
    <ConversationList
      items={list.data}
      activeId={activeId}
      onSelect={select}
      onNew={startNew}
      onDelete={setToDelete}
      loading={list.loading}
      error={list.error}
      onRetry={list.reload}
    />
  );

  return (
    <div className="flex h-[calc(100dvh-4rem)] min-h-0">
      <aside className="hidden w-72 shrink-0 flex-col border-r bg-sidebar/50 md:flex">{sidebar}</aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center gap-3 border-b px-4 sm:px-6">
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Список диалогов">
                <PanelLeft />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-80 p-0">
              <SheetTitle className="flex items-center gap-2 px-4 pt-4 font-display">
                <MessagesSquare className="size-4 text-primary" /> Диалоги
              </SheetTitle>
              {sidebar}
            </SheetContent>
          </Sheet>
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-primary to-chart-2 text-primary-foreground">
            <Bot className="size-4" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate font-display text-base font-semibold">{active?.title ?? "ИИ-преподаватель"}</h1>
            <p className="truncate text-xs text-muted-foreground">
              {status.data?.configured === false ? "Недоступен" : active?.mode === "interview" ? "Пробное собеседование" : "Объясняет, подсказывает и проверяет понимание"}
            </p>
          </div>
        </div>
        <ChatPanel
          key={panelKey}
          className="min-h-0 flex-1"
          conversationId={activeId}
          onCreate={create}
          onReply={onReply}
          ai={status.data}
          suggestions={SUGGESTIONS}
        />
      </section>
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Удалить диалог?"
        description={toDelete ? `«${toDelete.title}» и все сообщения в нём будут удалены без возможности восстановления.` : undefined}
        onConfirm={() => (toDelete ? remove(toDelete) : undefined)}
      />
    </div>
  );
}
