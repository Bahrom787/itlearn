"use client";

import * as React from "react";

import { ApiError } from "@/lib/api";

/**
 * Admin API client. Unlike lib/api it keeps the backend's list of validation errors
 * ({detail: {message, errors: [...]}} from content_schema checks) so forms can show all of them.
 */
export class AdminApiError extends ApiError {
  errors: string[];
  constructor(status: number, message: string, errors: string[] = []) {
    super(status, message);
    this.errors = errors;
  }
}

function fallback(status: number): string {
  if (status === 401) return "Требуется вход";
  if (status === 403) return "Недостаточно прав";
  if (status === 404) return "Не найдено";
  if (status === 409) return "Конфликт: запись нельзя изменить";
  if (status === 422) return "Ошибки в данных";
  if (status === 429) return "Слишком много запросов, подождите немного";
  if (status >= 500) return "Ошибка сервера, попробуйте ещё раз";
  return `Ошибка ${status}`;
}

function parseError(status: number, body: unknown): AdminApiError {
  const detail = body && typeof body === "object" && "detail" in body ? (body as { detail: unknown }).detail : undefined;
  if (typeof detail === "string") return new AdminApiError(status, detail);
  if (Array.isArray(detail)) {
    const errors = detail.map((d) => {
      const item = d as { msg?: string; loc?: unknown[] };
      const loc = Array.isArray(item.loc) ? item.loc.filter((x) => x !== "body").join(".") : "";
      return `${loc ? loc + ": " : ""}${item.msg ?? "неверное значение"}`;
    });
    return new AdminApiError(status, fallback(status), errors);
  }
  if (detail && typeof detail === "object") {
    const d = detail as { message?: unknown; errors?: unknown };
    const errors = Array.isArray(d.errors) ? d.errors.map(String) : [];
    return new AdminApiError(status, typeof d.message === "string" ? d.message : fallback(status), errors);
  }
  return new AdminApiError(status, fallback(status));
}

async function request<T>(method: string, path: string, json?: unknown, asText = false): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/admin${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: json !== undefined ? { "content-type": "application/json" } : undefined,
      body: json !== undefined ? JSON.stringify(json) : undefined,
    });
  } catch {
    throw new AdminApiError(0, "Нет связи с сервером");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (res.ok && asText) return text as T;
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw parseError(res.status, data);
  return data as T;
}

export const adminApi = {
  get: <T>(path: string) => request<T>("GET", path),
  text: (path: string) => request<string>("GET", path, undefined, true),
  post: <T>(path: string, json: unknown = {}) => request<T>("POST", path, json),
  put: <T>(path: string, json: unknown = {}) => request<T>("PUT", path, json),
  patch: <T>(path: string, json: unknown = {}) => request<T>("PATCH", path, json),
  del: (path: string) => request<void>("DELETE", path),
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "Неизвестная ошибка";
}

export function errorList(e: unknown): string[] {
  return e instanceof AdminApiError ? e.errors : [];
}

export const isStatus = (e: unknown, status: number) => e instanceof ApiError && e.status === status;

/** Message for a failed delete: content from files (409) cannot be deleted, only unpublished. */
export function deleteErrorMessage(e: unknown): string {
  if (isStatus(e, 409)) return errorMessage(e) || "Запись из файлов контента нельзя удалить. Снимите её с публикации.";
  return errorMessage(e);
}

type ResourceState<T> = { data: T | undefined; error: string | null; status: number | null; loading: boolean };

/**
 * GET an admin endpoint and keep the result. `path` null waits. `reload()` refetches,
 * `mutate()` updates the cached data locally (optimistic updates).
 */
export function useAdminResource<T>(path: string | null) {
  const [state, setState] = React.useState<ResourceState<T>>({ data: undefined, error: null, status: null, loading: true });
  const [nonce, setNonce] = React.useState(0);

  React.useEffect(() => {
    if (path === null) return;
    let alive = true;
    adminApi.get<T>(path).then(
      (data) => alive && setState({ data, error: null, status: null, loading: false }),
      (e: unknown) => alive && setState((s) => ({ ...s, error: errorMessage(e), status: e instanceof ApiError ? e.status : null, loading: false })),
    );
    return () => {
      alive = false;
    };
  }, [path, nonce]);

  const reload = React.useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null, status: null }));
    setNonce((n) => n + 1);
  }, []);
  const mutate = React.useCallback((fn: (d: T) => T) => setState((s) => (s.data === undefined ? s : { ...s, data: fn(s.data) })), []);

  return { ...state, reload, mutate };
}
