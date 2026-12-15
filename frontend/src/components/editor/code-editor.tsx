"use client";

import Editor, { type OnMount } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { useTheme } from "next-themes";
import * as React from "react";

import { cn } from "@/lib/utils";

import { configureMonaco, monacoLanguage, monacoTheme } from "./monaco-setup";

export type CodeEditorProps = {
  value: string;
  onChange?: (value: string) => void;
  /** Platform language: python, javascript, typescript, react, html, css, sql, git */
  language: string;
  /** Distinct per editor on a page, so models do not collide (e.g. the task slug). */
  modelKey?: string;
  readOnly?: boolean;
  /** Ctrl/Cmd+Enter */
  onRun?: () => void;
  /** Ctrl/Cmd+Shift+Enter */
  onSubmit?: () => void;
  fontSize?: number;
  minimap?: boolean;
  className?: string;
};

function Loading() {
  return <div className="h-full w-full animate-pulse bg-code-bg" />;
}

/** Monaco editor themed for ITLearn. Fills its parent: give the parent a height. */
export function CodeEditor({ value, onChange, language, modelKey = "main", readOnly, onRun, onSubmit, fontSize = 14, minimap = false, className }: CodeEditorProps) {
  const { resolvedTheme } = useTheme();
  const { id, file } = monacoLanguage(language);
  const runRef = React.useRef(onRun);
  const submitRef = React.useRef(onSubmit);
  React.useEffect(() => {
    runRef.current = onRun;
    submitRef.current = onSubmit;
  }, [onRun, onSubmit]);

  const onMount: OnMount = (ed, monaco) => {
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current?.());
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () => submitRef.current?.());
  };

  const options: editor.IStandaloneEditorConstructionOptions = {
    fontSize,
    fontFamily: "'JetBrains Mono Variable', ui-monospace, monospace",
    fontLigatures: true,
    lineHeight: Math.round(fontSize * 1.6),
    minimap: { enabled: minimap, renderCharacters: false },
    smoothScrolling: true,
    cursorBlinking: "smooth",
    cursorSmoothCaretAnimation: "on",
    renderLineHighlight: "all",
    scrollBeyondLastLine: false,
    padding: { top: 12, bottom: 12 },
    bracketPairColorization: { enabled: true },
    guides: { bracketPairs: "active", indentation: true },
    automaticLayout: true,
    tabSize: language === "python" ? 4 : 2,
    readOnly,
    domReadOnly: readOnly,
    wordWrap: language === "html" || language === "git" ? "on" : "off",
    scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
  };

  return (
    <div className={cn("h-full w-full overflow-hidden bg-code-bg", className)}>
      <Editor
        path={`file:///${modelKey}/${file}`}
        language={id}
        value={value}
        theme={monacoTheme(resolvedTheme)}
        beforeMount={configureMonaco}
        onMount={onMount}
        onChange={(v) => onChange?.(v ?? "")}
        options={options}
        loading={<Loading />}
      />
    </div>
  );
}
