"use client";

import { AdminNav } from "@/components/admin/admin-nav";
import { useRequireUser } from "@/components/providers";
import { Skeleton } from "@/components/ui/skeleton";

/** Admin section: admin-only guard (non-admins are redirected to /dashboard) and sub-navigation. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useRequireUser({ admin: true });
  if (loading || !user || user.role !== "admin") {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-4 p-6">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  return (
    <>
      <AdminNav />
      {children}
    </>
  );
}
