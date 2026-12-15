"use client";

import { loader, type Monaco } from "@monaco-editor/react";

// Monaco is served from our own origin (copied to /public/monaco by scripts/copy-monaco.mjs), not a CDN.
loader.config({ paths: { vs: "/monaco/vs" } });

let configured = false;

export function configureMonaco(monaco: Monaco) {
  if (configured) return;
  configured = true;

  monaco.editor.defineTheme("itlearn-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "6b7394", fontStyle: "italic" },
      { token: "keyword", foreground: "a99bff" },
      { token: "string", foreground: "8fd6a3" },
      { token: "number", foreground: "f2b872" },
      { token: "type", foreground: "7cc8ee" },
      { token: "delimiter", foreground: "98a0b8" },
    ],
    colors: {
      "editor.background": "#14151f",
      "editor.foreground": "#e5e7f0",
      "editorLineNumber.foreground": "#454a63",
      "editorLineNumber.activeForeground": "#a3a9c2",
      "editor.lineHighlightBackground": "#1b1d2b",
      "editor.lineHighlightBorder": "#00000000",
      "editor.selectionBackground": "#3b3f7a",
      "editor.inactiveSelectionBackground": "#2b2e55",
      "editorCursor.foreground": "#8f86ff",
      "editorIndentGuide.background1": "#23263a",
      "editorIndentGuide.activeBackground1": "#373b55",
      "editorWidget.background": "#1d1f2e",
      "editorWidget.border": "#373b55",
      "scrollbarSlider.background": "#373b5566",
      "scrollbarSlider.hoverBackground": "#373b55aa",
    },
  });
  monaco.editor.defineTheme("itlearn-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: "8a8fa3", fontStyle: "italic" },
      { token: "keyword", foreground: "5a3fd0" },
      { token: "string", foreground: "1d7a48" },
      { token: "number", foreground: "a65a00" },
    ],
    colors: {
      "editor.background": "#fbfbfe",
      "editor.lineHighlightBackground": "#f1f2f9",
      "editor.lineHighlightBorder": "#00000000",
      "editorLineNumber.foreground": "#b6bacb",
      "editorLineNumber.activeForeground": "#5b6075",
      "editorCursor.foreground": "#5a4bd8",
      "editor.selectionBackground": "#dcd9ff",
      "editorIndentGuide.background1": "#eceef5",
    },
  });

  // Syntax errors only: the sandbox has no type definitions for user imports.
  type Defaults = { setDiagnosticsOptions: (o: object) => void; setCompilerOptions: (o: object) => void };
  const ts = (monaco.languages as unknown as { typescript?: { typescriptDefaults: Defaults; javascriptDefaults: Defaults } }).typescript;
  if (ts) {
    ts.typescriptDefaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
    ts.javascriptDefaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
    ts.typescriptDefaults.setCompilerOptions({ jsx: 4, allowJs: true, target: 99, allowNonTsExtensions: true });
    ts.javascriptDefaults.setCompilerOptions({ jsx: 4, allowJs: true, target: 99, allowNonTsExtensions: true });
  }
}

export function monacoTheme(resolved: string | undefined) {
  return resolved === "light" ? "itlearn-light" : "itlearn-dark";
}

/** Platform language → Monaco language id and a file name (the extension drives JSX parsing). */
export function monacoLanguage(language: string): { id: string; file: string } {
  switch (language) {
    case "python":
      return { id: "python", file: "main.py" };
    case "javascript":
      return { id: "javascript", file: "main.js" };
    case "typescript":
      return { id: "typescript", file: "main.ts" };
    case "react":
      return { id: "typescript", file: "App.tsx" };
    case "html":
      return { id: "html", file: "index.html" };
    case "css":
      return { id: "css", file: "styles.css" };
    case "sql":
      return { id: "sql", file: "query.sql" };
    case "git":
      return { id: "shell", file: "commands.sh" };
    default:
      return { id: "plaintext", file: "main.txt" };
  }
}
