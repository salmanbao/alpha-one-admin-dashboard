"use client";

/**
 * PFaaS Platform — Application Shell
 *
 * Spec section 9. Reusable shell that composes Sidebar + Topbar +
 * Breadcrumbs + Command Menu + Global Search + Mobile Nav + page
 * content area. Independent of business modules.
 */

import { useEffect, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { usePayoutRulesEvaluator } from "@/modules/payouts/payout-rules-store";
import { useRiskRulesEvaluator } from "@/lib/risk-rules-store";
// R10 W1 — gap-closure evaluators (exactly-once over the shared log).
import { useScalingEvaluator } from "@/lib/scaling-plan-store";
import { useProfitSplitEvaluator } from "@/lib/profit-split-tiers-store";
import { useDrawdownEvaluator } from "@/lib/drawdown-model-store";
import { usePreTradeEvaluator } from "@/lib/pre-trade-restriction-store";
import { usePortfolioScreeningEvaluator } from "@/lib/portfolio-screening-store";
import { useSecurityEvaluator } from "@/lib/operator-security-store";
import { useChallengeCommercialEvaluator } from "@/lib/challenge-commercial-policy-store";
import { useAddOnEvaluator } from "@/lib/add-on-entitlements-store";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { Breadcrumbs, MobileNav } from "./breadcrumbs";
import { CommandMenu } from "./command-menu";
import { GlobalSearchDialog } from "./global-search";
import { KeyboardShortcutsHelp } from "./keyboard-shortcuts-help";
import { OnboardingWizard } from "./onboarding-wizard";
import { useImpersonation, endImpersonation } from "@/lib/platform/impersonation";
import { Button } from "@/components/ui/button";
import { DemoDataBanner } from "@/components/platform/demo-data";
// Relative import — the @/components/platform/* alias points at the shared
// package; local platform components are opt-in via tsconfig paths.
import { SessionExpiryBanner } from "../platform/session-expiry-banner";
import { PropAiCopilotDrawer } from "./ai-copilot-drawer";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { setSearchOpen, runtime, sidebarCollapsed } = usePlatform();
  // R7 I4 — payout rules engine: evaluates every incoming payout.requested
  // (cross-app intake) on the shared lifecycle log, whichever view the
  // operator is on; outcomes are stamped once and logged as runs.
  usePayoutRulesEvaluator(runtime.tenant?.id ?? "platform");
  // R7 I5 — risk rule engine: reacts to every trade.closed on the shared log.
  useRiskRulesEvaluator(runtime.tenant?.id ?? "platform");
  // R10 W1 — gap-closure evaluators. Each replays the shared lifecycle log
  // through a persisted `lastProcessedSeq` watermark (exactly-once, survives
  // reload) and owns one R10 gap:
  //   A1 scaling milestones, A2 profit-split tiers + first-payout hold,
  //   B1 drawdown watermarks + timezone-aware daily reset,
  //   B2 pre-trade restriction enforcement log,
  //   D1 portfolio screening schedule + KYC expiry sweep,
  //   F1 operator security event log,
  //   A3 challenge commercial policies (fee credit on funding),
  //   A4 add-on entitlement expiry sweep.
  const tenantId = runtime.tenant?.id ?? "platform";
  useScalingEvaluator(tenantId);
  useProfitSplitEvaluator(tenantId);
  useDrawdownEvaluator(tenantId);
  usePreTradeEvaluator(tenantId);
  usePortfolioScreeningEvaluator(tenantId);
  useSecurityEvaluator(tenantId);
  useChallengeCommercialEvaluator(tenantId);
  useAddOnEvaluator(tenantId);
  // PRD L5494 impersonation service — while a session is active the shell
  // shows a persistent banner; only Exit (impersonation_ended) closes it.
  const impersonation = useImpersonation();
  // Ticking clock for the banner countdown (only while a session is live).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!impersonation) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [impersonation]);
  // Auto-expire: the session carries an expiresAt chosen at start; when it
  // passes, end it (audited as auto-expired) so the banner can't linger.
  useEffect(() => {
    if (!impersonation) return;
    const remaining = new Date(impersonation.expiresAt).getTime() - Date.now();
    if (remaining <= 0) {
      endImpersonation("auto-expired");
      return;
    }
    const t = setTimeout(() => endImpersonation("auto-expired"), remaining);
    return () => clearTimeout(t);
  }, [impersonation]);
  const countdown = impersonation
    ? Math.max(0, new Date(impersonation.expiresAt).getTime() - now)
    : 0;
  const countdownLabel = `${Math.floor(countdown / 60_000)}:${String(Math.floor((countdown % 60_000) / 1000)).padStart(2, "0")}`;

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
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-primary-foreground"
      >
        Skip to content
      </a>
      {/* Session expiry warning — fixed banner, appears 5 min before the
          session lapses (audit #7: identical banner in all three apps) */}
      <SessionExpiryBanner />
      <Sidebar />
      <div className={`flex min-w-0 flex-1 flex-col overflow-x-hidden ${sidebarCollapsed ? "md:ml-14" : "md:ml-60"}`}>
        <Topbar />
        {/* Demo-environment provenance banner — states once, globally, that
            all figures are simulated fixtures (gap-analysis Phase 0: never let
            demo data read as production fact). Not dismissible. */}
        <DemoDataBanner />
        {/* Impersonation banner — persistent until the session is exited
            or its duration elapses (auto-expire, audited). */}
        {impersonation ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400 md:px-6"
          >
            <span className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full bg-amber-500 animate-pulse" aria-hidden="true" />
              Impersonating <span className="font-bold">{impersonation.name}</span>
              <span className="font-normal opacity-70">
                · all actions audited under {impersonation.impersonator} · started{" "}
                {new Date(impersonation.startedAt).toLocaleTimeString()} · reason:{" "}
                {impersonation.reason}
              </span>
              <span
                className="rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] tabular-nums"
                aria-label="Time remaining in impersonation session"
              >
                expires in {countdownLabel}
              </span>
            </span>
            <Button size="sm" variant="outline" className="h-7 border-amber-500/40 px-3 text-[11px] text-amber-700 hover:bg-amber-500/20 dark:text-amber-400" onClick={() => endImpersonation()}>
              Exit Impersonation
            </Button>
          </div>
        ) : null}
        <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-4 md:px-6 md:py-6">
          <div className="md:hidden">
            <MobileNav />
          </div>
          <Breadcrumbs />
          {children}
        </main>
        <footer className="mt-auto border-t bg-muted/30 px-4 py-4 text-center text-xs text-muted-foreground md:px-6">
          <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
            <span>
              PFaaS Platform · Multi-tenant prop firm operations
            </span>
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
      <PropAiCopilotDrawer />
    </div>
  );
}
