"use client";

import * as React from "react";

import { get } from "@/lib/api";

import type { AiStatus } from "../practice-types";
import { errorText } from "./format";

type ResourceState<T> = { tag: string; path: string | null; data: T | null; error: string | null };

/**
 * GET a JSON resource through src/lib/api.ts. `path` null = idle.
 * Keeps the previous data while reloading the same path (no skeleton flash on refetch).
 * Changing `version` refetches the same path (e.g. after a submission).
 */
export function useApiGet<T>(path: string | null, version: number | string = 0) {
  const [nonce, setNonce] = React.useState(0);
  const tag = `${path ?? ""}#${nonce}#${version}`;
  const [state, setState] = React.useState<ResourceState<T>>({ tag: "", path: null, data: null, error: null });

  React.useEffect(() => {
    if (!path) return;
    let cancelled = false;
    get<T>(path).then(
      (data) => {
        if (!cancelled) setState({ tag, path, data, error: null });
      },
      (e: unknown) => {
        if (!cancelled) setState((s) => ({ tag, path, data: s.path === path ? s.data : null, error: errorText(e) }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [path, tag]);

  const samePath = state.path === path;
  const loading = !!path && state.tag !== tag;
  const reload = React.useCallback(() => setNonce((n) => n + 1), []);
  const mutate = React.useCallback((fn: (d: T) => T) => setState((s) => (s.data ? { ...s, data: fn(s.data) } : s)), []);
  return {
    data: samePath ? state.data : null,
    error: !loading && samePath ? state.error : null,
    loading,
    /** First load of this path (no data yet). */
    initialLoading: loading && !(samePath && state.data),
    reload,
    mutate,
  };
}

let aiStatusPromise: Promise<AiStatus> | null = null;

function loadAiStatus(): Promise<AiStatus> {
  if (!aiStatusPromise) {
    aiStatusPromise = get<AiStatus>("/ai/status").catch((e: unknown) => {
      aiStatusPromise = null;
      return { configured: false, model: null, error: errorText(e, "Не удалось узнать состояние ИИ") };
    });
  }
  return aiStatusPromise;
}

/** AI availability (GET /api/ai/status), cached for the page session. null while loading. */
export function useAiStatus(): AiStatus | null {
  const [status, setStatus] = React.useState<AiStatus | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    void loadAiStatus().then((s) => {
      if (!cancelled) setStatus(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return status;
}

const LG_QUERY = "(min-width: 1024px)";

function subscribeLg(cb: () => void) {
  const mq = window.matchMedia(LG_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** True at the Tailwind `lg` breakpoint and above (false during SSR). */
export function useIsDesktop(): boolean {
  return React.useSyncExternalStore(
    subscribeLg,
    () => window.matchMedia(LG_QUERY).matches,
    () => false,
  );
}

/** Calls `fn` with the latest arguments after `delay` ms of quiet. `flush` runs a pending call now. */
export function useDebouncedCallback<A extends unknown[]>(fn: (...args: A) => void, delay: number) {
  const fnRef = React.useRef(fn);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = React.useRef<A | null>(null);
  React.useEffect(() => {
    fnRef.current = fn;
  }, [fn]);

  const flush = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const args = pending.current;
    pending.current = null;
    if (args) fnRef.current(...args);
  }, []);

  const call = React.useCallback(
    (...args: A) => {
      pending.current = args;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [delay, flush],
  );

  React.useEffect(() => flush, [flush]);
  return React.useMemo(() => ({ call, flush }), [call, flush]);
}
