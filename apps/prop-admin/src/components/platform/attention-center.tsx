"use client";

/**
 * PFaaS Platform — Attention Center (UX Constitution §11)
 *
 * Centralized attention model that categorizes platform events into:
 * - Action Required: someone must perform a task
 * - Warnings: something deserves inspection
 * - Information: no action needed
 *
 * Each item provides direct navigation to the relevant workspace.
 * This is the "Operating Center" the dashboard should be (§4).
 */

import { useMemo, useState, useSyncExternalStore, type ComponentType } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { resolvePayoutDestinationForUser } from "@/lib/platform/prop-role-workspace";
import { resolveTermsInString } from "@/lib/platform/terminology";
import {
  getAttentionGridClasses,
  shouldAttentionGroupSpanFull,
} from "@/modules/overview/overview-layout";
import { Card, CardContent, CardHeader } from "@pfaas/ui/card";
import { Button } from "@pfaas/ui/button";
import {
  AlertCircle,
  AlertTriangle,
  Info,
  ChevronRight,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  Users,
  FileCheck,
  CheckCircle2,
  Radio,
  Server,
  ClipboardCheck,
} from "lucide-react";
import { cn } from "@pfaas/ui/cn";
import {
  getTenantPayouts,
  getTenantBreaches,
  getTenantKyc,
  getTenantTickets,
  getTenantAiInsights,
  getTenantTraders,
  getTenantAudit,
  getUserEvents,
  getTenantChallenges,
  getTraderForUser,
  getTraderPayouts,
  getTraderBreaches,
  getTraderAccounts,
} from "@/lib/platform/mock-data";
import {
  clearAttentionEventResolution,
  formatCurrencyValue,
  getAttentionResolutionsVersion,
  getCrossAppEventsForTenant,
  getCrossAppEventsVersion,
  readAttentionResolutions,
  readCrossAppEvents,
  setAttentionEventResolution,
  subscribeAttentionResolutions,
  subscribeCrossAppEvents,
  type CrossAppEventRecord,
} from "@pfaas/platform-core";
import { effectivePayoutStatus, usePayoutVersion } from "@/modules/payouts/payout-store";
import { effectiveBreachStatus, useBreachVersion } from "@/modules/risk/breach-store";
import { effectiveKycStatus, useKycVersion } from "@/modules/kyc/kyc-store";
import { getEvaluations, useEvaluationVersion } from "@/modules/trading/evaluation-store";
import { useAccountInterventionsVersion } from "@/lib/account-interventions-store";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";

function resolveCrossAppNavigation(
  ev: CrossAppEventRecord,
  user: Parameters<typeof hasPermission>[0],
): { view: string; label: string } {
  const payoutDest = resolvePayoutDestinationForUser(user);
  const canReadChallenges = hasPermission(user, "challenge.read");
  const canReadAccounts = hasPermission(user, "account.read");
  const labelByView: Record<string, string> = {
    "purchase-queue": "Open purchase queue",
    "payouts-pending": "Review payouts",
    payouts: "View payouts",
    "kyc-reviews": "Open KYC queue",
    notifications: "View notifications",
    breaches: "Inspect breaches",
    "trading-accounts": "View accounts",
  };
  if (ev.targetView) {
    if (ev.targetView === "payouts-pending" && !hasPermission(user, "payout.approve")) {
      return { view: payoutDest.viewId, label: payoutDest.label };
    }
    if (ev.targetView === "purchase-queue" && !canReadChallenges) {
      return canReadAccounts
        ? { view: "trading-accounts", label: "View accounts" }
        : { view: "notifications", label: "View notifications" };
    }
    return { view: ev.targetView, label: labelByView[ev.targetView] ?? "Open view" };
  }
  switch (ev.type) {
    case "challenge.purchased":
      return canReadChallenges
        ? { view: "purchase-queue", label: "Open purchase queue" }
        : canReadAccounts
          ? { view: "trading-accounts", label: "View accounts" }
          : { view: "notifications", label: "View notifications" };
    case "payout.requested":
      return { view: payoutDest.viewId, label: payoutDest.label };
    case "kyb.submitted":
      return { view: "kyc-reviews", label: "Open KYC queue" };
    case "tenant.suspended":
    case "tenant.reactivated":
    case "incident.published":
    default:
      return { view: "notifications", label: "View notifications" };
  }
}

