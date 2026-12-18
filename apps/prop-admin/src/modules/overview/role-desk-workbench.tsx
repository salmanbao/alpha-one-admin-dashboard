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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/components/platform/status";
import { usePlatform } from "@/lib/platform/platform-context";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { hasPermission } from "@/lib/platform/permission-engine";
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

interface DeskAction {
  label: string;
  sublabel: string;
  viewId: string;
  badge?: string;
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
  const { user, runtime } = usePlatform();
  const store = useTraderDeskStore();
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
      const modEnabled = enabledIds.has(mod.manifest.id);
      for (const r of mod.routes ?? []) {
        const permitted = modEnabled && hasPermission(user, r.permission);
        map.set(r.viewId, permitted);
      }
    }
    return map;
  }, [runtime, user]);

  const canOpenView = (viewId: string) => {
    if (!routeAccessMap.has(viewId)) return true;
    return routeAccessMap.get(viewId) === true;
  };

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
  const totalVipPayouts = store.vipTraders.reduce((s, v) => s + v.totalPayoutsUsd, 0);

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
      subtitle: "Cross-desk triage across dealing-desk liability, payout audits, commercial models, and VIP retention.",
      kpis: [
        { label: "Pre-Payout Risk Queue", value: `${pendingPrePayout} pending` },
        { label: "Near-Breach Critical", value: `${criticalNearBreach} accts`, tone: criticalNearBreach > 0 ? "text-rose-600" : undefined },
        { label: "Published Program Models", value: `${liveModels} live` },
        { label: "VIP Cumulative Payouts", value: formatCurrency(totalVipPayouts, currency) },
      ],
      actions: [
        { label: "Pre-Payout Audit Desk", sublabel: "Profit deductions & risk sign-off", viewId: "pre-payout-audit", badge: `${pendingPrePayout} open`, icon: Scale },
        { label: "Program Models Builder", sublabel: "Instant, Pay-After-Pass & Trials", viewId: "program-models-builder", badge: `${liveModels} live`, icon: Rocket },
        { label: "VIP & Whale Trader Desk", sublabel: "Top 1–2% LTV accounts & overrides", viewId: "vip-trader-desk", badge: `${vipCount} VIPs`, icon: Crown },
        { label: "Bulk Fleet Ops Console", sublabel: "4-eyes cohort migrations & retries", viewId: "bulk-fleet-ops", icon: Layers },
      ],
    },
    risk: {
      headline: "Risk & Dealing Desk Workbench",
      subtitle: "Real-time drawdown radar, pre-payout behavior forensics, tick-level slippage replay, and news blackouts.",
      kpis: [
        { label: "Pre-Payout Audits", value: `${pendingPrePayout} pending` },
        { label: "Critical Near-Breach", value: `${criticalNearBreach} accts`, tone: "text-rose-600" },
        { label: "Open Slippage Disputes", value: `${openForensics} cases` },
        { label: "Armed News Embargoes", value: `${activeNews} windows` },
      ],
      actions: [
        { label: "Pre-Payout Audit & Deductions", sublabel: "Consistency, news & martingale scorer", viewId: "pre-payout-audit", badge: `${pendingPrePayout} open`, icon: Scale },
        { label: "Near-Breach Radar", sublabel: "Flatten-Only, A-Book shift & pings", viewId: "near-breach-radar", badge: `${criticalNearBreach} crit`, icon: Activity },
        { label: "Tick Slippage Forensics", sublabel: "Millisecond spread vs. LMAX LP replay", viewId: "execution-forensics", badge: `${openForensics} open`, icon: Microscope },
        { label: "News Embargo Controller", sublabel: "±2m/±5m blackouts & leverage drops", viewId: "news-embargo-control", badge: `${activeNews} armed`, icon: CalendarClock },
      ],
    },
    finance: {
      headline: "Finance, Payouts & Settlement Desk",
      subtitle: "Withdrawal queue triage, fraud checks, contract & tax compliance, and accounting ledger reconciliation.",
      kpis: [
        { label: "Risk-Gated Payouts", value: `${pendingPrePayout} in review` },
        { label: "Contract / Tax Alerts", value: `${taxAlerts} action req`, tone: taxAlerts > 0 ? "text-amber-600" : undefined },
        { label: "Account Merge Queue", value: `${pendingMerges} requests` },
        { label: "Failed Add-On Syncs", value: `${failedFulfillments} retries`, tone: failedFulfillments > 0 ? "text-rose-600" : undefined },
      ],
      actions: [
        { label: "Pending Payouts Queue", sublabel: "Approve, hold, or reject trader withdrawals", viewId: "payouts-pending", icon: Wallet },
        { label: "Payout Fraud Queue", sublabel: "Inspect flagged payment rails & velocity", viewId: "payout-fraud-queue", icon: ShieldAlert },
        { label: "Contracts & Tax Vault", sublabel: "ICA hashes, W-8BEN expiry & 1099-NEC", viewId: "contracts-tax-vault", badge: `${taxAlerts} alerts`, icon: FileSignature },
        { label: "Account Merge Queue", sublabel: "Validate flat positions & $400K cap", viewId: "account-merge-queue", badge: `${pendingMerges} pending`, icon: GitMerge },
        { label: "Reset & Add-On Fulfillment", sublabel: "Verify resets & retry bridge syncs", viewId: "commercial-fulfillment", badge: `${failedFulfillments} failed`, icon: PackageCheck },
        { label: "Accounting Ledger", sublabel: "Reconcile fee intake and payout outflows", viewId: "accounting", icon: Layers },
      ],
    },
    support: {
      headline: "Support & Trader Recovery Desk",
      subtitle: "Ticket resolution, SLA tracking, audited read-only trader shadowing, and outage claim handling.",
      kpis: [
        { label: "Outage Claims Pending", value: `${pendingOutageClaims} claims`, tone: pendingOutageClaims > 0 ? "text-amber-600" : undefined },
        { label: "Day 30+ Dormant Ready", value: `${dormantReady} accts` },
        { label: "Shadow Sessions Logged", value: `${store.shadowLogs.length} audited` },
        { label: "Contract / Tax Alerts", value: `${taxAlerts} alerts` },
      ],
      actions: [
        { label: "Support Tickets", sublabel: "Work open and urgent trader requests", viewId: "support-tickets", icon: MessageSquare },
        { label: 'Read-Only "View As Trader"', sublabel: "Audited mirror with mutations blocked", viewId: "trader-shadow-view", icon: Eye },
        { label: "Outage Compensation Workbench", sublabel: "Match window fills & reverse breaches", viewId: "outage-compensation", badge: `${pendingOutageClaims} open`, icon: ServerCrash },
        { label: "SLA Management", sublabel: "Monitor first-response and resolution SLAs", viewId: "support-sla", icon: CalendarClock },
        { label: "30-Day Inactivity Sweeper", sublabel: "Warnings, +7d grace & dormancy sweep", viewId: "inactivity-sweeper", badge: `${dormantReady} ready`, icon: CalendarClock },
        { label: "Contracts & Tax Vault", sublabel: "Re-sign triggers & TIN verification", viewId: "contracts-tax-vault", icon: FileSignature },
      ],
    },
    growth: {
      headline: "Growth, Marketing & Affiliate Desk",
      subtitle: "Manage campaigns, affiliate tiers, retention funnels, and verified trader payout proof.",
      kpis: [
        { label: "VIP Whale Roster", value: `${vipCount} traders` },
        { label: "Alternative Models Live", value: `${liveModels} active` },
        { label: "Payout Cards Unposted", value: `${pendingSocialProof} ready` },
        { label: "VIP Cumulative Payouts", value: formatCurrency(totalVipPayouts, currency) },
      ],
      actions: [
        { label: "Social Proof Publisher", sublabel: "Discord #payouts, Ticker & Trustpilot", viewId: "social-proof-publisher", badge: `${pendingSocialProof} new`, icon: Megaphone },
        { label: "Marketing Campaigns", sublabel: "Launch promos and track conversion attribution", viewId: "marketing-campaigns", icon: Rocket },
        { label: "Affiliate Partners", sublabel: "Track partner referrals and commissions", viewId: "affiliates", icon: Crown },
        { label: "Firm Analytics", sublabel: "Monitor funnel velocity and cohort retention", viewId: "analytics", icon: TrendingUp },
        { label: "VIP & Whale Trader Desk", sublabel: "95% splits, AMs & retention perks", viewId: "vip-trader-desk", badge: `${vipCount} VIPs`, icon: Crown },
        { label: "Program Models Builder", sublabel: "Instant, Pay-After-Pass & 14d Trials", viewId: "program-models-builder", badge: `${liveModels} live`, icon: Rocket },
      ],
    },
  };

  const active = deskConfig[role];
  const visibleActions = active.actions
    .filter((act) => canOpenView(act.viewId))
    .slice(0, 4);

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">{active.headline}</h2>
            {!profile.canSwitchAllDesks ? (
              <Badge variant="secondary" className="text-[11px] font-medium">
                {profile.accessScope}
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{active.subtitle}</p>
        </div>

        {profile.canSwitchAllDesks ? (
          <div
            className="flex flex-wrap items-center gap-1 rounded-md border bg-muted/40 p-0.5"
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
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? "bg-background text-foreground shadow-sm"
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
            className="h-8 gap-1.5 text-xs"
          >
            <BookOpen className="h-3.5 w-3.5 text-primary" />
            Role permissions &amp; guide
          </Button>
        )}
      </div>

      {/* Role-specific compact KPI bar */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {active.kpis.map((k) => (
          <div key={k.label} className="rounded-md border bg-background/60 px-3 py-2">
            <p className="text-[11px] font-medium text-muted-foreground">{k.label}</p>
            <p className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${k.tone ?? "text-foreground"}`}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* 1-Click Jump Actions filtered strictly to routes this operator can access */}
      {visibleActions.length > 0 ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {visibleActions.map((act) => {
            const Icon = act.icon;
            return (
              <Button
                key={act.viewId + act.label}
                variant="outline"
                onClick={() => navigate(act.viewId)}
                className="h-auto flex-col items-start justify-between gap-1.5 p-3 text-left"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Icon className="h-3.5 w-3.5 text-primary" />
                    {act.label}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </div>
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-normal text-muted-foreground">
                    {act.sublabel}
                  </span>
                  {act.badge ? (
                    <Badge variant="secondary" className="shrink-0 font-mono text-[10px] tabular-nums">
                      {act.badge}
                    </Badge>
                  ) : null}
                </div>
              </Button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
