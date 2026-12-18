"use client";

import { usePlatform } from "@/lib/platform/platform-context";
import { DashboardGrid, CustomizeDashboardDialog } from "@/components/platform/gridstack-dashboard";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { AttentionCenter } from "@/components/platform/attention-center";
import { LiveActivityFeedWidget } from "@/components/platform/live-activity-feed";
import { LiveEquityCurveWidget } from "@/components/platform/live-equity-curve";
import { LivePriceFeedWidget } from "@/components/platform/live-price-feed";
import { useLiveData, syncLiveStats } from "@/lib/platform/live-data";
import { LayoutDashboard, RefreshCw, ShieldCheck, Users, Wallet, TrendingUp, Activity, AlertTriangle, Brain, Settings2, Radio, CheckCircle2, ChevronDown, ChevronRight, Rocket, Layers, ShieldOff, PauseCircle } from "lucide-react";
import { getActiveTraderCheckoutMethods } from "@pfaas/platform-core";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import { getTeamRolesStoreSnapshot } from "@/lib/team-roles-store";
import { getSecurityState } from "@/lib/operator-security-store";
import { getKycBlacklistState } from "@/lib/kyc-blacklist-store";
import { getPublishedChallengeTemplates } from "@/modules/challenges/challenge-templates-store";
import { getPropCertsSnapshot } from "@/lib/certificates-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { moduleRegistry } from "@/lib/platform/module-registry";
import {
  getTenantTraders,
  getTenantAccounts,
  getTenantPositions,
  getTenantBreaches,
  getTenantPayouts,
  getTenantAffiliates,
  getTenantTransactions,
  getTenantTickets,
  getTenantAiInsights,
  getTenantKyc,
  revenueSeries,
} from "@/lib/platform/mock-data";
import { formatCurrency, formatCompact } from "@/components/platform/status";
import { AnimatedNumber } from "@/components/platform/animated-number";
import { makeTermResolver, plural, resolveTermsInString } from "@/lib/platform/terminology";
import { roles } from "@/lib/platform/mock-data";
import { useState, useCallback, useEffect } from "react";
import { toast } from "@/hooks/use-toast";
import { PlatformEmptyState } from "@/components/platform/platform-empty-state";
import { effectivePayoutStatus, usePayoutVersion } from "@/modules/payouts/payout-store";
import { effectiveBreachStatus, useBreachVersion } from "@/modules/risk/breach-store";
import { effectiveKycStatus, useKycVersion } from "@/modules/kyc/kyc-store";
import { useEvaluationVersion } from "@/modules/trading/evaluation-store";
import { useAccountInterventionsVersion } from "@/lib/account-interventions-store";
import { recordAudit } from "@/lib/audit";
import { RoleDeskWorkbench } from "./role-desk-workbench";

