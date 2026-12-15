import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthForm, AuthFormFallback } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Регистрация" };

export default function Page() {
  return (
    <Suspense fallback={<AuthFormFallback />}>
      <AuthForm mode="register" />
    </Suspense>
  );
}
