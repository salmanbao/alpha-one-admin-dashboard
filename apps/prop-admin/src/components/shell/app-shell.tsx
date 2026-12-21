"use client";

/**
 * PFaaS Platform — Application Shell
 *
 * Spec section 9. Reusable shell that composes Sidebar + Topbar +
 * Breadcrumbs + Command Menu + Global Search + Mobile Nav + page
 * content area. Independent of business modules.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useSyncSidebarBadges } from "@/lib/platform/use-sync-sidebar-badges";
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
  applyDocumentLocaleAttributes,
  buildCrossAppHandoffUrl,
  getActiveIncidentBannersFor,
  getGlobalIncidentsVersion,
  getPlatformAdminBaseUrl,
  getPlatformGovernanceVersion,
  getTraderPortalBaseUrl,
  getUiPreferencesVersion,
  readPlatformGovernance,
  readUiPreferences,
  subscribeGlobalIncidents,
  subscribePlatformGovernance,
  subscribeUiPreferences,
  type GlobalBannerCategory,
  type GlobalIncidentBanner,
} from "@pfaas/platform-core";
import { AlertTriangle, ExternalLink, Info, Lock, Megaphone, ShieldAlert, X } from "lucide-react";
import { toast } from "@/hooks/use-toast";
// Relative import — the @/components/platform/* alias points at the shared
// package; local platform components are opt-in via tsconfig paths.
import { SessionExpiryBanner } from "../platform/session-expiry-banner";
import { PropAiCopilotDrawer } from "./ai-copilot-drawer";
import { PropRoleGuideSheet } from "./role-guide-sheet";

const INCIDENT_CATEGORY_LABELS: Record<GlobalBannerCategory, string> = {
  "lp-latency": "LP Latency",
  maintenance: "Maintenance",
  "bridge-degradation": "Bridge Degradation",
  "payout-advisory": "Payout Advisory",
  security: "Security",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const { setSearchOpen, runtime, sidebarCollapsed, tenant, user, incomingHandoff, exitIncomingHandoff, navigate } = usePlatform();
  // Keep sidebar pending queue badges live, eager at boot, and tenant/role-scoped.
  useSyncSidebarBadges();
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
  // Live global incident banners broadcast from Platform Super-Admin.
  const globalIncidentsVersion = useSyncExternalStore(
    subscribeGlobalIncidents,
    getGlobalIncidentsVersion,
    () => 0,
  );
  const [dismissedInfoBanners, setDismissedInfoBanners] = useState<string[]>([]);
  const activeGlobalBanners: GlobalIncidentBanner[] = useMemo(() => {
    void globalIncidentsVersion;
    return getActiveIncidentBannersFor("prop-admin").filter(
      (b) => b.severity !== "info" || !dismissedInfoBanners.includes(b.id),
    );
  }, [globalIncidentsVersion, dismissedInfoBanners]);

  // Live Super-Admin Platform Governance snapshot (halt, maintenance, tenant suspension,
  // broadcast announcements, and white-label brand accent overrides).
  const governanceVersion = useSyncExternalStore(
    subscribePlatformGovernance,
    getPlatformGovernanceVersion,
    () => 0,
  );
  const governance = useMemo(() => {
    void governanceVersion;
    return readPlatformGovernance();
  }, [governanceVersion]);
  const isTenantSuspended = governance.suspendedTenantIds.includes(tenantId);
  const isPlatformLocked =
    governance.platformHalt || governance.maintenanceMode || isTenantSuspended;
  const govAnnouncements = useMemo(
    () =>
      governance.announcements.filter(
        (a) =>
          a.active &&
          (a.audience === "all" || a.audience === "prop-admin") &&
          !dismissedInfoBanners.includes(`gov-${a.id}`),
      ),
    [governance.announcements, dismissedInfoBanners],
  );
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

  const brandOverride = governance.tenantBranding[tenantId];
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (brandOverride?.primaryColor) {
      document.documentElement.style.setProperty("--tenant-brand-accent", brandOverride.primaryColor);
    } else {
      document.documentElement.style.removeProperty("--tenant-brand-accent");
    }
  }, [brandOverride?.primaryColor]);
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
  const mutationGuardActive = isSuperAdminReadOnly || isPlatformLocked;

  // Capture-phase read-only mutation guard while Super-Admin View-As OR
  // Platform Lockout / Maintenance / Tenant Suspension is active.
  useEffect(() => {
    if (!mutationGuardActive) return;

    const MUTATION_PATTERN =
      /\b(approve|reject|delete|remove|save|create|publish|suspend|block|disable|enable|reactivate|reset|pay|disqualify|settle|refund|reverse|escalate|intervene|submit|confirm|send|hold|reconcile|start now|end early|close at market|rotate|enroll|begin session|mark recovered|quarantine|ban|dispatch|grant|issue|revoke)\b/i;

    const isAllowedTarget = (el: HTMLElement | null): boolean => {
      if (!el) return true;
      if (el.closest("[data-readonly-allow]")) return true;
      if (el.closest("aside, nav, header, footer")) return true;
      if (el.closest('[role="tablist"], [role="tab"], [role="menuitem"], [role="option"]')) return true;
      const anchor = el.closest("a");
      if (anchor) return true;
      return false;
    };

    const guardTitle = isPlatformLocked
      ? governance.platformHalt
        ? "Platform Halt Active"
        : isTenantSuspended
          ? "Tenant Suspended by Super-Admin"
          : "Maintenance Mode Active"
      : "Read-only View-As mode";
    const guardDesc = isPlatformLocked
      ? governance.haltReason ||
        "Destructive and write actions are locked by Platform Super-Admin governance until lifted."
      : `Mutations are disabled while viewing ${incomingHandoff?.tenantName || tenant.name} as Platform Super-Admin. Exit View-As to make changes.`;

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
          title: guardTitle,
          description: guardDesc,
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
        title: guardTitle,
        description: guardDesc,
        variant: "destructive",
      });
    };

    document.addEventListener("click", onClickCapture, true);
    document.addEventListener("submit", onSubmitCapture, true);
    return () => {
      document.removeEventListener("click", onClickCapture, true);
      document.removeEventListener("submit", onSubmitCapture, true);
    };
  }, [
    mutationGuardActive,
    isPlatformLocked,
    isTenantSuspended,
    governance.platformHalt,
    governance.haltReason,
    incomingHandoff?.tenantName,
    tenant.name,
  ]);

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
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    navigate("trader-shadow-view");
    toast({
      title: `Opened Shadow View for ${impersonation.name}`,
      description: "Read-only trader portal mirror loaded in-app and handoff URL copied.",
    });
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
        className="sr-only focus:not-sr-only focus:absolute focus:start-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-primary-foreground"
      >
        Skip to content
      </a>
      {/* Session expiry warning — fixed banner, appears 5 min before the
          session lapses (audit #7: identical banner in all three apps) */}
      <SessionExpiryBanner />
      <Sidebar />
      <div className={`flex min-w-0 flex-1 flex-col overflow-x-hidden ${sidebarCollapsed ? "md:ms-14" : "md:ms-60"}`}>
        <Topbar />
        {/* Demo-environment provenance banner — states once, globally, that
            all figures are simulated fixtures (gap-analysis Phase 0: never let
            demo data read as production fact). Not dismissible. */}
        <DemoDataBanner />
        {/* White-label brand accent indicator pushed from Platform Admin */}
        {brandOverride?.primaryColor ? (
          <div
            className="flex items-center justify-between border-b px-4 py-1 text-[11px] md:px-6"
            style={{
              backgroundColor: `${brandOverride.primaryColor}14`,
              borderColor: `${brandOverride.primaryColor}40`,
            }}
          >
            <span className="flex items-center gap-2 font-medium">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: brandOverride.primaryColor }}
              />
              <span>
                White-Label Theme Active:{" "}
                <strong>{brandOverride.brandTitle || tenant.name}</strong>
                {brandOverride.customDomain ? ` · ${brandOverride.customDomain}` : ""}
              </span>
            </span>
            <span className="font-mono text-[10px] opacity-75">
              {brandOverride.primaryColor}
            </span>
          </div>
        ) : null}
        {/* Persistent Platform Lockout / Maintenance / Tenant Suspension Banner */}
        {isPlatformLocked ? (
          <div
            role="alert"
            data-readonly-allow="true"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-600/50 bg-rose-600/20 px-4 py-2.5 text-xs font-semibold text-rose-950 dark:text-rose-100 md:px-6"
          >
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300" aria-hidden="true" />
              <span className="inline-flex shrink-0 items-center rounded border border-rose-600/40 bg-rose-600/20 px-1.5 py-0.5 text-[10px] font-semibold">
                {governance.platformHalt
                  ? "Platform Halt"
                  : isTenantSuspended
                    ? "Tenant Suspended"
                    : "Maintenance Lock"}
              </span>
              <span>
                {governance.platformHalt
                  ? "Emergency fleet-wide halt is active — all write & payout mutations are locked."
                  : isTenantSuspended
                    ? `Workspace ${tenant.name} has been suspended by Platform Super-Admin — destructive actions are blocked.`
                    : "Platform maintenance mode is active — mutations are paused until cleared."}
              </span>
              {governance.haltReason ? (
                <span className="font-normal opacity-90">· {governance.haltReason}</span>
              ) : null}
            </div>
            <span className="shrink-0 font-mono text-[10px] opacity-80">
              Governance guard active
            </span>
          </div>
        ) : null}
        {/* Active Super-Admin Governance Announcements targeting all / prop-admin */}
        {govAnnouncements.map((ann) => {
          const isCrit = ann.severity === "critical";
          const isWarn = ann.severity === "warning";
          return (
            <div
              key={ann.id}
              role={isCrit ? "alert" : "status"}
              data-readonly-allow="true"
              className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs md:px-6 ${
                isCrit
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-900 dark:text-rose-200"
                  : isWarn
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
                    : "border-sky-500/40 bg-sky-500/15 text-sky-900 dark:text-sky-200"
              }`}
            >
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <Megaphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="rounded border border-current/30 px-1.5 py-0.5 text-[10px] font-semibold">
                  Platform notice
                </span>
                <strong className="font-bold">{ann.title}</strong>
                <span className="opacity-90">— {ann.body}</span>
                <span className="text-[11px] opacity-75">· {ann.publishedBy}</span>
              </div>
              {!isCrit ? (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  data-readonly-allow="true"
                  className="h-6 w-6 shrink-0"
                  aria-label={`Dismiss ${ann.title}`}
                  onClick={() =>
                    setDismissedInfoBanners((prev) =>
                      prev.includes(`gov-${ann.id}`) ? prev : [...prev, `gov-${ann.id}`],
                    )
                  }
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
          );
        })}
        {/* Live Global Incident Banners from Platform Super-Admin */}
        {activeGlobalBanners.map((banner) => {
          const isCritical = banner.severity === "critical";
          const isWarning = banner.severity === "warning";
          const isInfo = banner.severity === "info";
          const Icon = isCritical ? ShieldAlert : isWarning ? AlertTriangle : Info;
          const bannerClasses = isCritical
            ? "border-b border-rose-500/40 bg-rose-500/15 text-rose-900 dark:text-rose-200"
            : isWarning
              ? "border-b border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
              : "border-b border-sky-500/40 bg-sky-500/15 text-sky-900 dark:text-sky-200";
          const iconClasses = isCritical
            ? "text-rose-600 dark:text-rose-400"
            : isWarning
              ? "text-amber-600 dark:text-amber-400"
              : "text-sky-600 dark:text-sky-400";
          const badgeClasses = isCritical
            ? "border-rose-500/40 bg-rose-500/20 text-rose-800 dark:text-rose-200"
            : isWarning
              ? "border-amber-500/40 bg-amber-500/20 text-amber-800 dark:text-amber-200"
              : "border-sky-500/40 bg-sky-500/20 text-sky-800 dark:text-sky-200";
          return (
            <div
              key={banner.id}
              role={isCritical ? "alert" : "status"}
              data-readonly-allow="true"
              className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs md:px-6 ${bannerClasses}`}
            >
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <Icon className={`h-4 w-4 shrink-0 ${iconClasses}`} aria-hidden="true" />
                <span
                  className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badgeClasses}`}
                >
                  {INCIDENT_CATEGORY_LABELS[banner.category] ?? banner.category}
                </span>
                {banner.incidentId ? (
                  <span className="shrink-0 font-mono text-[10px] opacity-80">
                    {banner.incidentId}
                  </span>
                ) : null}
                <strong className="font-bold">{banner.title}</strong>
                <span className="opacity-90">— {banner.message}</span>
                {banner.eta ? (
                  <span className="shrink-0 rounded bg-background/50 px-1.5 py-0.5 font-mono text-[10px] font-medium">
                    ETA: {banner.eta}
                  </span>
                ) : null}
                <span className="shrink-0 text-[11px] opacity-75">
                  · Published by {banner.publishedBy}
                </span>
              </div>
              {isInfo ? (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  data-readonly-allow="true"
                  className="h-6 w-6 shrink-0 text-sky-800 hover:bg-sky-500/20 dark:text-sky-200"
                  aria-label={`Dismiss ${banner.title}`}
                  title="Dismiss notice"
                  onClick={() =>
                    setDismissedInfoBanners((prev) =>
                      prev.includes(banner.id) ? prev : [...prev, banner.id],
                    )
                  }
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <span className="shrink-0 text-[10px] font-semibold opacity-75">
                  Platform incident
                </span>
              )}
            </div>
          );
        })}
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
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              Impersonating <span className="font-bold">{impersonation.name}</span>
              <span className="font-normal opacity-80">
                · all actions audited under {impersonation.impersonator} · started{" "}
                {new Date(impersonation.startedAt).toLocaleTimeString()} · reason:{" "}
                {impersonation.reason}
              </span>
              <span
                className="font-mono text-[11px] font-semibold tabular-nums"
                aria-label="Time remaining in impersonation session"
              >
                · expires in {countdownLabel}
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
      <PropRoleGuideSheet />
      <OnboardingWizard />
      <PropAiCopilotDrawer />
    </div>
  );
}
