"use client";

import { useEffect, useMemo } from "react";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Briefcase,
  CalendarClock,
  Crown,
  Eye,
  FileSignature,
  GitMerge,
  Headphones,
  Layers,
  Megaphone,
  MessageSquare,
  Microscope,
  PackageCheck,
  Rocket,
  Scale,
  ServerCrash,
  ShieldAlert,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/components/platform/status";
import { usePlatform } from "@/lib/platform/platform-context";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  getTenantAffiliates,
  getTenantCampaigns,
  getTenantPayouts,
  getTenantTickets,
} from "@/lib/platform/mock-data";
import { effectivePayoutStatus, usePayoutVersion } from "@/modules/payouts/payout-store";
import {
  getDefaultDeskRoleForUser,
  getPropRoleWorkspaceProfile,
} from "@/lib/platform/prop-role-workspace";
import {
  setOverviewDeskRole,
  useTraderDeskStore,
  type OverviewDeskRole,
} from "@/lib/platform/trader-desk-store";
import { evaluateTaxFormCompliance } from "@/lib/platform/trader-desk-logic";
import { openPropRoleGuide } from "@/components/shell/role-guide-sheet";
import { getActionGridClasses } from "./overview-layout";

interface DeskAction {
  label: string;
  sublabel: string;
  viewId: string;
  metric?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_TABS: Array<{
  id: OverviewDeskRole;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "ceo", label: "Executive", icon: Briefcase },
  { id: "risk", label: "Risk Desk", icon: ShieldAlert },
  { id: "finance", label: "Finance & Payouts", icon: Wallet },
  { id: "support", label: "Support Desk", icon: Headphones },
  { id: "growth", label: "Growth & Affiliates", icon: TrendingUp },
];

