import { BrandPanel } from "@/components/auth/brand-panel";
import { Logo } from "@/components/layout/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.05fr]">
      <div className="relative flex flex-col px-6 py-8 sm:px-10">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-center text-xs text-muted-foreground lg:text-left">Учебный контент ITLearn написан командой платформы. ИИ-преподаватель помогает понять, а не списать.</p>
      </div>
      <BrandPanel />
    </div>
  );
}
