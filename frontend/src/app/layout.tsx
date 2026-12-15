import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: { default: "ITLearn — учитесь программировать с ИИ-преподавателем", template: "%s · ITLearn" },
  description:
    "Интерактивные курсы по HTML, CSS, JavaScript, TypeScript, React, Python, SQL, Git и алгоритмам: редактор кода, автоматическая проверка решений, XP и ИИ-преподаватель.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
