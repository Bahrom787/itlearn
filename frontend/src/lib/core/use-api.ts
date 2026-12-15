"use client";

import * as React from "react";

import { get } from "@/lib/api";

type Result<T> = { path: string; key: string; data?: T; error?: string };

export function errorText(e: unknown, fallback = "Что-то пошло не так"): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/**
 * GET a JSON resource. `path` null skips the request.
 * `loading` is derived (no synchronous setState in the effect), `reload()` refetches
 * while keeping the previous data on screen, `mutate()` updates data locally.
 */
export function useApi<T>(path: string | null) {
  const [nonce, setNonce] = React.useState(0);
  const [res, setRes] = React.useState<Result<T> | null>(null);
  const key = path ? `${path}#${nonce}` : null;

  React.useEffect(() => {
    if (!path) return;
    let cancelled = false;
    const k = `${path}#${nonce}`;
    get<T>(path).then(
      (data) => {
        if (!cancelled) setRes({ path, key: k, data });
      },
      (e: unknown) => {
        if (!cancelled) setRes((prev) => ({ path, key: k, data: prev?.path === path ? prev.data : undefined, error: errorText(e) }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [path, nonce]);

  const reload = React.useCallback(() => setNonce((n) => n + 1), []);
  const mutate = React.useCallback((fn: (prev: T) => T) => {
    setRes((r) => (r && r.data !== undefined ? { ...r, data: fn(r.data) } : r));
  }, []);

  const data = res && res.path === path ? res.data : undefined;
  const error = res && res.key === key ? res.error : undefined;
  const loading = key !== null && res?.key !== key;
  return { data, error, loading, reload, mutate };
}
