"use client";

import { BookOpen, Bot, CalendarCheck, Code2, FolderKanban, LayoutDashboard, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/admin", label: "Обзор", icon: LayoutDashboard, exact: true },
  { href: "/admin/users", label: "Пользователи", icon: Users },
  { href: "/admin/courses", label: "Курсы и уроки", icon: BookOpen },
  { href: "/admin/problems", label: "Задачи", icon: Code2 },
  { href: "/admin/projects", label: "Проекты и треки", icon: FolderKanban },
  { href: "/admin/daily", label: "Задача дня", icon: CalendarCheck },
  { href: "/admin/ai", label: "ИИ", icon: Bot },
];

/** Sub-navigation of the admin panel (horizontal, scrolls on small screens). */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <div className="border-b bg-card/40">
      <div className="mx-auto flex w-full max-w-7xl items-center gap-3 px-4 sm:px-6">
        <span className="hidden shrink-0 items-center gap-1.5 py-3 text-sm font-semibold text-primary md:flex">
          <ShieldCheck className="size-4" />
          Админ-панель
        </span>
        <nav className="-mb-px flex min-w-0 flex-1 gap-1 overflow-x-auto" aria-label="Разделы админ-панели">
          {ITEMS.map((it) => {
            const active = it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");
            return (
              <Link
                key={it.href}
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-2 border-b-2 border-transparent px-3 py-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                  active && "border-primary text-foreground",
                )}
              >
                <it.icon className={cn("size-4", active && "text-primary")} />
                {it.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

/** Admin page wrapper: wider than the learner pages, dense tables fit. */
export function AdminPage({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-7xl px-4 py-6 sm:px-6", className)}>{children}</div>;
}

/** Breadcrumbs: [{label, href?}] */
export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Навигация" className="mb-3 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {i > 0 && <span className="text-muted-foreground/50">/</span>}
          {it.href ? (
            <Link href={it.href} className="hover:text-foreground">
              {it.label}
            </Link>
          ) : (
            <span className="text-foreground">{it.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
