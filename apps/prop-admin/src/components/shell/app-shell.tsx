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
import { Breadcrumbs } from "./breadcrumbs";
import { CommandMenu } from "./command-menu";
import { GlobalSearchDialog } from "./global-search";
import { KeyboardShortcutsHelp } from "./keyboard-shortcuts-help";
import { OnboardingWizard } from "./onboarding-wizard";
import { useImpersonation, endImpersonation } from "@/lib/platform/impersonation";
import { Button } from "@/components/ui/button";
import { DemoDataBanner } from "@/components/platform/demo-data";
import {
  buildCrossAppHandoffUrl,
  getPlatformAdminBaseUrl,
  getTraderPortalBaseUrl,
} from "@pfaas/platform-core";
import { ExternalLink, ShieldAlert } from "lucide-react";
import { toast } from "@/hooks/use-toast";
// Relative import — the @/components/platform/* alias points at the shared
// package; local platform components are opt-in via tsconfig paths.
import { SessionExpiryBanner } from "../platform/session-expiry-banner";
import { PropAiCopilotDrawer } from "./ai-copilot-drawer";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { setSearchOpen, runtime, sidebarCollapsed, tenant, user, incomingHandoff, exitIncomingHandoff } = usePlatform();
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

  const isSuperAdminReadOnly =
    incomingHandoff?.source === "platform-admin" && incomingHandoff.readOnly !== false;

  // Capture-phase read-only mutation guard while Super-Admin View-As is active.
  // Allows navigation (sidebar, topbar, tabs, links, search/filter inputs) and
  // any control marked `data-readonly-allow`, while blocking destructive/write mutations.
  useEffect(() => {
    if (!isSuperAdminReadOnly) return;

    const MUTATION_PATTERN =
      /\b(approve|reject|delete|remove|save|create|publish|suspend|block|disable|enable|reactivate|reset|pay|disqualify|settle|refund|reverse|escalate|intervene|submit|confirm|send|hold|reconcile|start now|end early|close at market|rotate|enroll|begin session|mark recovered)\b/i;

    const isAllowedTarget = (el: HTMLElement | null): boolean => {
      if (!el) return true;
      if (el.closest("[data-readonly-allow]")) return true;
      if (el.closest("aside, nav, header, footer")) return true;
      if (el.closest('[role="tablist"], [role="tab"], [role="menuitem"], [role="option"]')) return true;
      const anchor = el.closest("a");
      if (anchor) return true;
      return false;
    };

    const onClickCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || isAllowedTarget(target)) return;
      const btn = target.closest('button, [role="button"], input[type="submit"]') as HTMLElement | null;
      if (!btn) return;
      if (btn.hasAttribute("data-readonly-allow") || btn.closest("[data-readonly-allow]")) return;
      const label = (btn.textContent || btn.getAttribute("aria-label") || "").trim();
      const isSubmit = (btn as HTMLButtonElement).type === "submit";
      if (isSubmit || MUTATION_PATTERN.test(label)) {
        e.preventDefault();
        e.stopPropagation();
        toast({
          title: "Read-only View-As mode",
          description: `Mutations are disabled while viewing ${incomingHandoff?.tenantName || tenant.name} as Platform Super-Admin. Exit View-As to make changes.`,
          variant: "destructive",
        });
      }
    };

    const onSubmitCapture = (e: SubmitEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && isAllowedTarget(target)) return;
      e.preventDefault();
      e.stopPropagation();
      toast({
        title: "Read-only View-As mode",
        description: "Form submissions are blocked while in Super-Admin View-As mode.",
        variant: "destructive",
      });
    };

    document.addEventListener("click", onClickCapture, true);
    document.addEventListener("submit", onSubmitCapture, true);
    return () => {
      document.removeEventListener("click", onClickCapture, true);
      document.removeEventListener("submit", onSubmitCapture, true);
    };
  }, [isSuperAdminReadOnly, incomingHandoff?.tenantName, tenant.name]);

  const openTraderPortalViewAs = () => {
    if (!impersonation || typeof window === "undefined") return;
    const url = buildCrossAppHandoffUrl(getTraderPortalBaseUrl(), {
      source: "prop-admin",
      tenantId: tenant.id,
      tenantName: tenant.name,
      traderId: impersonation.traderId,
      traderName: impersonation.name,
      traderEmail: impersonation.traderEmail,
      actorName: user.name,
      actorRole: user.roles[0],
      reason: impersonation.reason,
      readOnly: true,
      returnUrl: window.location.href,
      expiresAt: impersonation.expiresAt,
    });
    window.open(url, "_blank", "noopener,noreferrer");
  };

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
        {/* Incoming Super-Admin View-As banner — persistent while inspecting tenant */}
        {incomingHandoff?.source === "platform-admin" ? (
          <div
            role="status"
            data-readonly-allow="true"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/20 px-4 py-2 text-xs font-semibold text-amber-900 dark:text-amber-300 md:px-6"
          >
            <span className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>
                Super-Admin View-As: Viewing{" "}
                <strong className="font-bold">
                  {incomingHandoff.tenantName || tenant.name}
                </strong>{" "}
                (Read-Only)
              </span>
              <span className="font-normal opacity-80">
                · initiated by {incomingHandoff.actorName}
                {incomingHandoff.reason ? ` · reason: ${incomingHandoff.reason}` : ""}
              </span>
            </span>
            <div className="flex items-center gap-2">
              <a
                href={incomingHandoff.returnUrl || getPlatformAdminBaseUrl()}
                data-readonly-allow="true"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-600/40 bg-background/80 px-2.5 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-500/20 dark:text-amber-200"
              >
                <ExternalLink className="h-3 w-3" />
                Return to Platform Admin
              </a>
              <Button
                size="sm"
                variant="outline"
                data-readonly-allow="true"
                className="h-7 border-amber-600/40 px-2.5 text-[11px] text-amber-900 hover:bg-amber-500/20 dark:text-amber-200"
                onClick={exitIncomingHandoff}
              >
                Exit View-As
              </Button>
            </div>
          </div>
        ) : null}
        {/* Impersonation banner — persistent until the session is exited
            or its duration elapses (auto-expire, audited). */}
        {impersonation ? (
          <div
            role="status"
            data-readonly-allow="true"
            className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400 md:px-6"
          >
            <span className="flex flex-wrap items-center gap-2">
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
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                data-readonly-allow="true"
                className="h-7 gap-1 border-amber-500/40 bg-background/70 px-2.5 text-[11px] text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
                onClick={openTraderPortalViewAs}
              >
                <ExternalLink className="h-3 w-3" />
                Open Trader Portal (View-As)
              </Button>
              <Button
                size="sm"
                variant="outline"
                data-readonly-allow="true"
                className="h-7 border-amber-500/40 px-3 text-[11px] text-amber-700 hover:bg-amber-500/20 dark:text-amber-400"
                onClick={() => endImpersonation()}
              >
                Exit Impersonation
              </Button>
            </div>
          </div>
        ) : null}
        <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-4 md:px-6 md:py-5">
          <Breadcrumbs className="mb-3 lg:hidden" />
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
