"use client";

import { LogOut, Menu, Moon, Sun, Zap } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import * as React from "react";

import { ProgressRing } from "@/components/dashboard/level-ring";
import { StreakFlame } from "@/components/dashboard/streak-flame";
import { Logo } from "@/components/layout/logo";
import { NAV } from "@/components/layout/nav";
import { useRequireUser } from "@/components/providers";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { User } from "@/lib/types";
import { cn, formatNumber, plural } from "@/lib/utils";

function SidebarNav({ isAdmin, onNavigate }: { isAdmin: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
      {NAV.map((group, i) => {
        const items = group.items.filter((it) => !it.admin || isAdmin);
        if (!items.length) return null;
        return (
          <div key={i} className="flex flex-col gap-0.5">
            {group.label && <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">{group.label}</div>}
            {items.map((it) => {
              const active = pathname === it.href || pathname.startsWith(it.href + "/");
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    active && "bg-sidebar-accent text-sidebar-accent-foreground",
                  )}
                >
                  <it.icon className={cn("size-4", active ? "text-primary" : "text-muted-foreground")} />
                  {it.label}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

function UserMenu() {
  const { user, logout } = useRequireUser();
  const { resolvedTheme, setTheme } = useTheme();
  if (!user) return null;
  const initials = (user.name || user.email).slice(0, 2).toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-2.5 rounded-full p-0.5 pr-3 text-left text-sm transition-colors hover:bg-accent">
          <span className="grid size-8 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{initials}</span>
          <span className="hidden max-w-40 truncate font-medium sm:block">{user.name || user.email}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="flex flex-col">
          <span>{user.name}</span>
          <span className="text-xs font-normal text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          {resolvedTheme === "dark" ? <Sun /> : <Moon />}
          {resolvedTheme === "dark" ? "Светлая тема" : "Тёмная тема"}
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings">Настройки профиля</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void logout()}>
          <LogOut />
          Выйти
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Streak and XP-level pills of the top bar. */
function ProgressIndicators({ user }: { user: User }) {
  const { level, streak } = user;
  const toNext = Math.max(0, level.next_level_xp - level.xp);
  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <Link
            href="/dashboard"
            aria-label={`Серия: ${streak.current} ${plural(streak.current, ["день", "дня", "дней"])} подряд`}
            className={cn(
              "flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold tabular-nums transition-colors hover:bg-accent",
              streak.current > 0 ? "border-streak/30 bg-streak/10 text-streak" : "text-muted-foreground",
            )}
          >
            <StreakFlame active={streak.current > 0} className="size-4" />
            {streak.current}
          </Link>
        </TooltipTrigger>
        <TooltipContent>
          {streak.current > 0
            ? `${streak.current} ${plural(streak.current, ["день", "дня", "дней"])} подряд · рекорд ${streak.best}`
            : "Серии пока нет: решите задачу или пройдите урок сегодня"}
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Link
            href="/achievements"
            aria-label={`Уровень ${level.level}, ${formatNumber(level.xp)} XP`}
            className="flex h-9 items-center gap-2 rounded-full border border-xp/30 bg-xp/10 py-0.5 pl-0.5 pr-3 text-sm font-semibold transition-colors hover:bg-accent"
          >
            <ProgressRing value={level.progress} size={32} stroke={3.5} trackClassName="stroke-xp/20" barClassName="stroke-xp">
              <span className="font-display text-[11px] font-bold text-foreground">{level.level}</span>
            </ProgressRing>
            <span className="flex items-center gap-1 tabular-nums">
              <Zap className="size-3.5 fill-xp text-xp" />
              {formatNumber(level.xp)}
              <span className="hidden font-normal text-muted-foreground sm:inline">XP</span>
            </span>
          </Link>
        </TooltipTrigger>
        <TooltipContent>
          Уровень {level.level} · {level.title}. До следующего: {formatNumber(toNext)} XP
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function ShellSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-6">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

/** Pages that are not part of onboarding but must stay reachable before it is done. */
function skipsOnboarding(pathname: string) {
  return pathname === "/onboarding" || pathname.startsWith("/admin");
}

/** Authenticated layout: sidebar on desktop, sheet on mobile, top bar with progress and user menu. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, refresh } = useRequireUser();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const isAdmin = user?.role === "admin";
  const needsOnboarding = !!user && !user.onboarded && !skipsOnboarding(pathname);
  const focused = pathname === "/onboarding";

  // New learners finish onboarding before anything else.
  React.useEffect(() => {
    if (needsOnboarding) router.replace("/onboarding");
  }, [needsOnboarding, router]);

  // Keep XP, level and streak in the top bar fresh after navigating (lessons and tasks award XP).
  const firstPath = React.useRef(true);
  React.useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    void refresh();
  }, [pathname, refresh]);

  const ready = !loading && !!user && !needsOnboarding;

  if (focused) {
    return (
      <div className="flex min-h-dvh flex-col">
        <header className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <Logo href="/onboarding" />
          <div className="ml-auto">
            <UserMenu />
          </div>
        </header>
        <main className="flex-1">{ready ? children : <ShellSkeleton />}</main>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="flex h-16 items-center px-6">
          <Logo href="/dashboard" />
        </div>
        <SidebarNav isAdmin={isAdmin} />
        <div className="m-3 rounded-xl border bg-card p-3 text-xs leading-relaxed text-muted-foreground">
          ИИ-преподаватель подсказывает и объясняет. Решение остаётся за вами.
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur sm:gap-3 sm:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Меню">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left">
              <SheetTitle className="sr-only">Навигация</SheetTitle>
              <div className="flex h-16 items-center px-6">
                <Logo href="/dashboard" />
              </div>
              <SidebarNav isAdmin={isAdmin} onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <div className="hidden sm:block lg:hidden">
            <Logo href="/dashboard" />
          </div>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {user && <ProgressIndicators user={user} />}
            <UserMenu />
          </div>
        </header>
        <main className="flex-1">{ready ? children : <ShellSkeleton />}</main>
      </div>
    </div>
  );
}

/** Standard page wrapper: title, optional description and actions. */
export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Page({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-6xl px-4 py-8 sm:px-6", className)}>{children}</div>;
}
