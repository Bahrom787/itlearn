"use client";

import { ArrowRight, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useTheme } from "next-themes";

import { Logo } from "@/components/layout/logo";
import { useAuth } from "@/components/providers";
import { Button } from "@/components/ui/button";

const LINKS = [
  { href: "#directions", label: "Направления" },
  { href: "#how", label: "Как это устроено" },
  { href: "#features", label: "Возможности" },
];

/** Landing top bar: anchors, theme switch and auth-aware actions (no forced redirect). */
export function LandingNav() {
  const { user, loading } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <header className="sticky top-0 z-40 border-b border-transparent bg-background/70 backdrop-blur-lg supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Разделы страницы">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              {l.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Переключить тему"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            <Sun className="hidden dark:block" />
            <Moon className="dark:hidden" />
          </Button>
          {loading ? (
            <div className="h-9 w-36 animate-pulse rounded-lg bg-muted" />
          ) : user ? (
            <Button asChild>
              <Link href="/dashboard">
                Перейти к обучению <ArrowRight />
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" className="hidden sm:inline-flex">
                <Link href="/login">Войти</Link>
              </Button>
              <Button asChild>
                <Link href="/register">Начать бесплатно</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/** Hero call-to-action buttons that adapt to the session. */
export function HeroActions() {
  const { user } = useAuth();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {user ? (
        <Button asChild size="lg">
          <Link href="/dashboard">
            Продолжить обучение <ArrowRight />
          </Link>
        </Button>
      ) : (
        <>
          <Button asChild size="lg" className="shadow-lg shadow-primary/30">
            <Link href="/register">
              Начать бесплатно <ArrowRight />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/login">У меня есть аккаунт</Link>
          </Button>
        </>
      )}
    </div>
  );
}
