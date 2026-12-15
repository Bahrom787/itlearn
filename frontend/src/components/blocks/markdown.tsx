"use client";

import type { ElementContent } from "hast";
import { Check, Copy } from "lucide-react";
import * as React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn, LANGUAGE_LABELS } from "@/lib/utils";

/** Drops react-markdown's `node` prop so it is not forwarded to DOM elements. */
function rest<P extends { node?: unknown }>(props: P): Omit<P, "node"> {
  const { node, ...others } = props;
  void node;
  return others;
}

function hastText(nodes: ElementContent[] | undefined): string {
  if (!nodes) return "";
  return nodes.map((n) => (n.type === "text" ? n.value : n.type === "element" ? hastText(n.children) : "")).join("");
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
      aria-label={copied ? "Скопировано" : "Скопировать код"}
    >
      {copied ? <Check className="size-3 text-success" /> : <Copy className="size-3" />}
      {copied ? "Скопировано" : "Копировать"}
    </button>
  );
}

const components: Components = {
  h1: (props) => <h3 {...rest(props)} className={cn("mt-5 mb-2 font-display text-xl font-semibold first:mt-0", props.className)} />,
  h2: (props) => <h3 {...rest(props)} className={cn("mt-5 mb-2 font-display text-lg font-semibold first:mt-0", props.className)} />,
  h3: (props) => <h4 {...rest(props)} className={cn("mt-4 mb-1.5 font-semibold first:mt-0", props.className)} />,
  h4: (props) => <h5 {...rest(props)} className={cn("mt-3 mb-1 font-semibold first:mt-0", props.className)} />,
  p: (props) => <p {...rest(props)} className={cn("my-2.5 leading-relaxed first:mt-0 last:mb-0", props.className)} />,
  ul: (props) => <ul {...rest(props)} className={cn("my-2.5 list-disc space-y-1 pl-5 marker:text-primary/70", props.className)} />,
  ol: (props) => <ol {...rest(props)} className={cn("my-2.5 list-decimal space-y-1 pl-5 marker:text-muted-foreground", props.className)} />,
  li: (props) => <li {...rest(props)} className={cn("leading-relaxed [&>p]:my-1", props.className)} />,
  a: (props) => (
    <a {...rest(props)} className={cn("font-medium text-primary underline underline-offset-4", props.className)} target="_blank" rel="noopener noreferrer nofollow" />
  ),
  strong: (props) => <strong {...rest(props)} className={cn("font-semibold text-foreground", props.className)} />,
  blockquote: (props) => <blockquote {...rest(props)} className={cn("my-3 border-l-2 border-primary/40 pl-4 italic text-muted-foreground", props.className)} />,
  hr: () => <hr className="my-4 border-border" />,
  code: (props) => {
    const block = /language-/.test(props.className ?? "");
    return block ? (
      <code {...rest(props)} className={cn("font-mono text-[13px]", props.className)} />
    ) : (
      <code {...rest(props)} className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground" />
    );
  },
  pre: ({ node, className, children, ...others }) => {
    const code = node?.children.find((c) => c.type === "element" && c.tagName === "code");
    const classes = code && code.type === "element" ? code.properties?.className : undefined;
    const lang = Array.isArray(classes) ? classes.map(String).find((c) => c.startsWith("language-"))?.slice(9) : undefined;
    const text = code && code.type === "element" ? hastText(code.children).replace(/\n$/, "") : "";
    return (
      <div className="group/code my-3 overflow-hidden rounded-xl border bg-code-bg">
        <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-1">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{lang ? (LANGUAGE_LABELS[lang] ?? lang) : "код"}</span>
          <CopyButton text={text} />
        </div>
        <pre {...others} className={cn("overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed [&>code]:rounded-none [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-[13px]", className)}>
          {children}
        </pre>
      </div>
    );
  },
  table: (props) => (
    <div className="my-3 overflow-x-auto rounded-xl border">
      <table {...rest(props)} className={cn("w-full text-sm", props.className)} />
    </div>
  ),
  thead: (props) => <thead {...rest(props)} className={cn("bg-muted/60", props.className)} />,
  th: (props) => <th {...rest(props)} className={cn("border-b px-3 py-2 text-left font-semibold", props.className)} />,
  td: (props) => <td {...rest(props)} className={cn("border-b px-3 py-2 align-top [tr:last-child_&]:border-0", props.className)} />,
};

/** Renders untrusted markdown (AI output) safely: no raw HTML, GFM tables and lists. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("text-[15px] break-words", className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} skipHtml>
        {children}
      </ReactMarkdown>
    </div>
  );
}
