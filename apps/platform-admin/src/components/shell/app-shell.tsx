"use client";

/**
 * PFaaS Platform — Application Shell
 *
 * Spec section 9. Reusable shell that composes Sidebar + Topbar +
 * Breadcrumbs + Command Menu + Global Search + Mobile Nav + page
 * content area. Independent of business modules.
 */

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import {
  applyDocumentLocaleAttributes,
  getUiPreferencesVersion,
  readUiPreferences,
  subscribeUiPreferences,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { Breadcrumbs } from "./breadcrumbs";
import { CommandMenu } from "./command-menu";
import { GlobalSearchDialog } from "./global-search";
import { KeyboardShortcutsHelp } from "./keyboard-shortcuts-help";
import { OnboardingWizard } from "./onboarding-wizard";
import { ImpersonationBanner } from "@/components/platform/impersonation-banner";
import { SessionExpiryBanner } from "@/components/platform/session-expiry-banner";
import { ReadOnlyGuard } from "@/components/platform/read-only-guard";
import { ApprovalBridge } from "@/components/platform/approval-bridge";
import { PlatformAiCopilotDrawer } from "./ai-copilot-drawer";
import { RoleGuideSheetHost } from "./role-guide-sheet";
import { PageGuideSheetHost } from "./page-guide-sheet";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/apply") || pathname?.startsWith("/account-locked")) {
    return <>{children}</>;
  }
  return <AuthenticatedAppShell>{children}</AuthenticatedAppShell>;
}

function AuthenticatedAppShell({ children }: { children: React.ReactNode }) {
  const { setSearchOpen, sidebarCollapsed } = usePlatform();
  const uiPrefsVersion = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => 0,
  );
  const uiLocale = useMemo(() => {
    void uiPrefsVersion;
    return readUiPreferences().locale;
  }, [uiPrefsVersion]);
  useEffect(() => {
    applyDocumentLocaleAttributes(uiLocale);
  }, [uiLocale]);

  // "/" opens global search when not typing in an input
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setSearchOpen]);

  return (
    <div className="flex min-h-screen w-full bg-background">
      {/* Skip link (audit #10) — first tab stop; jumps past sidebar/header */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:start-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-primary-foreground"
      >
        Skip to content
      </a>
      {/* Session expiry warning — fixed banner, appears 5 min before the
          session lapses (audit #7: identical banner in all three apps) */}
      <SessionExpiryBanner />
      {/* Maker-checker applier (S-09) — applies approved role/API-key/
          staff mutations exactly once, from any screen. Renders null. */}
      <ApprovalBridge />
      <Sidebar />
      <div className={`flex min-w-0 flex-1 flex-col overflow-x-hidden ${sidebarCollapsed ? "md:ms-14" : "md:ms-64"}`}>
        <Topbar />
        <ImpersonationBanner />
        <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-4 md:px-6 md:py-5">
          <Breadcrumbs className="mb-3 lg:hidden" />
          {/* Read-only gate (gap S-24) — during an active View-As
              session the routed view renders but its controls are
              inert; navigation and the banner stay live. */}
          <ReadOnlyGuard>{children}</ReadOnlyGuard>
        </main>
        <footer className="mt-auto border-t bg-muted/30 px-4 py-4 text-center text-xs text-muted-foreground md:px-6">
          <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
            <span>PFaaS Platform · Multi-tenant white-label infrastructure</span>
            <span className="text-muted-foreground/70">
              Press <kbd className="rounded border bg-background px-1 text-[10px]">/</kbd> to search ·{" "}
              <kbd className="rounded border bg-background px-1 text-[10px]">⌘K</kbd> for commands
            </span>
          </div>
        </footer>
      </div>
      <CommandMenu />
      <GlobalSearchDialog />
      <KeyboardShortcutsHelp />
      <OnboardingWizard />
      <PlatformAiCopilotDrawer />
      <RoleGuideSheetHost />
      <PageGuideSheetHost />
    </div>
  );
}