export function RoleDeskWorkbench({
  currency,
  navigate,
}: {
  currency: string;
  navigate: (view: string, params?: Record<string, string>) => void;
}) {
  const { user, runtime, tenant } = usePlatform();
  const store = useTraderDeskStore();
  usePayoutVersion();

  const profile = getPropRoleWorkspaceProfile(user.roles[0]);
  const defaultDesk = getDefaultDeskRoleForUser(user);

  useEffect(() => {
    setOverviewDeskRole(defaultDesk);
  }, [user.id, defaultDesk]);

  const role: OverviewDeskRole = profile.canSwitchAllDesks
    ? store.activeDeskRole
    : profile.deskRole;

  const routeAccessMap = useMemo(() => {
    const enabledIds = new Set(
      moduleRegistry.getEnabledModules(runtime).map((m) => m.manifest.id),
    );
    const map = new Map<string, boolean>();
    for (const mod of moduleRegistry.getAll()) {
      if (mod.manifest.id === "stitch") continue;
      const modEnabled = enabledIds.has(mod.manifest.id);
      for (const r of mod.routes ?? []) {
        const permitted = modEnabled && hasPermission(user, r.permission);
        map.set(r.viewId, permitted);
      }
    }
    return map;
  }, [runtime, user]);

  const canOpenView = (viewId: string) => routeAccessMap.get(viewId) === true;

  // Live firm metrics for Finance, Support, and Growth sub-roles
  const tid = tenant.id;
  const pendingPayouts = getTenantPayouts(tid).filter((p) => effectivePayoutStatus(p) === "pending");
  const pendingPayoutVolume = pendingPayouts.reduce((sum, p) => sum + p.amount, 0);

  const openTickets = getTenantTickets(tid).filter(
    (t) => t.status === "open" || t.status === "in-progress",
  );
  const urgentTickets = openTickets.filter((t) => t.priority === "urgent");

  const activeCampaigns = getTenantCampaigns(tid).filter((c) => c.status === "active");
  const activeAffiliates = getTenantAffiliates(tid).filter((a) => a.status === "active");
  const pendingAffiliateCommissions = activeAffiliates.reduce(
    (sum, a) => sum + a.commissionPending,
    0,
  );

  // Desk workbench store metrics
  const pendingPrePayout = store.prePayoutCases.filter((c) => c.status === "pending_audit").length;
  const openForensics = store.forensicCases.filter((c) => c.status === "open").length;
  const criticalNearBreach = store.nearBreachWatchlist.filter(
    (c) => Math.min(c.dailyLossLimitPct - c.dailyLossUsedPct, c.maxDdLimitPct - c.maxDdUsedPct) <= 0.6,
  ).length;
  const activeNews = store.newsEmbargoes.filter((e) => e.active).length;
  const pendingMerges = store.mergeRequests.filter((m) => m.status === "pending").length;
  const dormantReady = store.inactivityQueue.filter(
    (i) => i.status !== "breached_archived" && i.daysSinceLastTrade >= 30 && i.graceExtensionDays === 0,
  ).length;
  const failedFulfillments = store.fulfillmentOrders.filter((f) => f.bridgeStatus === "failed_retry").length;
  const pendingOutageClaims = store.outageClaims.filter((c) => c.status === "pending").length;
  const taxAlerts = store.contractTaxRecords.filter((r) => {
    const t = evaluateTaxFormCompliance({
      formType: r.formType,
      signedAtIso: r.signedAtIso,
      tinMatched: r.tinMatched,
      ytdPayoutsUsd: r.ytdPayoutsUsd,
    });
    return r.reSignRequired || t.complianceStatus !== "compliant";
  }).length;
  const vipCount = store.vipTraders.length;
  const pendingSocialProof = store.socialProofItems.filter((i) => !i.discordPublished).length;
  const liveModels = store.programModels.filter((m) => m.published).length;

  const deskConfig: Record<
    OverviewDeskRole,
    {
      headline: string;
      subtitle: string;
      kpis: Array<{ label: string; value: string; tone?: string }>;
      actions: DeskAction[];
    }
  > = {
    ceo: {
      headline: "Executive Firm Command Desk",
      subtitle: "Cross-desk triage across payout approvals, dealing-desk liability, commercial models, and VIP retention.",
      kpis: [
        {
          label: "Pending Payouts",
          value: `${pendingPayouts.length} (${formatCurrency(pendingPayoutVolume, currency)})`,
          tone: pendingPayouts.length > 0 ? "text-amber-600 dark:text-amber-400" : undefined,
        },
        { label: "Pre-Payout Risk Queue", value: `${pendingPrePayout} pending` },
        {
          label: "Near-Breach Critical",
          value: `${criticalNearBreach} accounts`,
          tone: criticalNearBreach > 0 ? "text-rose-600 dark:text-rose-400" : undefined,
        },
        { label: "Published Program Models", value: `${liveModels} live` },
      ],
      actions: [
        { label: "Pre-Payout Audit Desk", sublabel: "Profit deductions & risk sign-off", viewId: "pre-payout-audit", metric: `${pendingPrePayout} open`, icon: Scale },
        { label: "Program Models Builder", sublabel: "Instant, Pay-After-Pass & Trials", viewId: "program-models-builder", metric: `${liveModels} live`, icon: Rocket },
        { label: "VIP & Whale Trader Desk", sublabel: "Top lifetime-value accounts & perks", viewId: "vip-trader-desk", metric: `${vipCount} VIPs`, icon: Crown },
        { label: "Bulk Fleet Ops Console", sublabel: "Dual-approval cohort updates & retries", viewId: "bulk-fleet-ops", icon: Layers },
      ],
    },
    risk: {
      headline: "Risk & Dealing Desk Workbench",
      subtitle: "Real-time drawdown radar, pre-payout behavior forensics, tick-level slippage replay, and news blackouts.",
      kpis: [
        { label: "Pre-Payout Audits", value: `${pendingPrePayout} pending` },
        {
          label: "Critical Near-Breach",
          value: `${criticalNearBreach} accounts`,
          tone: criticalNearBreach > 0 ? "text-rose-600 dark:text-rose-400" : undefined,
        },
        { label: "Open Slippage Disputes", value: `${openForensics} cases` },
        { label: "Armed News Embargoes", value: `${activeNews} windows` },
      ],
      actions: [
        { label: "Pre-Payout Audit & Deductions", sublabel: "Consistency, news & martingale scorer", viewId: "pre-payout-audit", metric: `${pendingPrePayout} open`, icon: Scale },
        { label: "Near-Breach Radar", sublabel: "Flatten-only, A-Book shift & alerts", viewId: "near-breach-radar", metric: `${criticalNearBreach} critical`, icon: Activity },
        { label: "Tick Slippage Forensics", sublabel: "Millisecond spread vs. liquidity replay", viewId: "execution-forensics", metric: `${openForensics} open`, icon: Microscope },
        { label: "News Embargo Controller", sublabel: "Blackout windows & leverage limits", viewId: "news-embargo-control", metric: `${activeNews} armed`, icon: CalendarClock },
      ],
    },
    finance: {
      headline: "Finance, Payouts & Settlement Desk",
      subtitle: "Withdrawal queue triage, fraud checks, contract & tax compliance, and accounting ledger reconciliation.",
      kpis: [
        {
          label: "Pending Payouts",
          value: `${pendingPayouts.length} requests`,
          tone: pendingPayouts.length > 0 ? "text-amber-600 dark:text-amber-400" : undefined,
        },
        { label: "Pending Payout Volume", value: formatCurrency(pendingPayoutVolume, currency) },
        {
          label: "Contract & Tax Alerts",
          value: `${taxAlerts} action needed`,
          tone: taxAlerts > 0 ? "text-amber-600 dark:text-amber-400" : undefined,
        },
        {
          label: "Failed Add-On Syncs",
          value: `${failedFulfillments} retries`,
          tone: failedFulfillments > 0 ? "text-rose-600 dark:text-rose-400" : undefined,
        },
      ],
      actions: [
        { label: "Pending Payouts Queue", sublabel: "Approve, hold, or reject trader withdrawals", viewId: "payouts-pending", metric: `${pendingPayouts.length} waiting`, icon: Wallet },
        { label: "Payout Fraud Queue", sublabel: "Inspect flagged payment rails & velocity", viewId: "payout-fraud-queue", icon: ShieldAlert },
        { label: "Contracts & Tax Vault", sublabel: "Agreements, W-8BEN expiry & 1099-NEC", viewId: "contracts-tax-vault", metric: `${taxAlerts} alerts`, icon: FileSignature },
        { label: "Accounting Ledger", sublabel: "Reconcile fee intake and payout outflows", viewId: "accounting", icon: Layers },
        { label: "Account Merge Queue", sublabel: "Validate flat positions & allocation cap", viewId: "account-merge-queue", metric: `${pendingMerges} pending`, icon: GitMerge },
        { label: "Reset & Add-On Fulfillment", sublabel: "Verify resets & retry bridge syncs", viewId: "commercial-fulfillment", metric: `${failedFulfillments} failed`, icon: PackageCheck },
      ],
    },
    support: {
      headline: "Support & Trader Recovery Desk",
      subtitle: "Ticket resolution, response SLAs, audited read-only trader shadowing, and outage claim handling.",
      kpis: [
        { label: "Open Support Tickets", value: `${openTickets.length} open` },
        {
          label: "Urgent SLA Tickets",
          value: `${urgentTickets.length} urgent`,
          tone: urgentTickets.length > 0 ? "text-rose-600 dark:text-rose-400" : undefined,
        },
        {
          label: "Outage Claims Pending",
          value: `${pendingOutageClaims} claims`,
          tone: pendingOutageClaims > 0 ? "text-amber-600 dark:text-amber-400" : undefined,
        },
        { label: "Shadow Sessions Audited", value: `${store.shadowLogs.length} logged` },
      ],
      actions: [
        { label: "Support Tickets", sublabel: "Work open and urgent trader requests", viewId: "support-tickets", metric: `${openTickets.length} open`, icon: MessageSquare },
        { label: 'Read-Only "View As Trader"', sublabel: "Audited mirror with mutations blocked", viewId: "trader-shadow-view", icon: Eye },
        { label: "Outage Compensation Workbench", sublabel: "Match window fills & reverse breaches", viewId: "outage-compensation", metric: `${pendingOutageClaims} open`, icon: ServerCrash },
        { label: "SLA Management", sublabel: "Monitor first-response and resolution SLAs", viewId: "support-sla", icon: CalendarClock },
        { label: "30-Day Inactivity Sweeper", sublabel: "Warnings, grace windows & dormancy sweep", viewId: "inactivity-sweeper", metric: `${dormantReady} ready`, icon: CalendarClock },
        { label: "Contracts & Tax Vault", sublabel: "Re-sign triggers & TIN verification", viewId: "contracts-tax-vault", icon: FileSignature },
      ],
    },
    growth: {
      headline: "Growth, Marketing & Affiliate Desk",
      subtitle: "Manage acquisition campaigns, affiliate partners, retention funnels, and verified trader payout proof.",
      kpis: [
        { label: "Active Campaigns", value: `${activeCampaigns.length} live` },
        { label: "Affiliate Partners", value: `${activeAffiliates.length} active` },
        {
          label: "Pending Commissions",
          value: formatCurrency(pendingAffiliateCommissions, currency),
        },
        { label: "Payout Cards Unposted", value: `${pendingSocialProof} ready` },
      ],
      actions: [
        { label: "Marketing Campaigns", sublabel: "Launch promos and track conversion attribution", viewId: "marketing-campaigns", metric: `${activeCampaigns.length} live`, icon: Rocket },
        { label: "Affiliate Partners", sublabel: "Track partner referrals and commissions", viewId: "affiliates", metric: `${activeAffiliates.length} active`, icon: Crown },
        { label: "Social Proof Publisher", sublabel: "Discord #payouts, Ticker & Trustpilot", viewId: "social-proof-publisher", metric: `${pendingSocialProof} ready`, icon: Megaphone },
        { label: "Firm Analytics", sublabel: "Monitor funnel velocity and cohort retention", viewId: "analytics", icon: TrendingUp },
        { label: "VIP & Whale Trader Desk", sublabel: "High-tier splits, account managers & perks", viewId: "vip-trader-desk", metric: `${vipCount} VIPs`, icon: Crown },
        { label: "Program Models Builder", sublabel: "Instant, Pay-After-Pass & 14-day Trials", viewId: "program-models-builder", metric: `${liveModels} live`, icon: Rocket },
      ],
    },
  };

  const active = deskConfig[role];
  const visibleActions = active.actions
    .filter((act) => canOpenView(act.viewId))
    .slice(0, 4);

  return (
    <section
      aria-label="Role-tailored operational workbench"
      className="rounded-xl border border-border/80 bg-card p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h2 className="text-sm font-semibold text-foreground">{active.headline}</h2>
            {!profile.canSwitchAllDesks ? (
              <span className="text-xs text-muted-foreground">· {profile.accessScope}</span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{active.subtitle}</p>
        </div>

        {profile.canSwitchAllDesks ? (
          <div
            className="flex flex-wrap items-center gap-1 rounded-lg border border-border/70 bg-muted/40 p-1"
            role="tablist"
            aria-label="Role Desk Switcher"
          >
            {ROLE_TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = role === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setOverviewDeskRole(tab.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => openPropRoleGuide()}
            className="h-8 gap-1.5 whitespace-nowrap text-xs"
          >
            <BookOpen className="h-3.5 w-3.5 text-primary" />
            Role permissions &amp; guide
          </Button>
        )}
      </div>

      {/* Role-specific hairline-divided stat strip (zero nested card clutter) */}
      <div className="grid grid-cols-2 divide-y divide-border/60 border-y border-border/60 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {active.kpis.map((k, idx) => (
          <div
            key={k.label}
            className={`py-3 ${idx === 0 ? "sm:pe-4" : idx === active.kpis.length - 1 ? "sm:ps-4" : "sm:px-4"} ${idx % 2 === 1 ? "ps-4 sm:ps-4" : "pe-4 sm:pe-4"}`}
          >
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {k.label}
            </p>
            <p className={`mt-1 font-mono text-sm font-semibold tabular-nums ${k.tone ?? "text-foreground"}`}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* 1-Click Jump Actions filtered strictly to routes this operator can access */}
      {visibleActions.length > 0 ? (
        <div className={`mt-4 ${getActionGridClasses(visibleActions.length)}`}>
          {visibleActions.map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.viewId + act.label}
                type="button"
                onClick={() => navigate(act.viewId)}
                className="group flex h-full w-full flex-col justify-between gap-2.5 rounded-lg border border-border/70 bg-muted/20 p-3.5 text-start transition-all hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-2 text-xs font-semibold text-foreground">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span className="truncate">{act.label}</span>
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                </div>
                <div className="flex w-full items-baseline justify-between gap-2">
                  <span className="truncate text-[11px] text-muted-foreground">
                    {act.sublabel}
                  </span>
                  {act.metric ? (
                    <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-foreground/85">
                      {act.metric}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
