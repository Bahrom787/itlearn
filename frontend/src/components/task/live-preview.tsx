"use client";

import { MonitorSmartphone, RotateCw } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";

/** Languages with an in-browser live preview. React is checked by tests only (no in-browser transpiler). */
export function hasLivePreview(language: string): boolean {
  return language === "html" || language === "css";
}

export function buildPreviewDoc(language: string, code: string, specHtml?: string): string {
  if (language === "css") {
    const css = code.replace(/<\/style/gi, "<\\/style");
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>${specHtml ?? ""}</body></html>`;
  }
  return code;
}

/** Sandboxed live preview (iframe srcdoc, scripts allowed, no same-origin access). Updates 400 ms after typing stops. */
export function LivePreview({ language, code, specHtml }: { language: string; code: string; specHtml?: string }) {
  const doc = buildPreviewDoc(language, code, specHtml);
  const [shown, setShown] = React.useState(doc);
  const [reloads, setReloads] = React.useState(0);

  React.useEffect(() => {
    const t = setTimeout(() => setShown(doc), 400);
    return () => clearTimeout(t);
  }, [doc]);

  return (
    <div className="flex h-full min-h-64 flex-col gap-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <MonitorSmartphone className="size-4" aria-hidden />
        Предпросмотр обновляется автоматически. Скрипты выполняются в изолированном окне.
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setReloads((n) => n + 1)}>
          <RotateCw />
          Обновить
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border bg-white shadow-inner">
        <iframe key={reloads} title="Предпросмотр страницы" sandbox="allow-scripts" srcDoc={shown} className="size-full min-h-60 border-0 bg-white" />
      </div>
    </div>
  );
}
