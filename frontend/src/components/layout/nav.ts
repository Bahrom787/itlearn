import {
  Award,
  BookOpen,
  Bot,
  CalendarCheck,
  Code2,
  FolderKanban,
  LayoutDashboard,
  Map,
  MessagesSquare,
  Settings,
  ShieldCheck,
  SquareTerminal,
  Trophy,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; admin?: boolean };
export type NavGroup = { label: string | null; items: NavItem[] };

export const NAV: NavGroup[] = [
  { label: null, items: [{ href: "/dashboard", label: "Обзор", icon: LayoutDashboard }] },
  {
    label: "Обучение",
    items: [
      { href: "/courses", label: "Курсы", icon: BookOpen },
      { href: "/roadmap", label: "Дорожная карта", icon: Map },
      { href: "/tutor", label: "ИИ-преподаватель", icon: Bot },
    ],
  },
  {
    label: "Практика",
    items: [
      { href: "/problems", label: "Задачи", icon: Code2 },
      { href: "/daily", label: "Задача дня", icon: CalendarCheck },
      { href: "/projects", label: "Мини-проекты", icon: FolderKanban },
      { href: "/interview", label: "Собеседования", icon: MessagesSquare },
      { href: "/playground", label: "Песочница", icon: SquareTerminal },
    ],
  },
  {
    label: "Прогресс",
    items: [
      { href: "/achievements", label: "Достижения", icon: Award },
      { href: "/leaderboard", label: "Рейтинг", icon: Trophy },
    ],
  },
  {
    label: "Аккаунт",
    items: [
      { href: "/settings", label: "Настройки", icon: Settings },
      { href: "/admin", label: "Админ-панель", icon: ShieldCheck, admin: true },
    ],
  },
];
