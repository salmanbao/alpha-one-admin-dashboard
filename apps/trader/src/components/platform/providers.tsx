"use client";

import { useEffect, useMemo } from "react";
import {
  DEFAULT_AUTH_USER,
  DEFAULT_TENANT_CONTEXT,
  PlatformProvider,
} from "@pfaas/platform-core/platform-context";
import { Toaster } from "@/components/ui/toaster";
import { ErrorBoundary } from "@/components/platform/error-boundary";
import { useTraderStore } from "@/lib/trader-store";

export function Providers({ children }: { children: React.ReactNode }) {
  const store = useTraderStore();

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("dark", Boolean(store.profile.darkMode));
  }, [store.profile.darkMode]);

  const initialUser = useMemo(
    () => ({
      ...DEFAULT_AUTH_USER,
      id: "trader-alex",
      tenantId: store.profile.tenantId,
      traderId: store.profile.traderId,
      name: store.profile.fullName,
      email: store.profile.email,
      avatarUrl: store.profile.avatarUrl,
      initials: store.profile.fullName
        .split(" ")
        .map((part) => part[0] ?? "")
        .join("")
        .slice(0, 2)
        .toUpperCase(),
    }),
    [
      store.profile.avatarUrl,
      store.profile.email,
      store.profile.fullName,
      store.profile.tenantId,
      store.profile.traderId,
    ],
  );

  const initialTenant = useMemo(
    () => ({
      ...DEFAULT_TENANT_CONTEXT,
      id: store.profile.tenantId,
      name: store.profile.tenantName,
      branding: {
        ...DEFAULT_TENANT_CONTEXT.branding,
        name: store.profile.tenantName,
      },
    }),
    [store.profile.tenantId, store.profile.tenantName],
  );

  return (
    <PlatformProvider
      initialUser={initialUser}
      initialTenant={initialTenant}
      initialTenants={[initialTenant]}
    >
      <ErrorBoundary>{children}</ErrorBoundary>
      <Toaster />
    </PlatformProvider>
  );
}