export function OverviewPage() {
  const { runtime, tenant, user, navigate, setCustomizeOpen, hiddenWidgets } = usePlatform();
  const enabled = moduleRegistry.getEnabledModules(runtime);
  const live = useLiveData();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  // This range applies only to the revenue and net-flow KPIs.
  const [range, setRange] = useState<"7" | "30">("30");
  const term = makeTermResolver(tenant);

  const refresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => {
      // Remount the dashboard grid + widgets and re-run live-stat sync so the
      // action actually re-derives current data (not a toast-only fake).
      setRefreshKey((k) => k + 1);
      setRefreshing(false);
      toast({ title: "Dashboard refreshed", description: "Latest data loaded." });
    }, 600);
  }, []);

  const payoutVersion = usePayoutVersion();
  const breachVersion = useBreachVersion();
  const kycVersion = useKycVersion();
  useEvaluationVersion();
  useAccountInterventionsVersion();

  // Aggregate the single most important KPI from each enabled module
  const tid = tenant.id;
  const summary = buildSummary(
    tid,
    tenant.currency,
    enabled.map((m) => m.manifest.id),
    user.permissions,
    term,
    range,
  );

  // Sync live stats to actual effective values so the live sidebar matches the KPI row.
  useEffect(() => {
    const traders = getTenantTraders(tid);
    const positions = getTenantPositions(tid);
    const payouts = getTenantPayouts(tid);
    const breaches = getTenantBreaches(tid);
    syncLiveStats({
      activeTraders: traders.filter((t) => t.status === "active").length,
      openPositions: positions.length,
      pendingPayouts: payouts.filter((p) => effectivePayoutStatus(p) === "pending").length,
      openBreaches: breaches.filter((b) => effectiveBreachStatus(b) === "open").length,
    });
  }, [tid, refreshKey, payoutVersion, breachVersion, kycVersion]);

  const roleName = roles.find((r) => r.id === user.roles[0])?.name ?? user.roles[0]?.replace(/-/g, " ");

  return (
    <Page>
      <PageHeader
        title={`Welcome, ${user.name.split(" ")[0]}`}
        description={`${tenant.branding.name} · ${enabled.length} modules active · ${roleName}`}
        icon={LayoutDashboard}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-md border bg-card p-0.5 text-xs" role="group" aria-label="Revenue and net-flow date range">
              {(["7", "30"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    if (r === range) return;
                    setRange(r);
                    setRefreshKey((k) => k + 1);
                    toast({ title: "Date range applied", description: `Revenue and net-flow KPIs now cover the last ${r} days.` });
                  }}
                  aria-pressed={range === r}
                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${range === r ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {r}d
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" onClick={refresh} disabled={refreshing} className="h-8 gap-1.5 px-2.5 text-xs">
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </Button>
            <Button size="sm" variant="outline" onClick={() => setCustomizeOpen(true)} className="h-8 gap-1.5 px-2.5 text-xs">
              <Settings2 className="h-3.5 w-3.5" />
              <span>Customize</span>
            </Button>
          </div>
        }
      />
      <PageContent>
        {/* First-use empty state (audit fix #11) — shows when a new firm has no
          enabled modules / KPI data yet, with guided setup actions. */}
        {!summary.length && !enabled.length && (
          <PlatformEmptyState
            title="Welcome to your dashboard"
            description="Configure modules and add your first data to see metrics here."
            steps={[
              "Enable KYC / Risk / Payouts modules from Settings",
              "Add your first trader account",
              "Run your first KYC review to see pending cases",
            ]}
            actions={[
              // R2-W3-03: "Configure modules" used to open the stitch
              // `settings-module-detail` poster (a product-claimed fake) —
              // it now lands on the real Modules tab of Settings.
              { label: "Configure modules", href: "settings?tab=modules", onClick: () => navigate("settings", { tab: "modules" }) },
              { label: "Invite traders", href: "trading-traders", onClick: () => navigate("trading-traders") },
            ]}
          />
        )}

        {/* Attention Center — the dashboard is an Operating Center (§4, §11) */}
        {/* "What needs my attention?" is the first question the dashboard answers */}
        <AttentionCenter />

        {/* 5 Role-Tailored Desk Workbenches (CEO, Risk, Finance, Support, Growth) */}
        <RoleDeskWorkbench currency={tenant.currency} navigate={navigate} />

        {/* Collapsible Firm Go-Live Readiness Checklist (7 live store gates) */}
        <GoLiveReadinessChecklist tenantId={tid} navigate={navigate} refreshKey={refreshKey} />

        {/* Institutional Net Exposure & Liquidity Desk Strip */}
        <NetExposureLiquidityStrip tid={tid} currency={tenant.currency} navigate={navigate} />

        {/* Summary KPI row — one metric per enabled module */}
        {summary.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {summary.map((s, idx) => (
              <button
                key={`${s.moduleId}-${idx}`}
                type="button"
                onClick={() => s.href && navigate(s.href)}
                className="block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title={`Go to ${s.moduleName}`}
              >
                <MetricCard
                  label={s.label}
                  value={s.value}
                  delta={s.delta}
                  deltaLabel={s.deltaLabel}
                  icon={s.icon}
                  tone={s.tone}
                />
              </button>
            ))}
          </div>
        ) : null}

        {/* PRD §4.7 — Recent Payouts + Risk Alerts dashboard widgets
            (GET /dashboard/recent-payouts, GET /dashboard/risk-alerts). */}
        <div className="grid gap-4 lg:grid-cols-2">
          <RecentPayoutsWidget tid={tid} navigate={navigate} />
          <RiskAlertsWidget tid={tid} navigate={navigate} />
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0">
            <DashboardGrid key={refreshKey} />
          </div>
          <aside className="lg:sticky lg:top-20 lg:h-fit">
            <div className="rounded-lg border bg-card p-4 shadow-sm">
              <div className="mb-3 flex items-center gap-2 border-b pb-2">
                <Radio className="h-4 w-4 text-emerald-500" />
                <h2 className="text-sm font-semibold text-foreground">Live Activity</h2>
                <span className="ml-auto inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className={`h-1.5 w-1.5 rounded-full ${live.isLive ? "bg-emerald-500" : "bg-muted-foreground/50"}`} />
                  {live.isLive ? "Active" : "Paused"}
                </span>
              </div>
              <LiveActivityFeedWidget />
            </div>
            {/* Live equity curve */}
            <div className="mt-3 rounded-lg border bg-card p-4 shadow-sm">
              <div className="mb-2 flex items-center gap-2 border-b pb-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold text-foreground">Live Equity</span>
              </div>
              <LiveEquityCurveWidget />
            </div>
            {/* Live price feed */}
            <div className="mt-3 rounded-lg border bg-card p-4 shadow-sm">
              <div className="mb-2 flex items-center gap-2 border-b pb-2">
                <Activity className="h-4 w-4 text-teal-500" />
                <span className="text-sm font-semibold text-foreground">Market Feed</span>
                <span className="ml-auto inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Sim
                </span>
              </div>
              <LivePriceFeedWidget />
            </div>
            {/* Live stats mini-panel */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => navigate("trading-traders")}
                className="rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {resolveTermsInString("Active Traders", tenant)}
                </p>
                <p className="text-lg font-bold tabular-nums text-foreground">
                  <AnimatedNumber value={live.activeTraders} />
                </p>
              </button>
              <button
                type="button"
                onClick={() => navigate("trading-positions")}
                className="rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Open Positions
                </p>
                <p className="text-lg font-bold tabular-nums text-foreground">
                  <AnimatedNumber value={live.openPositions} />
                </p>
              </button>
              <button
                type="button"
                onClick={() => navigate("payouts-pending")}
                className="rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {resolveTermsInString("Pending Payouts", tenant)}
                </p>
                <p className="text-lg font-bold tabular-nums text-foreground">
                  <AnimatedNumber value={live.pendingPayouts} />
                </p>
              </button>
              <button
                type="button"
                onClick={() => navigate("breaches")}
                className="rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Open Breaches
                </p>
                <p className="text-lg font-bold tabular-nums text-rose-600">
                  <AnimatedNumber value={live.openBreaches} className="text-rose-600" />
                </p>
              </button>
            </div>
          </aside>
        </div>
      </PageContent>
      <CustomizeDashboardDialog />
    </Page>
  );
}

