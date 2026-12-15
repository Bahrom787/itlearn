"use client";

import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import { afterAuthPath, useAuth } from "@/components/providers";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { post } from "@/lib/api";
import type { User } from "@/lib/types";

import { type AuthErrors, safeNext, validateAuth } from "./auth-utils";

function Field({
  id,
  label,
  error,
  children,
  aside,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {aside}
      </div>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading, setUser } = useAuth();
  const [values, setValues] = React.useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = React.useState<AuthErrors>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [showPassword, setShowPassword] = React.useState(false);
  const next = params.get("next");

  // Already signed in: skip the form.
  React.useEffect(() => {
    if (!loading && user && !busy) router.replace(afterAuthPath(user, safeNext(next)));
  }, [loading, user, busy, next, router]);

  function update(key: keyof typeof values) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      setValues((v) => ({ ...v, [key]: e.target.value }));
      if (errors[key]) setErrors((er) => ({ ...er, [key]: undefined }));
    };
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateAuth(values, mode);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const body =
        mode === "login"
          ? { email: values.email.trim(), password: values.password }
          : { email: values.email.trim(), password: values.password, name: values.name.trim() };
      const u = await post<User>(mode === "login" ? "/auth/login" : "/auth/register", body);
      setUser(u);
      // New accounts (and anyone who skipped it) go through onboarding first.
      router.replace(afterAuthPath(u, safeNext(next)));
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Не удалось выполнить запрос");
      setBusy(false);
    }
  }

  const isLogin = mode === "login";
  const otherHref = `${isLogin ? "/register" : "/login"}${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold tracking-tight">{isLogin ? "С возвращением" : "Создайте аккаунт"}</h1>
      <p className="mt-2 text-muted-foreground">
        {isLogin ? "Войдите, чтобы продолжить обучение." : "Бесплатно. Курсы, задачи с автопроверкой и ИИ-преподаватель сразу после регистрации."}
      </p>

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-4">
        {serverError && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription className="text-destructive">{serverError}</AlertDescription>
          </Alert>
        )}
        {!isLogin && (
          <Field id="name" label="Имя" error={errors.name}>
            <Input
              id="name"
              autoComplete="name"
              value={values.name}
              onChange={update("name")}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? "name-error" : undefined}
              placeholder="Как к вам обращаться"
              className="h-11"
            />
          </Field>
        )}
        <Field id="email" label="Email" error={errors.email}>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={values.email}
            onChange={update("email")}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "email-error" : undefined}
            placeholder="you@example.com"
            className="h-11"
          />
        </Field>
        <Field id="password" label="Пароль" error={errors.password} aside={!isLogin && <span className="text-xs text-muted-foreground">минимум 8 символов</span>}>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={values.password}
              onChange={update("password")}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "password-error" : undefined}
              className="h-11 pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground hover:text-foreground"
              aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          {isLogin ? "Войти" : "Зарегистрироваться"}
          {!busy && <ArrowRight />}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {isLogin ? "Нет аккаунта?" : "Уже есть аккаунт?"}{" "}
        <Link href={otherHref} className="font-medium text-primary hover:underline">
          {isLogin ? "Зарегистрироваться" : "Войти"}
        </Link>
      </p>
    </div>
  );
}

export function AuthFormFallback() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-9 w-56 animate-pulse rounded-lg bg-muted" />
      <div className="h-5 w-72 animate-pulse rounded-lg bg-muted" />
      <div className="mt-8 h-11 animate-pulse rounded-lg bg-muted" />
      <div className="h-11 animate-pulse rounded-lg bg-muted" />
      <div className="h-11 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
