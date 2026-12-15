/** Only same-site relative paths are allowed as a post-login redirect target. */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (next.startsWith("/login") || next.startsWith("/register")) return fallback;
  return next;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AuthErrors = Partial<Record<"name" | "email" | "password", string>>;

export function validateAuth(values: { email: string; password: string; name?: string }, mode: "login" | "register"): AuthErrors {
  const errors: AuthErrors = {};
  if (mode === "register" && !values.name?.trim()) errors.name = "Введите имя";
  if (!values.email.trim()) errors.email = "Введите email";
  else if (!EMAIL_RE.test(values.email.trim())) errors.email = "Некорректный email";
  if (!values.password) errors.password = "Введите пароль";
  else if (mode === "register" && values.password.length < 8) errors.password = "Минимум 8 символов";
  return errors;
}