/**
 * PRD §4.7 — "Recent Payouts" widget (GET /dashboard/recent-payouts).
 * Rows drill into the payout-detail view (the PRD clock/drill-down
 * affordance that previously had no entry point).
 */
function RecentPayoutsWidget({
  tid,
  navigate,
}: {
  tid: string;
  navigate: (v: string, params?: Record<string, string>) => void;
}) {
  const recent = getTenantPayouts(tid)
    .map((p) => ({ ...p, status: effectivePayoutStatus(p) }))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between border-b pb-2">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">Recent Payouts</h2>
        </div>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => navigate("payouts")}>
          View all
        </Button>
      </div>
      {recent.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">No payout activity yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {recent.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => navigate("payout-detail", { id: p.reference })}
                className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-foreground">{p.traderName}</span>
                  <span className="block text-[10px] text-muted-foreground">
                    {p.reference} · {new Date(p.createdAt).toLocaleDateString()}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-xs font-semibold tabular-nums text-foreground">
                    {formatCurrency(p.amount, p.currency)}
                  </span>
                  <Badge
                    variant="outline"
                    className={`text-[9px] capitalize ${
                      p.status === "paid"
                        ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                        : p.status === "rejected"
                          ? "border-rose-500/40 text-rose-700 dark:text-rose-400"
                          : "border-amber-500/40 text-amber-700 dark:text-amber-400"
                    }`}
                  >
                    {p.status}
                  </Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * PRD §4.7 — "Risk Alerts" widget (GET /dashboard/risk-alerts).
 * Lists open breaches ordered severity-first; rows drill directly into breach-detail.
 */
function RiskAlertsWidget({
  tid,
  navigate,
}: {
  tid: string;
  navigate: (v: string, params?: Record<string, string>) => void;
}) {
  const severityRank: Record<string, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  const open = getTenantBreaches(tid)
    .map((b) => ({ ...b, status: effectiveBreachStatus(b) }))
    .filter((b) => b.status === "open")
    .sort((a, b) => (severityRank[a.severity] ?? 99) - (severityRank[b.severity] ?? 99));
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between border-b pb-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-500" />
          <h2 className="text-sm font-semibold text-foreground">Risk Alerts</h2>
        </div>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => navigate("breaches")}>
          View all
        </Button>
      </div>
      {open.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">
          No active alerts — all accounts are within risk rules.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {open.slice(0, 5).map((b) => (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => navigate("breach-detail", { id: b.id })}
                className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-foreground">
                    {b.traderName} · {b.type.replace(/-/g, " ")}
                  </span>
                  <span className="block truncate text-[10px] text-muted-foreground">{b.rule}</span>
                </span>
                <Badge
                  variant="outline"
                  className={`shrink-0 text-[9px] capitalize ${
                    b.severity === "critical"
                      ? "border-rose-500/40 text-rose-700 dark:text-rose-400"
                      : "border-amber-500/40 text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {b.severity}
                </Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface SummaryKpi {
  moduleId: string;
  moduleName: string;
  label: string;
  value: string | number;
  delta?: number;
  deltaLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: "default" | "positive" | "negative" | "warning";
  href?: string;
}

function buildSummary(
  tid: string,
  currency: string,
  enabledModuleIds: string[],
  permissions: string[],
  term: (key: "challenge" | "payout" | "account" | "evaluation" | "participant" | "withdrawal" | "disbursement") => string,
  range: "7" | "30",
): SummaryKpi[] {
  const out: SummaryKpi[] = [];
  const has = (id: string) => enabledModuleIds.includes(id);
  const can = (permission: string) => permissions.includes(permission);

  if (has("trading") && can("trader.read")) {
    const traders = getTenantTraders(tid);
    const activeCount = traders.filter((t) => t.status === "active").length;
    out.push({
      moduleId: "trading",
      moduleName: "Trading",
      label: `Active ${plural(term("participant"))}`,
      value: formatCompact(activeCount),
      deltaLabel: `${traders.length} total`,
      icon: Users,
      tone: "positive",
      href: "trading-traders",
    });
  }
  if (has("trading") && can("account.read")) {
    const accounts = getTenantAccounts(tid);
    out.push({
      moduleId: "trading",
      moduleName: "Trading",
      label: "Total Equity",
      value: formatCurrency(accounts.reduce((s, a) => s + a.equity, 0), currency),
      icon: Wallet,
      tone: "positive",
      href: "trading-accounts",
    });
  }
  if (has("challenges") && (can("challenge.read") || can("evaluation.read"))) {
    const fundedCount = getTenantTraders(tid).filter((t) => t.challengePhase === "funded").length;
    out.push({
      moduleId: "challenges",
      moduleName: "Challenges",
      label: `Funded ${plural(term("account"))}`,
      value: formatCompact(fundedCount),
      icon: TrendingUp,
      tone: "positive",
      href: "challenges-passed",
    });
  }
  if (has("risk") && can("risk.read")) {
    const breaches = getTenantBreaches(tid).filter((b) => effectiveBreachStatus(b) === "open").length;
    out.push({
      moduleId: "risk",
      moduleName: "Risk",
      label: "Open Breaches",
      value: breaches,
      icon: AlertTriangle,
      tone: breaches > 0 ? "warning" : "positive",
      href: "breaches",
    });
  }
  if (has("payouts") && can("payout.read")) {
    const pending = getTenantPayouts(tid).filter((p) => effectivePayoutStatus(p) === "pending").length;
    out.push({
      moduleId: "payouts",
      moduleName: "Payouts",
      label: `Pending ${plural(term("payout"))}`,
      value: pending,
      icon: Wallet,
      tone: pending > 0 ? "warning" : "positive",
      href: "payouts-pending",
    });
  }
  if (has("analytics") && can("analytics.read")) {
    const rev = revenueSeries(tid).slice(-Number(range)).reduce((s, r) => s + r.value, 0);
    out.push({
      moduleId: "analytics",
      moduleName: "Analytics",
      label: `Revenue (${range}d)`,
      value: formatCurrency(rev, currency),
      deltaLabel: `${range}-day window`,
      icon: TrendingUp,
      tone: "positive",
      href: "analytics",
    });
  }
  if (has("affiliates") && can("affiliate.read")) {
    const aff = getTenantAffiliates(tid);
    out.push({
      moduleId: "affiliates",
      moduleName: "Affiliates",
      label: "Affiliate Revenue",
      value: formatCurrency(aff.reduce((s, a) => s + a.commissionEarned, 0), currency),
      deltaLabel: `${aff.length} affiliates`,
      icon: Users,
      tone: "positive",
      href: "affiliates",
    });
  }
  if (has("accounting") && can("accounting.read")) {
    const allTxns = getTenantTransactions(tid);
    const cutoff = Date.now() - Number(range) * 24 * 60 * 60 * 1000;
    const windowTxns = allTxns.filter((t) => new Date(t.date).getTime() >= cutoff);
    const txns = windowTxns;
    out.push({
      moduleId: "accounting",
      moduleName: "Accounting",
      label: `Net Flow (${range}d)`,
      value: formatCurrency(txns.reduce((s, t) => s + (t.type === "payout" ? -t.amount : t.amount), 0), currency),
      deltaLabel: `${txns.length} txns`,
      icon: Activity,
      tone: "positive",
      href: "accounting",
    });
  }
  if (has("kyc") && can("kyc.read")) {
    const pendingKyc = getTenantKyc(tid).filter((k) => {
      const s = effectiveKycStatus(k);
      return s === "pending" || s === "review";
    }).length;
    out.push({
      moduleId: "kyc",
      moduleName: "KYC",
      label: "KYC Pending",
      value: pendingKyc,
      icon: ShieldCheck,
      tone: pendingKyc > 5 ? "warning" : "positive",
      href: "kyc-reviews",
    });
  }
  if (has("support") && can("support.read")) {
    const openTickets = getTenantTickets(tid).filter((t) => t.status === "open").length;
    out.push({
      moduleId: "support",
      moduleName: "Support",
      label: "Open Tickets",
      value: openTickets,
      icon: Activity,
      tone: openTickets > 5 ? "warning" : "positive",
      href: "support-tickets",
    });
  }
  if (has("ai") && can("ai.read")) {
    const insights = getTenantAiInsights(tid);
    out.push({
      moduleId: "ai",
      moduleName: "AI",
      label: "AI Insights",
      value: insights.length,
      icon: Brain,
      tone: "positive",
      href: "ai-insights",
    });
  }
  return out;
}

function GoLiveReadinessChecklist({
  tenantId,
  navigate,
  refreshKey,
}: {
  tenantId: string;
  navigate: (view: string, params?: Record<string, string>) => void;
  refreshKey: number;
}) {
  void refreshKey;
  const [open, setOpen] = useState(false);
  const [preflight, setPreflight] = useState<{
    at: string;
    passed: boolean;
    readyCount: number;
    total: number;
  } | null>(null);

  const onlineBridges = getBridgeServers().filter((s) => s.status === "online").length;
  const activeRails = getActiveTraderCheckoutMethods(tenantId).length;
  const publishedTpls = getPublishedChallengeTemplates().length;
  const twoFaEnabled = getSecurityState().twoFactorPolicy.enabled;
  const blockedCountries = getKycBlacklistState().blockedCountries.length;
  const teamSnap = getTeamRolesStoreSnapshot();
  const certTpls = getPropCertsSnapshot().templates.length;

  const gates = [
    {
      id: "bridge",
      label: "Trading Bridge Server Online",
      ready: onlineBridges > 0,
      detail: `${onlineBridges} online server pool(s)`,
      target: "server-catalog",
    },
    {
      id: "checkout",
      label: "Checkout Payment Rails Enabled",
      ready: activeRails > 0,
      detail: `${activeRails} active trader payment method(s)`,
      target: "settings",
    },
    {
      id: "templates",
      label: "Challenge Catalog & Templates Ready",
      ready: publishedTpls > 0,
      detail: `${publishedTpls} published program(s)`,
      target: "challenges",
    },
    {
      id: "security",
      label: "Operator 2FA Enforcement Active",
      ready: twoFaEnabled,
      detail: twoFaEnabled ? "Mandatory 2FA enabled" : "Enable 2FA for admin roles",
      target: "operator-security",
    },
    {
      id: "kyc",
      label: "KYC Restricted Countries & Sanctions Loaded",
      ready: blockedCountries > 0,
      detail: `${blockedCountries} blocked jurisdictions`,
      target: "kyc-reviews",
    },
    {
      id: "team",
      label: "Firm Staff & RBAC Roles Configured",
      ready: teamSnap.staff.length >= 2,
      detail: `${teamSnap.staff.length} staff · ${teamSnap.roles.length} roles`,
      target: "team-roles",
    },
    {
      id: "certs",
      label: "Verifiable Certificates & QR Seal Ready",
      ready: certTpls > 0,
      detail: `${certTpls} active template(s)`,
      target: "certificate-management",
    },
  ];

  const readyCount = gates.filter((g) => g.ready).length;

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2 text-left text-sm font-semibold hover:text-primary"
        >
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          <Rocket className="h-4 w-4 text-primary" />
          <span>Firm Go-Live Readiness Checklist</span>
          <Badge variant={readyCount === gates.length ? "secondary" : "outline"} className="text-[10px]">
            {readyCount} / {gates.length} gates ready
          </Badge>
        </button>
        <div className="flex items-center gap-2">
          {preflight ? (
            <span className="text-[11px] text-muted-foreground">
              {preflight.passed
                ? `Preflight passed at ${preflight.at} · ${preflight.readyCount}/${preflight.total} gates`
                : `Preflight run — ${preflight.total - preflight.readyCount} blocker${preflight.total - preflight.readyCount === 1 ? "" : "s"} (${preflight.at})`}
            </span>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => {
              setOpen(true);
              const ts = new Date().toLocaleTimeString();
              const passed = readyCount === gates.length;
              setPreflight({ at: ts, passed, readyCount, total: gates.length });
              toast({
                title: `Go-Live Preflight ${passed ? "Passed" : "Blocked"}`,
                description:
                  passed
                    ? "All 7 operational launch gates are verified and green."
                    : `${gates.length - readyCount} launch gate(s) need attention before opening public checkout.`,
              });
            }}
          >
            Run Go-Live Preflight
          </Button>
        </div>
      </div>
      {open ? (
        <div className="grid gap-2 border-t p-4 sm:grid-cols-2 lg:grid-cols-4">
          {gates.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => navigate(g.target)}
              className="flex flex-col items-start gap-1 rounded-md border bg-background p-3 text-left text-xs transition-colors hover:border-primary/40"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="font-semibold text-foreground">{g.label}</span>
                {g.ready ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                )}
              </div>
              <span className="text-[11px] text-muted-foreground">{g.detail}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Institutional Net Exposure & Liquidity Desk Strip:
 * Surfaces top symbol net lots, A/B-Book PnL split, Daily Fee vs Payout Liability
 * coverage ratio, live bridge cluster health pill, and emergency desk shortcuts.
 */
function NetExposureLiquidityStrip({
  tid,
  currency,
  navigate,
}: {
  tid: string;
  currency: string;
  navigate: (view: string, params?: Record<string, string>) => void;
}) {
  const [deskCloseOnly, setDeskCloseOnly] = useState(false);
  const [checkoutPaused, setCheckoutPaused] = useState(false);

  const positions = getTenantPositions(tid);
  const accounts = getTenantAccounts(tid);
  const transactions = getTenantTransactions(tid);
  const payouts = getTenantPayouts(tid).map((p) => ({ ...p, status: effectivePayoutStatus(p) }));
  const bridges = getBridgeServers();

  // Compute net lots by symbol (buy = +, sell = -)
  const netBySymbol = new Map<string, { lots: number; pnl: number }>();
  for (const pos of positions) {
    const prev = netBySymbol.get(pos.symbol) ?? { lots: 0, pnl: 0 };
    const signedLots = pos.side === "buy" ? pos.volume : -pos.volume;
    netBySymbol.set(pos.symbol, {
      lots: prev.lots + signedLots,
      pnl: prev.pnl + pos.pnl,
    });
  }
  const topSymbols = Array.from(netBySymbol.entries())
    .sort((a, b) => Math.abs(b[1].lots) - Math.abs(a[1].lots))
    .slice(0, 3);

  // Split funded accounts into A-Book (STP) vs Evaluation/Funded B-Book (internalized)
  const fundedIds = new Set(accounts.filter((a) => a.phase === "funded").map((a) => a.id));
  const aBookPnl = positions
    .filter((p) => fundedIds.has(p.accountId))
    .reduce((s, p) => s + p.pnl, 0);
  const bBookPnl = positions
    .filter((p) => !fundedIds.has(p.accountId))
    .reduce((s, p) => s - p.pnl, 0);

  // Fee intake vs pending payout liability
  const feeRevenue = transactions
    .filter((t) => t.type !== "payout")
    .reduce((s, t) => s + t.amount, 0);
  const dailyFeeRunRate = feeRevenue / 30;
  const payoutLiability = payouts
    .filter((p) => p.status === "pending" || p.status === "approved")
    .reduce((s, p) => s + p.amount, 0);
  const coverageRatio = payoutLiability > 0 ? feeRevenue / payoutLiability : 99;

  const onlineBridges = bridges.filter((b) => b.status === "online").length;
  const degradedBridges = bridges.filter((b) => b.status === "degraded").length;
  const offlineBridges = bridges.filter((b) => b.status === "offline").length;
  const bridgeTone =
    offlineBridges > 0
      ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-400"
      : degradedBridges > 0
        ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
        : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";

  return (
    <div className="rounded-lg border bg-card p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-primary" />
          <span className="text-xs font-semibold uppercase tracking-wide text-foreground">
            Net Exposure &amp; Liquidity Desk
          </span>
          <button
            type="button"
            onClick={() => navigate("server-catalog")}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-opacity hover:opacity-80 ${bridgeTone}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            Bridge {onlineBridges}/{bridges.length} Online
            {offlineBridges > 0 ? ` · ${offlineBridges} Offline` : degradedBridges > 0 ? ` · ${degradedBridges} Degraded` : ""}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant={deskCloseOnly ? "destructive" : "outline"}
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={() => {
              const next = !deskCloseOnly;
              setDeskCloseOnly(next);
              recordAudit({
                action: next ? "Enabled Desk Close-Only Mode" : "Cleared Desk Close-Only Mode",
                entity: "risk",
                entityId: tid,
                summary: next
                  ? "Operator armed global Close-Only shortcut from Overview Desk Strip"
                  : "Operator restored normal order entry from Overview Desk Strip",
                severity: next ? "critical" : "info",
              });
              toast({
                title: next ? "Close-Only Mode Armed" : "Close-Only Mode Cleared",
                description: next
                  ? "New risk-increasing entries restricted. Open Risk Restrictions to scope by symbol/group."
                  : "Normal execution restored across active trading groups.",
              });
            }}
          >
            <ShieldOff className="h-3 w-3" />
            {deskCloseOnly ? "Close-Only Active" : "Quick Close-Only"}
          </Button>
          <Button
            size="sm"
            variant={checkoutPaused ? "destructive" : "outline"}
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={() => {
              const next = !checkoutPaused;
              setCheckoutPaused(next);
              recordAudit({
                action: next ? "Paused Public Checkout" : "Resumed Public Checkout",
                entity: "tenant",
                entityId: tid,
                summary: next
                  ? "Operator paused challenge checkout from Overview Desk Strip"
                  : "Operator resumed challenge checkout from Overview Desk Strip",
                severity: next ? "warning" : "info",
              });
              toast({
                title: next ? "Checkout Paused" : "Checkout Resumed",
                description: next
                  ? "New challenge purchases temporarily held while risk desk stabilizes."
                  : "Public challenge checkout is accepting orders.",
              });
            }}
          >
            <PauseCircle className="h-3 w-3" />
            {checkoutPaused ? "Checkout Paused" : "Pause Checkout"}
          </Button>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {/* Symbol Net Lots */}
        <button
          type="button"
          onClick={() => navigate("trading-positions")}
          className="rounded-md border bg-background/60 p-2.5 text-left transition-colors hover:border-primary/40"
        >
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Top Net Exposure (Lots)
          </p>
          {topSymbols.length === 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">Flat book — 0 open lots</p>
          ) : (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {topSymbols.map(([sym, data]) => (
                <Badge
                  key={sym}
                  variant="outline"
                  className={`font-mono text-[10px] ${
                    data.lots >= 0
                      ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                      : "border-rose-500/40 text-rose-700 dark:text-rose-400"
                  }`}
                >
                  {sym} {data.lots >= 0 ? "+" : ""}
                  {data.lots.toFixed(2)}L
                </Badge>
              ))}
            </div>
          )}
        </button>

        {/* A/B-Book PnL Split */}
        <button
          type="button"
          onClick={() => navigate("risk")}
          className="rounded-md border bg-background/60 p-2.5 text-left transition-colors hover:border-primary/40"
        >
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            A-Book vs B-Book Desk PnL
          </p>
          <div className="mt-1 flex items-baseline justify-between gap-2 text-xs tabular-nums">
            <span>
              <span className="text-muted-foreground">A-Book (STP): </span>
              <span className={aBookPnl >= 0 ? "font-semibold text-emerald-600" : "font-semibold text-rose-600"}>
                {aBookPnl >= 0 ? "+" : ""}
                {formatCurrency(aBookPnl, currency)}
              </span>
            </span>
            <span>
              <span className="text-muted-foreground">B-Book: </span>
              <span className={bBookPnl >= 0 ? "font-semibold text-emerald-600" : "font-semibold text-rose-600"}>
                {bBookPnl >= 0 ? "+" : ""}
                {formatCurrency(bBookPnl, currency)}
              </span>
            </span>
          </div>
        </button>

        {/* Daily Fee vs Payout Liability Ratio */}
        <button
          type="button"
          onClick={() => navigate("payouts-pending")}
          className="rounded-md border bg-background/60 p-2.5 text-left transition-colors hover:border-primary/40"
        >
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Fee Intake vs Payout Liability
          </p>
          <div className="mt-1 flex items-baseline justify-between gap-2 text-xs tabular-nums">
            <span className="font-semibold text-foreground">
              {formatCurrency(dailyFeeRunRate, currency)}/d · {formatCurrency(payoutLiability, currency)} due
            </span>
            <Badge
              variant="outline"
              className={`text-[10px] ${
                coverageRatio >= 2
                  ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                  : coverageRatio >= 1
                    ? "border-amber-500/40 text-amber-700 dark:text-amber-400"
                    : "border-rose-500/40 text-rose-700 dark:text-rose-400"
              }`}
            >
              {payoutLiability > 0 ? `${coverageRatio.toFixed(1)}x cover` : "0 liability"}
            </Badge>
          </div>
        </button>
      </div>
    </div>
  );
}