function formatCrossAppSource(source: CrossAppEventRecord["source"]): string {
  if (source === "trader") return "Trader Portal";
  if (source === "platform-admin") return "Platform Admin";
  return "Firm Operator";
}

interface AttentionItem {
  id: string;
  title: string;
  detail: string;
  count?: number;
  icon: ComponentType<{ className?: string }>;
  navigateTo: string;
  navigateLabel: string;
}

interface AttentionGroup {
  id: string;
  label: string;
  tone: "action" | "warning" | "info";
  items: AttentionItem[];
}

export function AttentionCenter() {
  const { runtime, navigate, tenant, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  usePayoutVersion();
  useBreachVersion();
  useKycVersion();
  useEvaluationVersion();
  useAccountInterventionsVersion();
  // Round 7: when the operator is a trader, render their PERSONAL
  // attention items (their pending withdrawals, their open breaches,
  // their KYC status, their support tickets) instead of admin-grade
  // items (Payout approvals waiting / At-risk accounts / etc.) that
  // are wrong context for Tom.
  const trader = getTraderForUser(user);
  const crossAppVersion = useSyncExternalStore(
    subscribeCrossAppEvents,
    getCrossAppEventsVersion,
    () => 0,
  );
  const [showResolvedCrossApp, setShowResolvedCrossApp] = useState(false);
  const ackVersion = useSyncExternalStore(
    subscribeAttentionResolutions,
    getAttentionResolutionsVersion,
    () => 0,
  );
  const resolutions = useMemo(() => {
    void ackVersion;
    return readAttentionResolutions();
  }, [ackVersion]);

  const { tenantCrossAppEvents, globalCrossAppEvents } = useMemo(() => {
    void crossAppVersion;
    if (trader) {
      return { tenantCrossAppEvents: [] as CrossAppEventRecord[], globalCrossAppEvents: [] as CrossAppEventRecord[] };
    }
    const all = readCrossAppEvents();
    const scoped = getCrossAppEventsForTenant(all, tid);
    const globals = all.filter((ev) => !ev.tenantId && ev.source === "platform-admin");
    return { tenantCrossAppEvents: scoped, globalCrossAppEvents: globals };
  }, [crossAppVersion, tid, trader]);

  const isCrossAppEventRelevant = useMemo(() => {
    return (ev: CrossAppEventRecord): boolean => {
      switch (ev.type) {
        case "payout.requested":
          return hasPermission(user, "payout.approve") || hasPermission(user, "payout.read");
        case "kyb.submitted":
          return hasPermission(user, "kyc.read") || hasPermission(user, "kyc.approve");
        case "challenge.purchased":
          return (
            hasPermission(user, "challenge.read") ||
            hasPermission(user, "account.write") ||
            hasPermission(user, "settings.manage")
          );
        case "tenant.suspended":
        case "tenant.reactivated":
          return hasPermission(user, "settings.manage") || hasPermission(user, "risk.read");
        case "incident.published":
        default:
          return true;
      }
    };
  }, [user]);

  const allVisibleCrossApp = useMemo(() => {
    const combined = [
      ...tenantCrossAppEvents.map((ev) => ({ ev, scope: "tenant" as const })),
      ...globalCrossAppEvents.map((ev) => ({ ev, scope: "global" as const })),
    ].filter(({ ev }) => isCrossAppEventRelevant(ev));
    return combined.filter(({ ev }) => {
      const rec = resolutions[`${tid}::${ev.id}`];
      if (showResolvedCrossApp) return true;
      return rec?.status !== "resolved";
    });
  }, [tenantCrossAppEvents, globalCrossAppEvents, isCrossAppEventRelevant, resolutions, tid, showResolvedCrossApp]);

  const resolvedCrossAppCount = useMemo(() => {
    const combined = [...tenantCrossAppEvents, ...globalCrossAppEvents].filter((ev) =>
      isCrossAppEventRelevant(ev),
    );
    return combined.filter((ev) => resolutions[`${tid}::${ev.id}`]?.status === "resolved").length;
  }, [tenantCrossAppEvents, globalCrossAppEvents, isCrossAppEventRelevant, resolutions, tid]);

  const currency = tenant.currency ?? "USD";
  const groups = trader
    ? buildTraderAttentionGroups(trader.id, trader.name, tid, runtime.enabledModules, currency)
    : buildAttentionGroups(tid, runtime.enabledModules, user, currency);

  const activeGroups = groups.filter((g) => g.items.length > 0);

  if (allVisibleCrossApp.length === 0 && resolvedCrossAppCount === 0 && activeGroups.length === 0) {
    return (
      <Card className="rounded-xl border-border/80 shadow-xs">
        <CardContent className="flex items-center gap-3.5 px-5 py-4">
          <div className="shrink-0 rounded-full bg-emerald-100 p-2 dark:bg-emerald-950">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">All queues clear</p>
            <p className="text-xs text-muted-foreground">
              No pending approvals, breaches, or alerts assigned to your role need attention right now.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {(allVisibleCrossApp.length > 0 || resolvedCrossAppCount > 0) ? (
        <Card className="overflow-hidden rounded-xl border-primary/30 shadow-xs">
          <CardHeader className="flex min-h-[44px] flex-row flex-wrap items-center gap-2 border-b border-primary/15 bg-primary/8 px-4 py-2.5">
            <Radio className="h-4 w-4 shrink-0 text-primary" />
            <span className="text-sm font-semibold text-foreground">Cross-App Incoming Events</span>
            <span className="font-mono text-xs font-medium tabular-nums text-primary">
              · {allVisibleCrossApp.length} active
            </span>
            {resolvedCrossAppCount > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowResolvedCrossApp((v) => !v)}
                className="ms-auto h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              >
                {showResolvedCrossApp ? "Hide Resolved" : `Show Resolved (${resolvedCrossAppCount})`}
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="divide-y divide-border/60 p-0">
            {allVisibleCrossApp.length === 0 ? (
              <div className="px-4 py-4 text-xs text-muted-foreground">
                All incoming cross-app events for this firm are resolved.
              </div>
            ) : (
              allVisibleCrossApp.slice(0, 8).map(({ ev, scope }) => {
                const target = resolveCrossAppNavigation(ev, user);
                const resolution = resolutions[`${tid}::${ev.id}`];
                const isCritical = ev.severity === "critical";
                const isWarning = ev.severity === "warning";
                const EvIcon =
                  ev.type === "payout.requested"
                    ? Wallet
                    : ev.type === "tenant.suspended" || isCritical
                      ? ShieldAlert
                      : isWarning
                        ? AlertTriangle
                        : Radio;
                const iconBg = isCritical
                  ? "bg-rose-100 dark:bg-rose-950"
                  : isWarning
                    ? "bg-amber-100 dark:bg-amber-950"
                    : "bg-primary/10";
                const iconColor = isCritical
                  ? "text-rose-600 dark:text-rose-400"
                  : isWarning
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-primary";
                return (
                  <div
                    key={ev.id}
                    className={cn(
                      "flex min-h-[56px] flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40",
                      resolution?.status === "resolved" && "opacity-65",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => navigate(target.view)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-start"
                    >
                      <div className={cn("shrink-0 rounded-lg p-1.5", iconBg)}>
                        <EvIcon className={cn("h-3.5 w-3.5", iconColor)} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="truncate text-sm font-medium text-foreground">
                            {ev.title}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {formatCrossAppSource(ev.source)} · {scope === "global" ? "Global notice" : "Firm event"}
                          </span>
                          {resolution ? (
                            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              · {resolution.status === "resolved" ? "Resolved" : "Acknowledged"}
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {ev.actor} · {ev.detail}
                        </p>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {resolution?.status !== "resolved" ? (
                        <>
                          {resolution?.status !== "acknowledged" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 whitespace-nowrap px-2.5 text-[11px]"
                              onClick={() => setAttentionEventResolution(tid, ev.id, "acknowledged", user.name)}
                            >
                              Acknowledge
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-7 whitespace-nowrap px-2.5 text-[11px]"
                            onClick={() => setAttentionEventResolution(tid, ev.id, "resolved", user.name)}
                          >
                            Resolve
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 whitespace-nowrap px-2.5 text-[11px]"
                          onClick={() => clearAttentionEventResolution(tid, ev.id)}
                        >
                          Reopen
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 whitespace-nowrap px-2 text-xs text-primary"
                        onClick={() => navigate(target.view)}
                      >
                        {target.label}
                        <ChevronRight className="ms-1 h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      ) : null}

      {activeGroups.length > 0 ? (
        <div className={getAttentionGridClasses(activeGroups.length)}>
          {activeGroups.map((group, idx) => {
            const toneStyles = toneConfig[group.tone];
            const spanFull = shouldAttentionGroupSpanFull(idx, activeGroups.length);
            return (
              <Card
                key={group.id}
                className={cn(
                  "flex h-full flex-col overflow-hidden rounded-xl border-border/80 shadow-xs",
                  spanFull && "lg:col-span-2",
                )}
              >
                <CardHeader
                  className={cn(
                    "flex h-11 flex-row items-center gap-2 border-b border-border/60 px-4 py-0",
                    toneStyles.headerBg,
                  )}
                >
                  <toneStyles.icon className={cn("h-4 w-4 shrink-0", toneStyles.iconColor)} />
                  <span className="text-sm font-semibold text-foreground">{group.label}</span>
                  <span className={cn("ms-auto font-mono text-xs font-semibold tabular-nums", toneStyles.countColor)}>
                    {group.items.reduce((s, i) => s + (i.count ?? 1), 0)}
                  </span>
                </CardHeader>
                <CardContent className="flex-1 divide-y divide-border/60 p-0">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.navigateTo)}
                        className="flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/40"
                      >
                        <div className={cn("shrink-0 rounded-lg p-1.5", toneStyles.itemIconBg)}>
                          <Icon className={cn("h-3.5 w-3.5", toneStyles.iconColor)} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <span className="truncate text-sm font-medium text-foreground">
                              {resolveTermsInString(item.title, tenant)}
                            </span>
                            {item.count !== undefined && item.count > 1 ? (
                              <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-muted-foreground">
                                {item.count}
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate text-xs text-muted-foreground">
                            {resolveTermsInString(item.detail, tenant)}
                          </p>
                        </div>
                        <span className="hidden shrink-0 whitespace-nowrap text-xs font-medium text-primary sm:inline">
                          {resolveTermsInString(item.navigateLabel, tenant)}
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      </button>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

const toneConfig = {
  action: {
    headerBg: "bg-rose-50 dark:bg-rose-950/30",
    icon: AlertCircle,
    iconColor: "text-rose-600 dark:text-rose-400",
    itemIconBg: "bg-rose-100 dark:bg-rose-950",
    countColor: "text-rose-700 dark:text-rose-400",
  },
  warning: {
    headerBg: "bg-amber-50 dark:bg-amber-950/30",
    icon: AlertTriangle,
    iconColor: "text-amber-600 dark:text-amber-400",
    itemIconBg: "bg-amber-100 dark:bg-amber-950",
    countColor: "text-amber-700 dark:text-amber-400",
  },
  info: {
    headerBg: "bg-teal-50 dark:bg-teal-950/30",
    icon: Info,
    iconColor: "text-teal-600 dark:text-teal-400",
    itemIconBg: "bg-teal-100 dark:bg-teal-950",
    countColor: "text-teal-700 dark:text-teal-400",
  },
};

function buildAttentionGroups(
  tid: string,
  enabledModules: string[],
  user: Parameters<typeof hasPermission>[0],
  currency: string,
): AttentionGroup[] {
  const has = (id: string) => enabledModules.includes(id);
  const can = (permission: string) => hasPermission(user, permission);

  const actionItems: AttentionItem[] = [];
  const warningItems: AttentionItem[] = [];
  const infoItems: AttentionItem[] = [];

  // Action Required: pending payouts (consolidated with >24h aging callout so
  // pending withdrawals are never double-counted in the Action Required header).
  if (has("payouts") && can("payout.approve")) {
    const pending = getTenantPayouts(tid).filter((p) => effectivePayoutStatus(p) === "pending");
    if (pending.length > 0) {
      const totalAmount = pending.reduce((s, p) => s + p.amount, 0);
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      const stuckCount = pending.filter((p) => new Date(p.createdAt).getTime() < cutoff).length;
      const agingNote = stuckCount > 0 ? ` · ${stuckCount} waiting >24h` : "";
      actionItems.push({
        id: "pending-payouts",
        title: "Payout approvals waiting",
        detail: `${pending.length} ${pending.length === 1 ? "request" : "requests"} totaling ${formatCurrencyValue(totalAmount, currency)}${agingNote}`,
        count: pending.length,
        icon: Wallet,
        navigateTo: "payouts-pending",
        navigateLabel: "Review queue",
      });
    }
  }

  // Action Required: KYC reviews
  if (has("kyc") && can("kyc.approve")) {
    const reviewKyc = getTenantKyc(tid).filter((k) => {
      const status = effectiveKycStatus(k);
      return status === "review" || status === "pending";
    });
    if (reviewKyc.length > 0) {
      actionItems.push({
        id: "kyc-reviews",
        title: "KYC reviews needed",
        detail: `${reviewKyc.length} submissions awaiting verification`,
        count: reviewKyc.length,
        icon: FileCheck,
        navigateTo: "kyc-reviews",
        navigateLabel: "Review KYC",
      });
    }
  }

  // Action Required: urgent support tickets (visible to Support Agents and Firm Admins)
  if (has("support") && (can("support.write") || can("support.resolve") || can("support.configure"))) {
    const urgent = getTenantTickets(tid).filter((t) => t.priority === "urgent" && t.status === "open");
    if (urgent.length > 0) {
      actionItems.push({
        id: "urgent-tickets",
        title: "Urgent support tickets",
        detail: `${urgent.length} urgent tickets need immediate response`,
        count: urgent.length,
        icon: Users,
        navigateTo: "support-tickets",
        navigateLabel: "View tickets",
      });
    }
  }

  // Action Required / Warnings: open breaches (deduplicated so critical breaches
  // aren't double-counted in both Action Required and Warnings).
  const hasRiskConfigure = has("risk") && can("risk.configure");
  if (has("risk") && (can("breach.read") || hasRiskConfigure)) {
    const openBreaches = getTenantBreaches(tid).filter((b) => effectiveBreachStatus(b) === "open");
    const criticalBreaches = openBreaches.filter((b) => b.severity === "critical");
    const nonCriticalBreaches = openBreaches.filter((b) => b.severity !== "critical");

    if (hasRiskConfigure && criticalBreaches.length > 0) {
      actionItems.push({
        id: "risk-at-risk-accounts",
        title: "Critical risk breaches need triage",
        detail: `${criticalBreaches.length} account${criticalBreaches.length === 1 ? "" : "s"} breached critical rules — review before payout cycle`,
        count: criticalBreaches.length,
        icon: ShieldAlert,
        navigateTo: "breaches",
        navigateLabel: "Triage breaches",
      });
    }

    const warningBreaches = hasRiskConfigure ? nonCriticalBreaches : openBreaches;
    if (can("breach.read") && warningBreaches.length > 0) {
      const critLabel = !hasRiskConfigure && criticalBreaches.length > 0 ? ` (${criticalBreaches.length} critical)` : "";
      warningItems.push({
        id: "open-breaches",
        title: hasRiskConfigure ? "Non-critical open breaches" : "Open breaches",
        detail: `${warningBreaches.length} open breach${warningBreaches.length === 1 ? "" : "es"}${critLabel} awaiting review`,
        count: warningBreaches.length,
        icon: ShieldAlert,
        navigateTo: "breaches",
        navigateLabel: "Investigate",
      });
    }
  }

  // Action Required / Warnings: Degraded or offline bridge servers
  if (has("trading") && can("account.read") && (can("settings.manage") || can("risk.read"))) {
    const unhealthyBridges = getBridgeServers().filter((s) => s.status !== "online");
    if (unhealthyBridges.length > 0) {
      const offline = unhealthyBridges.filter((s) => s.status === "offline");
      const targetBucket = offline.length > 0 ? actionItems : warningItems;
      targetBucket.push({
        id: "degraded-bridge-servers",
        title: offline.length > 0 ? "Bridge server offline" : "Degraded trading bridge",
        detail: `${unhealthyBridges.map((s) => `${s.name} (${s.status})`).slice(0, 2).join(", ")}${unhealthyBridges.length > 2 ? ` +${unhealthyBridges.length - 2}` : ""}`,
        count: unhealthyBridges.length,
        icon: Server,
        navigateTo: "server-catalog",
        navigateLabel: "Inspect bridges",
      });
    }
  }

  // Action Required / Warnings: Overdue evaluations awaiting promotion decision (> 24h)
  if ((has("trading") && can("evaluation.read")) || (has("challenges") && (can("challenge.read") || can("challenge.update")))) {
    const evalCutoff = Date.now() - 24 * 60 * 60 * 1000;
    const overdueEvals = getEvaluations().filter(
      (e) => e.status === "pending" && new Date(e.requestedAt).getTime() < evalCutoff,
    );
    if (overdueEvals.length > 0) {
      const canOpenEvalQueue = has("trading") && can("evaluation.read");
      actionItems.push({
        id: "overdue-evaluations",
        title: "Overdue evaluations awaiting review",
        detail: `${overdueEvals.length} evaluation${overdueEvals.length === 1 ? "" : "s"} waiting >24h for pass/fail decision`,
        count: overdueEvals.length,
        icon: ClipboardCheck,
        navigateTo: canOpenEvalQueue ? "evaluation-queue" : "challenges",
        navigateLabel: canOpenEvalQueue ? "Review queue" : "View challenges",
      });
    }
  }

  // Warnings: accounts near breach (traders with status breached or suspended)
  if (has("trading") && can("trader.read")) {
    const atRisk = getTenantTraders(tid).filter((t) => t.status === "breached" || t.status === "suspended");
    if (atRisk.length > 0) {
      warningItems.push({
        id: "accounts-at-risk",
        title: "Accounts at risk",
        detail: `${atRisk.length} accounts need attention`,
        count: atRisk.length,
        icon: AlertTriangle,
        navigateTo: "trading-traders",
        navigateLabel: "View traders",
      });
    }
  }

  // Warnings: high-risk KYC
  if (has("kyc") && can("kyc.read")) {
    const highRisk = getTenantKyc(tid).filter((k) => {
      const status = effectiveKycStatus(k);
      return k.riskLevel === "high" && (status === "pending" || status === "review");
    });
    if (highRisk.length > 0) {
      warningItems.push({
        id: "high-risk-kyc",
        title: "High-risk KYC profiles",
        detail: `${highRisk.length} profiles flagged as high risk`,
        count: highRisk.length,
        icon: AlertTriangle,
        navigateTo: "kyc-risk",
        navigateLabel: "Review risk",
      });
    }
  }

  // Information: AI insights
  if (has("ai") && can("ai.read")) {
    const insights = getTenantAiInsights(tid);
    if (insights.length > 0) {
      const opportunities = insights.filter((i) => i.severity === "opportunity");
      if (opportunities.length > 0) {
        infoItems.push({
          id: "ai-opportunities",
          title: "AI opportunities detected",
          detail: opportunities[0].title,
          count: opportunities.length,
          icon: Info,
          navigateTo: "ai-insights",
          navigateLabel: "View insights",
        });
      }
    }
  }

  // Information: funded traders milestone
  if (has("challenges") && (can("challenge.read") || can("evaluation.read"))) {
    const funded = getTenantTraders(tid).filter((t) => t.challengePhase === "funded").length;
    if (funded > 0 && funded % 5 === 0) {
      infoItems.push({
        id: "funded-milestone",
        title: `${funded} funded traders`,
        detail: "Milestone reached — more traders than ever are in funded status",
        icon: Info,
        navigateTo: "challenges-passed",
        navigateLabel: "View",
      });
    }
  }

  // Action Required: unresolved critical-severity audit alerts.
  // Critical entries in the audit log flag actions that broke policy or
  // compliance (e.g. forced KYC approval, manual payout override). Zero
  // critical entries → return null (don't show a 0-count alert, §11).
  if (has("audit") && can("audit.read")) {
    const critical = getTenantAudit(tid).filter((a) => a.severity === "critical");
    if (critical.length > 0) {
      actionItems.push({
        id: "audit-critical-alerts",
        title: "Unresolved audit alerts",
        detail: `${critical.length} critical-severity entries in the audit log`,
        count: critical.length,
        icon: ShieldAlert,
        navigateTo: "audit",
        navigateLabel: "Review audit log",
      });
    }
  }


  // Warnings: failed login attempts in last 24h.
  // The UserEvent stream may carry `LOGIN` events but no explicit
  // `LOGIN_FAILED` type — in that case the count is 0 and the entry is
  // suppressed (per §11 — never show 0-count warning cards).
  if (has("audit") && can("audit.read")) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const failed = getUserEvents(200).filter(
      (e) =>
        (e.eventType as string) === "LOGIN" &&
        e.description.toLowerCase().includes("fail") &&
        new Date(e.timestamp).getTime() >= cutoff,
    );
    if (failed.length > 0) {
      warningItems.push({
        id: "audit-failed-logins",
        title: "Failed login attempts",
        detail: `${failed.length} failed login attempts in the last 24 hours`,
        count: failed.length,
        icon: ShieldCheck,
        navigateTo: "audit-user-events",
        navigateLabel: "Investigate",
      });
    }
  }

  // Warnings: challenges failed this week.
  // Surfaces failed evaluations so operators can spot rule-tightening
  // opportunities or trader-quality dips. Suppress when count is 0 (§11).
  if (has("challenges") && (can("challenge.read") || can("evaluation.read"))) {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const failed = getTenantChallenges(tid).filter(
      (c) => c.status === "failed" && new Date(c.createdAt).getTime() >= cutoff,
    );
    if (failed.length > 0) {
      warningItems.push({
        id: "challenges-failed-this-week",
        title: "Challenges failed this week",
        detail: `${failed.length} evaluations ended in failure in the last 7 days`,
        count: failed.length,
        icon: AlertTriangle,
        navigateTo: "challenges-failed",
        navigateLabel: "Review failures",
      });
    }
  }

  return [
    { id: "action", label: "Action Required", tone: "action" as const, items: actionItems },
    { id: "warning", label: "Warnings", tone: "warning" as const, items: warningItems },
    { id: "info", label: "Information", tone: "info" as const, items: infoItems },
  ];
}

/**
 * Round 7: trader-personal attention groups. Renders Tom's own pending
 * withdrawals, his open breaches, his KYC status, his open support
 * tickets — instead of admin-grade items (Payout approvals waiting /
 * At-risk accounts / Urgent support tickets needing triage) that are
 * wrong context for a single trader.
 */
function buildTraderAttentionGroups(
  traderId: string,
  traderName: string,
  tid: string,
  enabledModules: string[],
  currency: string,
): AttentionGroup[] {
  const has = (id: string) => enabledModules.includes(id);

  const actionItems: AttentionItem[] = [];
  const warningItems: AttentionItem[] = [];
  const infoItems: AttentionItem[] = [];

  // Action Required: My pending withdrawals (awaiting admin approval)
  if (has("payouts")) {
    const pending = getTraderPayouts(traderId).filter((p) => effectivePayoutStatus(p) === "pending");
    if (pending.length > 0) {
      const totalAmount = pending.reduce((s, p) => s + p.amount, 0);
      actionItems.push({
        id: "my-pending-withdrawals",
        title: "Withdrawals awaiting approval",
        detail: `${pending.length} ${pending.length === 1 ? "request" : "requests"} totaling ${formatCurrencyValue(totalAmount, currency)}`,
        count: pending.length,
        icon: Wallet,
        navigateTo: "trader-detail",
        navigateLabel: "View my withdrawals",
      });
    }
  }

  // Action Required: My urgent open support tickets (scoped strictly to this trader)
  if (has("support")) {
    const normalizedName = traderName.trim().toLowerCase();
    const myUrgent = getTenantTickets(tid).filter((t) => {
      if (t.priority !== "urgent" || t.status !== "open") return false;
      const ticketTraderId = (t as { traderId?: string }).traderId;
      if (ticketTraderId) return ticketTraderId === traderId;
      return t.traderName.trim().toLowerCase() === normalizedName;
    });
    if (myUrgent.length > 0) {
      actionItems.push({
        id: "my-urgent-tickets",
        title: "Your urgent support tickets",
        detail: `${myUrgent.length} ${myUrgent.length === 1 ? "ticket" : "tickets"} awaiting response from support`,
        count: myUrgent.length,
        icon: Users,
        navigateTo: "support-tickets",
        navigateLabel: "View my tickets",
      });
    }
  }

  // Warnings: My open breaches
  if (has("risk")) {
    const myBreaches = getTraderBreaches(traderId).filter((b) => effectiveBreachStatus(b) === "open");
    if (myBreaches.length > 0) {
      const critical = myBreaches.filter((b) => b.severity === "critical").length;
      warningItems.push({
        id: "my-open-breaches",
        title: "Your account has open breaches",
        detail: `${myBreaches.length} ${myBreaches.length === 1 ? "breach" : "breaches"} (${critical} critical) — review risk rules`,
        count: myBreaches.length,
        icon: ShieldAlert,
        navigateTo: "breaches",
        navigateLabel: "Review my breaches",
      });
    }
  }

  // Warnings: My account status (breached/suspended)
  if (has("trading")) {
    const accts = getTraderAccounts(traderId);
    const atRisk = accts.filter((a) => a.status === "breached" || a.status === "pending");
    if (atRisk.length > 0) {
      warningItems.push({
        id: "my-accounts-at-risk",
        title: "Your accounts need attention",
        detail: `${atRisk.length} ${atRisk.length === 1 ? "account" : "accounts"} require action`,
        count: atRisk.length,
        icon: AlertTriangle,
        navigateTo: "trader-detail",
        navigateLabel: "View my accounts",
      });
    }
  }

  // Information: trader account summary
  if (has("trading")) {
    const accts = getTraderAccounts(traderId);
    const funded = accts.filter((a) => a.phase === "funded").length;
    if (accts.length > 0) {
      infoItems.push({
        id: "my-account-summary",
        title: `You have ${accts.length} ${accts.length === 1 ? "account" : "accounts"}${funded > 0 ? ` (${funded} funded)` : ""}`,
        detail: "Track your phase progression and account status here.",
        icon: CheckCircle2,
        navigateTo: "trader-detail",
        navigateLabel: "Open my workspace",
      });
    }
  }

  return [
    { id: "action", label: "Action Required", tone: "action" as const, items: actionItems },
    { id: "warning", label: "Warnings", tone: "warning" as const, items: warningItems },
    { id: "info", label: "Information", tone: "info" as const, items: infoItems },
  ];
}
