// Thin typed client for the FastAPI backend. Always same-origin (/api/*): the Next.js route
// handler in src/app/api/[...path]/route.ts proxies to BACKEND_URL with cookies.

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function errorMessage(status: number, body: unknown): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
    if (d && typeof d === "object" && !Array.isArray(d) && "message" in d) {
      const { message, errors } = d as { message?: unknown; errors?: unknown };
      const list = Array.isArray(errors) ? errors.filter((e): e is string => typeof e === "string") : [];
      return [typeof message === "string" ? message : "Неверные данные", ...list.slice(0, 3)].join("\n");
    }
    if (Array.isArray(d) && d.length) {
      const first = d[0] as { msg?: string; loc?: unknown[] };
      const field = Array.isArray(first.loc) ? first.loc[first.loc.length - 1] : "";
      return `${field ? field + ": " : ""}${first.msg ?? "Неверные данные"}`;
    }
  }
  if (status === 401) return "Требуется вход";
  if (status === 403) return "Недостаточно прав";
  if (status === 404) return "Не найдено";
  if (status >= 500) return "Ошибка сервера, попробуйте ещё раз";
  return `Ошибка ${status}`;
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const h = new Headers(headers);
  let body = rest.body;
  if (json !== undefined) {
    h.set("content-type", "application/json");
    body = JSON.stringify(json);
  }
  const res = await fetch(`/api${path}`, { credentials: "same-origin", cache: "no-store", ...rest, headers: h, body });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw new ApiError(res.status, errorMessage(res.status, data));
  return data as T;
}

export const get = <T,>(path: string) => api<T>(path);
export const post = <T,>(path: string, json?: unknown) => api<T>(path, { method: "POST", json: json ?? {} });
export const put = <T,>(path: string, json?: unknown) => api<T>(path, { method: "PUT", json: json ?? {} });
export const patch = <T,>(path: string, json?: unknown) => api<T>(path, { method: "PATCH", json: json ?? {} });
export const del = (path: string) => api<void>(path, { method: "DELETE" });

/** Multipart upload (FormData). Do not set content-type: the browser adds the boundary. */
export const upload = <T,>(path: string, form: FormData) => api<T>(path, { method: "POST", body: form });

/**
 * POST that answers with text/event-stream. Calls onEvent for each `event:`/`data:` block.
 * Resolves when the stream ends. Abort with the signal.
 */
export async function streamSSE(
  path: string,
  json: unknown,
  onEvent: (event: string, data: Record<string, unknown>) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`/api${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify(json),
    signal,
  });
  if (!res.ok || !res.body) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, errorMessage(res.status, data));
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (data) {
        try {
          onEvent(event, JSON.parse(data));
        } catch {
          /* skip malformed chunk */
        }
      }
    }
  }
}
