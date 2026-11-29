"use client";

/**
 * PFaaS Platform — Root Providers
 *
 * Mounts the platform context (tenant + auth + router + module runtime)
 * and the toaster. Shows a boot screen while the platform initializes,
 * then transitions to the dashboard.
 */

import { useState, useEffect } from "react";
import { PlatformProvider } from "@/lib/platform/platform-context";
import { bootstrapModules } from "@/lib/platform/module-bootstrap";
import { applyThemeMode } from "@/lib/platform/theme-engine";
import { Toaster } from "@/components/ui/toaster";

// Bootstrap modules at import time so the registry is populated
// before any component renders. This is idempotent.
bootstrapModules();

export function Providers({ children }: { children: React.ReactNode }) {
  // Always match SSR initial HTML on first paint, then mount the full
  // client PlatformProvider immediately on hydration (no fake multi-step
  // boot timer that can stall or block first-load rendering).
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      applyThemeMode("light");
    } catch { /* ignore */ }
    try {
      const autostart = new URLSearchParams(window.location.search).get("autostart") === "1";
      window.sessionStorage.setItem("pfaas:booted", "1");
      if (autostart) {
        window.sessionStorage.setItem("pfaas:autostart", "1");
      }
    } catch { /* ignore */ }
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Preparing workspace…
      </div>
    );
  }
  return (
    <PlatformProvider>
      {children}
      <Toaster />
    </PlatformProvider>
  );
}
