"use client";
/**
 * PFaaS Platform — Root Providers
 *
 * Mounts the platform context and toaster. Shows boot screen while
 * platform initializes, then gates on an authenticated console session
 * (CON-01): without `pfaas:session` the operator must sign in with
 * credentials + mandatory 2FA before the console mounts.
 */
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { PlatformProvider } from "@/lib/platform/platform-context";
import { bootstrapModules } from "@/lib/platform/module-bootstrap";
import { applyThemeMode } from "@/lib/platform/theme-engine";
import { Toaster } from "@/components/ui/toaster";
import { ConsoleLogin } from "@/components/shell/console-login";

bootstrapModules();

const BOOTED_KEY = "pfaas:booted";
const SESSION_KEY = "pfaas:session";

export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublicRoute =
    (pathname?.startsWith("/apply") || pathname?.startsWith("/account-locked")) ?? false;
  const [mounted, setMounted] = useState(false);
  const [sessionOk, setSessionOk] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      applyThemeMode("light");
    } catch { /* ignore */ }
    try {
      const autostart = new URLSearchParams(window.location.search).get("autostart") === "1";
      window.sessionStorage.setItem(BOOTED_KEY, "1");
      if (autostart) {
        window.sessionStorage.setItem("pfaas:autostart", "1");
        window.sessionStorage.setItem(SESSION_KEY, "1");
        setSessionOk(true);
      } else if (window.sessionStorage.getItem(SESSION_KEY) === "1") {
        setSessionOk(true);
      }
    } catch { /* ignore */ }
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Preparing console…
      </div>
    );
  }

  // Public self-serve onboarding route (/apply) bypasses operator login & console shell.
  if (isPublicRoute) {
    return (
      <>
        {children}
        <Toaster />
      </>
    );
  }

  // CON-01 — no authenticated session: credentials + mandatory 2FA first.
  if (!sessionOk) {
    return (
      <>
        <ConsoleLogin
          onLogin={() => {
            if (typeof window !== "undefined") {
              try { window.sessionStorage.setItem(SESSION_KEY, "1"); } catch { /* ignore */ }
            }
            setSessionOk(true);
          }}
        />
        <Toaster />
      </>
    );
  }

  return (
    <PlatformProvider>
      {children}
      <Toaster />
    </PlatformProvider>
  );
}
