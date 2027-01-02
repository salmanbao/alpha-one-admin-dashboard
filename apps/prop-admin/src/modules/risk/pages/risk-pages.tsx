"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import { getTenantAccounts, getTenantBreaches, getTenantPositions, getTraderBreaches, getTraderForUser, type Breach } from "@/lib/platform/mock-data";
import {
  resolveBreach,
  reopenBreach,
  effectiveBreachStatus,
  useBreachVersion,
} from "@/modules/risk/breach-store";
import {
  BREACH_DISPOSITION_META,
  buildBreachesRegisterCsvRows,
  computeBreachesAnalytics,
  enrichBreaches,
  validateBreachDispositionRationale,
  type BreachDispositionCode,
  type EnrichedBreachRow,
} from "@/modules/risk/breaches-logic";
import {
  recordBreachDisposition,
  recordBreachDispositionsBulk,
  recordBreachReopen,
  useBreachesOpsState,
} from "@/modules/risk/breaches-ops-store";
import {
  createRiskCase,
  getRiskCases,
  setRiskCaseStatus,
  useRiskCaseVersion,
} from "@/modules/risk/risk-case-store";
import { listAmlAlerts, useAmlVersion } from "@/modules/risk/aml-store";
import { useAppeals } from "@/lib/appeals-store";
import { useClusterCases } from "@/lib/clusters-store";
import { createFirmExposureStore } from "@/lib/exposure-store";
import { useTraderDeskStore } from "@/lib/platform/trader-desk-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useRiskHubOpsState } from "@/modules/risk/risk-hub-ops-store";
import { DEALING_MODE_META, hasAnyEmergencyOverride } from "@/modules/risk/risk-hub-logic";
import {
  DEFAULT_RISK_APPETITE,
  buildRiskOverviewCsvRows,
  computeRiskOverviewAnalytics,
  type RiskAppetiteConfig,
} from "@/modules/risk/risk-overview-logic";
import {
  resetRiskAppetite,
  updateRiskAppetite,
  useRiskOverviewOpsState,
} from "@/modules/risk/risk-overview-ops-store";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, breachSeverityTone, formatCurrency } from "@/components/platform/status";
import { AttentionCenter } from "@/components/platform/attention-center";
import { BarSeries, DonutSeries } from "@/components/platform/charts";
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Activity,
  Users,
  DollarSign,
  Lightbulb,
  CheckCircle2,
  Download,
  Settings2,
  ArrowUpRight,
  Lock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { computeBreachSummary } from "@/lib/platform/prop-flow-helpers";
import { recordAudit } from "@/lib/audit";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function formatBreachType(t: string): string {
  return t
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Escalate a breach into the risk case queue (finding #3: 'Escalate'
 * options for critical risks). Not a toast — it opens a real RiskCase
 * (see risk-case-store) and marks it 'escalated' so a risk officer owns
 * it. Idempotent per breach: the breach id is embedded in the case's
 * signalDetail, and re-escalating reuses the existing case instead of
 * creating a duplicate.
 *
 * Returns the case id and whether a NEW case was opened.
 */
function escalateBreach(
  tid: string,
  b: Pick<Breach, "id" | "type" | "rule" | "severity" | "traderId" | "traderName" | "triggeredAt">,
): { id: string; created: boolean } {
  const marker = `[${b.id}]`;
  const existing = getRiskCases(tid).find(
    (c) => c.status === "escalated" && c.signalDetail.includes(marker),
  );
  if (existing) return { id: existing.id, created: false };
  const created = createRiskCase(tid, {
    severity: b.severity === "critical" ? "critical" : "high",
    traderId: b.traderId,
    traderName: b.traderName,
    signal: b.type,
    signalDetail:
      `${b.rule} — escalated from breach ${marker} triggered ` +
      `${new Date(b.triggeredAt).toLocaleString("en-US")}.`,
  });
  setRiskCaseStatus(tid, created.id, "escalated");
  return { id: created.id, created: true };
}

/* ------------------------------------------------------------------ */
/* Risk Overview                                                       */
/* ------------------------------------------------------------------ */

export function RiskOverviewPage() {
  const { runtime, tenant, navigate, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const actorLabel = user.name || user.email || "operator";
  const canConfigureRisk = hasPermission(user, "risk.configure");
  const canReadTraders = hasPermission(user, "trader.read");
  // Round 7: trader application users see only THEIR OWN breaches on the
  // Risk Overview; admins see the whole-tenant list.
  const trader = getTraderForUser(user);
  useBreachVersion(); // KPIs recompute when a breach is resolved
  const riskCaseVersion = useRiskCaseVersion();
  const amlVersion = useAmlVersion();
  const appeals = useAppeals();
  const clusters = useClusterCases(tid);
  const traderDesk = useTraderDeskStore();
  const riskHubOps = useRiskHubOpsState();
  const overviewOps = useRiskOverviewOpsState();

  const breaches = (trader ? getTraderBreaches(trader.id) : getTenantBreaches(tid)).map((b) => ({
    ...b,
    status: effectiveBreachStatus(b),
  }));

  const [recentStatus, setRecentStatus] = useState<"all" | "open" | "resolved">("all");
  const [confirmEscalateOpen, setConfirmEscalateOpen] = useState(false);
  const [appetiteOpen, setAppetiteOpen] = useState(false);
  const [draftAppetite, setDraftAppetite] = useState<RiskAppetiteConfig>(overviewOps.appetite);

  const accounts = getTenantAccounts(tid);
  const positions = getTenantPositions(tid);

  const tenantRiskCases = useMemo(() => {
    void riskCaseVersion;
    return getRiskCases(tid);
  }, [tid, riskCaseVersion]);

  const escalatedBreachIds = useMemo(() => {
    const ids = new Set<string>();
    for (const rc of tenantRiskCases) {
      if (rc.status !== "escalated") continue;
      const matches = rc.signalDetail.match(/\[([^\]]+)\]/g);
      if (matches) {
        for (const m of matches) ids.add(m.slice(1, -1));
      }
    }
    return ids;
  }, [tenantRiskCases]);

  const analytics = useMemo(
    () =>
      computeRiskOverviewAnalytics({
        breaches,
        accounts,
        positions,
        escalatedBreachIds,
        appetite: overviewOps.appetite,
      }),
    [breaches, accounts, positions, escalatedBreachIds, overviewOps.appetite],
  );

  const open = analytics.openBreachesCount;
  const critical = breaches.filter((b) => b.severity === "critical").length;
  const resolved = analytics.resolvedCount;
  const openCriticalCount = analytics.openCriticalCount;
  const openWarningCount = analytics.openWarningCount;
  const riskLoadIndex = analytics.riskLoadIndex;

  const activeRiskCasesCount = useMemo(
    () =>
      tenantRiskCases.filter((rc) =>
        ["open", "investigating", "escalated", "action-required"].includes(rc.status),
      ).length,
    [tenantRiskCases],
  );

  const openAmlCount = useMemo(() => {
    void amlVersion;
    return listAmlAlerts().filter(
      (a) => a.status === "open" || a.status === "investigating" || a.status === "escalated",
    ).length;
  }, [amlVersion]);

  const openAppealsCount = useMemo(
    () => appeals.filter((a) => a.status === "open" || a.status === "under-review").length,
    [appeals],
  );

  const openClustersCount = useMemo(
    () => clusters.filter((c) => c.status !== "dismissed").length,
    [clusters],
  );

  const pendingPrePayoutCount = traderDesk.prePayoutCases.filter(
    (c) => c.status === "pending_audit",
  ).length;
  const criticalNearBreachCount = traderDesk.nearBreachWatchlist.filter(
    (c) => Math.min(c.dailyLossLimitPct - c.dailyLossUsedPct, c.maxDdLimitPct - c.maxDdUsedPct) <= 0.6,
  ).length;

  const firmExposure = useMemo(
    () => createFirmExposureStore({ includeSimulatedAccounts: true }),
    [tid],
  );

  const hasEmergency = hasAnyEmergencyOverride(riskHubOps.emergency);

  // Finding #3 — 'Escalate' for critical risk: pushes every OPEN critical
  // breach into the risk-case queue as a real escalated case.
  const criticalOpen = breaches.filter(
    (b) => b.status === "open" && b.severity === "critical",
  );
  const escalateAllCritical = () => {
    const results = criticalOpen.map((b) => escalateBreach(tid, b));
    const created = results.filter((r) => r.created);
    toast(
      created.length > 0
        ? {
            title: `${created.length} critical breach${created.length === 1 ? "" : "es"} escalated`,
            description: `Cases ${created.map((r) => r.id).join(", ")} opened and marked escalated — see Risk Cases.`,
          }
        : {
            title: "Already escalated",
            description: "Every open critical breach already has an escalated risk case.",
          },
    );
  };

  const handleExportSnapshot = () => {
    const rows = buildRiskOverviewCsvRows(analytics, breaches, overviewOps.appetite);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`risk-overview-${tenant.slug}-${stamp}.csv`, rows);
    toast({
      title: "Risk snapshot exported",
      description: `Downloaded ${rows.length} executive KRI & breach rows.`,
    });
  };

  const openAppetiteDialog = () => {
    setDraftAppetite({ ...overviewOps.appetite });
    setAppetiteOpen(true);
  };

  const handleSaveAppetite = () => {
    if (!canConfigureRisk) return;
    updateRiskAppetite(
      {
        maxRiskLoadIndex: Math.max(10, Math.min(100, Number(draftAppetite.maxRiskLoadIndex) || 60)),
        maxOpenCriticalBreaches: Math.max(0, Number(draftAppetite.maxOpenCriticalBreaches) || 2),
        maxSingleSymbolConcentrationPct: Math.max(
          5,
          Math.min(100, Number(draftAppetite.maxSingleSymbolConcentrationPct) || 40),
        ),
        maxGrossNotionalUsd: Math.max(100_000, Number(draftAppetite.maxGrossNotionalUsd) || 2_500_000),
        maxStaleBreachDays: Math.max(1, Number(draftAppetite.maxStaleBreachDays) || 7),
      },
      actorLabel,
    );
    setAppetiteOpen(false);
    toast({
      title: "Risk appetite limits updated",
      description: "KRI status indicators recalculated immediately.",
    });
  };

  const handleResetAppetite = () => {
    if (!canConfigureRisk) return;
    resetRiskAppetite(actorLabel);
    setDraftAppetite({ ...DEFAULT_RISK_APPETITE });
    toast({
      title: "Risk appetite reset",
      description: "Default CRO KRI limits restored.",
    });
  };

  // Finding #3 — a shared button style for the contextual KPI actions.
  const kpiAction =
    "h-7 w-full justify-center truncate text-[11px] font-semibold";

  // Audit U #3 — risk distribution across the book: severity split +
  // breach-type breakdown derived from the same open-breach list the
  // KPIs use (deterministic, no Math.random).
  const openBreaches = breaches.filter((b) => b.status === "open");
  const openCritical = openBreaches.filter((b) => b.severity === "critical").length;
  const openWarning = openBreaches.length - openCritical;
  const breachTypeData = (
    ["daily-drawdown", "max-drawdown", "profit-target-miss", "time-limit"] as const
  )
    .map((t) => ({
      type: formatBreachType(t),
      count: openBreaches.filter((b) => b.type === t).length,
    }))
    .filter((d) => d.count > 0);

  return (
    <Page>
      <PageHeader
        title="Risk Management"
        description={`Monitor drawdown, KRI appetite limits, and breaches across all ${plural(term("trader")).toLowerCase()}.`}
        icon={ShieldCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!trader ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="whitespace-nowrap gap-1.5"
                  onClick={openAppetiteDialog}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  Risk Appetite
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="whitespace-nowrap gap-1.5"
                  onClick={handleExportSnapshot}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </Button>
              </>
            ) : null}
            {canConfigureRisk ? (
              <Button
                size="sm"
                variant="outline"
                className="whitespace-nowrap"
                onClick={() => navigate("trading-events")}
              >
                Configure rules
              </Button>
            ) : null}
            {!trader ? (
              <Button
                size="sm"
                variant="ghost"
                className="whitespace-nowrap gap-1"
                onClick={() => navigate("risk-hub")}
              >
                Risk Hub
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent>
        {!trader && hasEmergency ? (
          <div className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="font-semibold text-foreground">
                  Emergency Dealing-Desk Override Active —{" "}
                  {DEALING_MODE_META[riskHubOps.emergency.dealingMode].shortLabel}
                  {riskHubOps.emergency.newsEmbargoLock ? " · News Lock ON" : ""}
                  {riskHubOps.emergency.payoutAutoHold ? " · Payout Auto-Hold ON" : ""}
                </p>
                <p className="text-muted-foreground">
                  {riskHubOps.emergency.lastReason || "Global override set from Risk Hub."} · By{" "}
                  {riskHubOps.emergency.updatedBy}
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => navigate("risk-hub")}>
              Manage Override
            </Button>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard
            label="Open Breaches"
            value={open}
            icon={ShieldAlert}
            tone={open > 0 ? "warning" : "positive"}
            deltaLabel={`${openCriticalCount} critical · ${openWarningCount} warning · ${analytics.staleOpenBreachesCount} stale`}
            action={
              <Button
                size="sm"
                variant="outline"
                className={kpiAction}
                title="Open the breach queue to review, resolve, or escalate each violation"
                onClick={() => navigate("breaches")}
              >
                Triage breaches
              </Button>
            }
          />
          <MetricCard
            label="Critical Breaches"
            value={critical}
            icon={AlertTriangle}
            tone={critical > 0 ? "negative" : "positive"}
            deltaLabel={`${analytics.unescalatedCriticalCount} unescalated open`}
            action={
              canConfigureRisk ? (
                <Button
                  size="sm"
                  variant="outline"
                  className={cn(kpiAction, "tabular-nums")}
                  disabled={analytics.unescalatedCriticalCount === 0}
                  title={
                    analytics.unescalatedCriticalCount === 0
                      ? "All open critical breaches are already escalated"
                      : "Open escalated risk cases for every unescalated critical breach"
                  }
                  onClick={() => setConfirmEscalateOpen(true)}
                >
                  Escalate critical ({analytics.unescalatedCriticalCount})
                </Button>
              ) : undefined
            }
          />
          <MetricCard
            label="Resolved (30d)"
            value={resolved}
            icon={ShieldCheck}
            tone="positive"
            deltaLabel={`${breaches.length} total recorded · ${analytics.breachedKriCount} KRI breached`}
          />
          <MetricCard
            label="Risk Load Index"
            value={`${riskLoadIndex}/100`}
            icon={Activity}
            tone={
              riskLoadIndex >= overviewOps.appetite.maxRiskLoadIndex
                ? "negative"
                : riskLoadIndex >= overviewOps.appetite.maxRiskLoadIndex * 0.8
                  ? "warning"
                  : "positive"
            }
            deltaLabel={`Appetite cap ${overviewOps.appetite.maxRiskLoadIndex}/100 · ${openCriticalCount} crit, ${openWarningCount} warn`}
            action={
              canConfigureRisk ? (
                <Button
                  size="sm"
                  variant="outline"
                  className={kpiAction}
                  title="Re-calibrate drawdown, profit-target, and time-limit thresholds behind the score"
                  onClick={() => navigate("risk-rule-engine")}
                >
                  Adjust rules
                </Button>
              ) : undefined
            }
          />
          <MetricCard
            label="At-Risk Accounts"
            value={analytics.drawdownAccountsCount}
            icon={Users}
            tone={analytics.breachedAccountsCount > 0 ? "warning" : "default"}
            deltaLabel={`${analytics.underBufferCount} >=3% drawdown · ${analytics.breachedAccountsCount} breached`}
            action={
              canReadTraders ? (
                <Button
                  size="sm"
                  variant="outline"
                  className={kpiAction}
                  title="Review the traders behind accounts approaching drawdown limits"
                  onClick={() => navigate("trading-traders")}
                >
                  Review traders
                </Button>
              ) : undefined
            }
          />
          <MetricCard
            label="Breached Book Exposure"
            value={formatCurrency(analytics.breachedBookExposureUsd, currency)}
            icon={DollarSign}
            tone="warning"
            deltaLabel={`${formatCurrency(analytics.grossPositionNotionalUsd, currency)} gross notional · ${positions.length} open pos`}
            action={
              <Button
                size="sm"
                variant="outline"
                className={kpiAction}
                title="Inspect firm net exposure and hedged pairs"
                onClick={() => navigate("firm-exposure")}
              >
                Firm exposure
              </Button>
            }
          />
        </div>

        {/* Live 6-Queue Operational Rollup Bar (admin-only) */}
        {!trader ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Open Breaches", value: open, viewId: "breaches", warn: open > 0 },
              { label: "Active Risk Cases", value: activeRiskCasesCount, viewId: "risk-cases", warn: activeRiskCasesCount > 0 },
              { label: "Pre-Payout Audits", value: pendingPrePayoutCount, viewId: "pre-payout-audit", warn: pendingPrePayoutCount > 0 },
              { label: "Critical Near-Breach", value: criticalNearBreachCount, viewId: "near-breach-radar", warn: criticalNearBreachCount > 0 },
              { label: "Open Appeals", value: openAppealsCount, viewId: "appeals-queue", warn: openAppealsCount > 0 },
              { label: "AML & Clusters", value: openAmlCount + openClustersCount, viewId: "aml-alerts", warn: openAmlCount > 0 },
            ].map((q) => (
              <button
                key={q.viewId}
                type="button"
                onClick={() => navigate(q.viewId)}
                className="flex flex-col items-start rounded-lg border bg-card px-3 py-2.5 text-start transition-colors hover:border-primary/50 hover:bg-muted/30"
              >
                <span className="text-[11px] font-medium text-muted-foreground">{q.label}</span>
                <div className="mt-1 flex w-full items-center justify-between">
                  <span
                    className={cn(
                      "font-mono text-lg font-bold tabular-nums",
                      q.warn ? "text-amber-700 dark:text-amber-400" : "text-foreground",
                    )}
                  >
                    {q.value}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
              </button>
            ))}
          </div>
        ) : null}

        {/* Firm Risk Appetite (KRI) Posture Card (admin-only) */}
        {!trader ? (
          <div className="rounded-lg border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Firm Risk Appetite &amp; KRI Posture
                </p>
                <p className="text-xs text-muted-foreground">
                  Live limits across stress index, critical breaches, symbol concentration, gross notional, and SLA aging.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge
                  tone={
                    analytics.breachedKriCount > 0
                      ? "danger"
                      : analytics.kris.some((k) => k.status === "near_limit")
                        ? "warning"
                        : "success"
                  }
                >
                  {analytics.breachedKriCount > 0
                    ? `${analytics.breachedKriCount} Breached`
                    : "Within Appetite"}
                </StatusBadge>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={openAppetiteDialog}>
                  Edit Limits
                </Button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {analytics.kris.map((kri) => {
                const tone =
                  kri.status === "breached"
                    ? "danger"
                    : kri.status === "near_limit"
                      ? "warning"
                      : "success";
                return (
                  <div key={kri.id} className="space-y-1.5 rounded-md border bg-muted/20 p-2.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-medium text-foreground">
                        {kri.label}
                      </span>
                      <StatusBadge tone={tone}>
                        {kri.status === "breached"
                          ? "Breached"
                          : kri.status === "near_limit"
                            ? "Near"
                            : "OK"}
                      </StatusBadge>
                    </div>
                    <div className="flex items-baseline justify-between font-mono tabular-nums">
                      <span className="text-sm font-bold text-foreground">
                        {kri.currentDisplay}
                      </span>
                      <span className="text-[10.5px] text-muted-foreground">
                        / {kri.limitDisplay}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full transition-all",
                          kri.status === "breached"
                            ? "bg-rose-500"
                            : kri.status === "near_limit"
                              ? "bg-amber-500"
                              : "bg-emerald-500",
                        )}
                        style={{ width: `${Math.min(100, Math.max(2, kri.ratioPct))}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(kri.targetViewId)}
                      className="text-[10.5px] font-medium text-primary hover:underline"
                    >
                      Inspect desk →
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* 2-Column Book Risk Analytics (admin-only) */}
        {!trader ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-medium">Phase Risk Breakdown</p>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {accounts.length} total accounts
                </Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b bg-muted/40 text-[10.5px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-2.5 py-2">Phase</th>
                      <th className="px-2.5 py-2 text-end">Active</th>
                      <th className="px-2.5 py-2 text-end">In DD</th>
                      <th className="px-2.5 py-2 text-end">Breached</th>
                      <th className="px-2.5 py-2 text-end">Rate</th>
                      <th className="px-2.5 py-2 text-end">Equity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y font-mono tabular-nums">
                    {analytics.phaseBreakdown.map((p) => (
                      <tr key={p.phase} className="hover:bg-muted/20">
                        <td className="px-2.5 py-2 font-sans font-semibold text-foreground">
                          {p.label}
                        </td>
                        <td className="px-2.5 py-2 text-end">{p.activeAccounts}</td>
                        <td className="px-2.5 py-2 text-end text-amber-700 dark:text-amber-400">
                          {p.drawdownAccounts}
                        </td>
                        <td className="px-2.5 py-2 text-end text-rose-600 dark:text-rose-400">
                          {p.breachedAccounts}
                        </td>
                        <td className="px-2.5 py-2 text-end">{p.breachRatePct.toFixed(1)}%</td>
                        <td className="px-2.5 py-2 text-end">
                          {formatCurrency(p.totalEquityUsd, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">Top-Symbol Concentration &amp; Skew</p>
                <div className="flex items-center gap-1.5">
                  <StatusBadge
                    tone={firmExposure.hedgedPairs.length > 0 ? "danger" : "success"}
                  >
                    {firmExposure.hedgedPairs.length} hedged pair{firmExposure.hedgedPairs.length === 1 ? "" : "s"}
                  </StatusBadge>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => navigate("firm-exposure")}
                  >
                    Full Book →
                  </Button>
                </div>
              </div>
              {analytics.symbolConcentration.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  No open positions in book.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b bg-muted/40 text-[10.5px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-2.5 py-2">Symbol</th>
                        <th className="px-2.5 py-2 text-end">Gross</th>
                        <th className="px-2.5 py-2 text-end">Share</th>
                        <th className="px-2.5 py-2">Skew</th>
                        <th className="px-2.5 py-2 text-end">Float P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y font-mono tabular-nums">
                      {analytics.symbolConcentration.slice(0, 6).map((s) => (
                        <tr key={s.symbol} className="hover:bg-muted/20">
                          <td className="px-2.5 py-2 font-semibold text-foreground">
                            {s.symbol}
                          </td>
                          <td className="px-2.5 py-2 text-end">
                            {formatCurrency(s.grossNotionalUsd, currency)}
                          </td>
                          <td className="px-2.5 py-2 text-end">{s.sharePct.toFixed(1)}%</td>
                          <td className="px-2.5 py-2 font-sans">
                            <StatusBadge
                              tone={
                                s.skew === "bullish"
                                  ? "success"
                                  : s.skew === "bearish"
                                    ? "danger"
                                    : "muted"
                              }
                            >
                              {s.skew}
                            </StatusBadge>
                          </td>
                          <td
                            className={cn(
                              "px-2.5 py-2 text-end",
                              s.floatingPnlUsd < 0
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600 dark:text-emerald-400",
                            )}
                          >
                            {formatCurrency(s.floatingPnlUsd, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* Risk distribution — severity donut + type breakdown (audit U #3) */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-3 text-sm font-medium">Open breaches by severity</p>
            {open > 0 ? (
              <DonutSeries
                data={[
                  { label: "Critical", value: openCritical, color: "#dc2626" },
                  { label: "Warning", value: openWarning, color: "#d97706" },
                ]}
                height={170}
                label={`Open breaches by severity — critical: ${openCritical}, warning: ${openWarning}. Total ${open}.`}
              />
            ) : (
              <p className="py-10 text-center text-xs text-muted-foreground">
                No open breaches — nothing needs triage right now.
              </p>
            )}
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-3 text-sm font-medium">Open breaches by type</p>
            {breachTypeData.length > 0 ? (
              <BarSeries
                data={breachTypeData}
                xKey="type"
                yKey="count"
                height={170}
                label={`Open breaches by violation type — ${breachTypeData
                  .map((d) => `${d.type}: ${d.count}`)
                  .join(", ")}.`}
              />
            ) : (
              <p className="py-10 text-center text-xs text-muted-foreground">
                No open breaches by type — nothing needs triage right now.
              </p>
            )}
          </div>
        </div>

        {/* Risk Workspaces — grouped operational shortcuts */}
        <div
          className={cn(
            "grid gap-3 rounded-lg border bg-card p-3",
            canConfigureRisk ? "sm:grid-cols-4" : "sm:grid-cols-2",
          )}
          role="group"
          aria-label="Quick access to risk screens"
        >
          <div>
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Dealing Desk</p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("risk-hub")}>Risk Hub</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("pre-payout-audit")}>Pre-payout audit</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("execution-forensics")}>Forensics</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("near-breach-radar")}>Near-breach</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("news-embargo-control")}>News embargo</Button>
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Queue &amp; Scoring</p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("breaches")}>Breach queue</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("appeals-queue")}>Breach appeals</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("risk-cases")}>Risk cases</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("trader-risk-scoring")}>Trader scoring</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("risk-statistics")}>Statistics</Button>
            </div>
          </div>
          {canConfigureRisk ? (
            <div>
              <p className="mb-2 text-xs font-semibold text-muted-foreground">Rules &amp; Guards</p>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("risk-rule-engine")}>Rule engine</Button>
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("drawdown-model")}>Drawdown model</Button>
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("pre-trade-restrictions")}>Pre-trade limits</Button>
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("firm-exposure")}>Firm exposure</Button>
              </div>
            </div>
          ) : null}
          <div>
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Surveillance</p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("vpn-proxy-detection-dashboard")}>VPN / Proxy</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("account-linkage-graph")}>Linkage graph</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("correlation-clusters")}>Correlations</Button>
              {!canConfigureRisk ? (
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("firm-exposure")}>Firm exposure</Button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Attention Center — §11 centralized attention model */}
        <AttentionCenter />

        {/* Actionable Insights — derived risk factors + mitigation (finding #5) */}
        <RiskInsightsPanel tenantId={tid} breaches={breaches} />

        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">Recent Breaches</p>
            <div className="flex items-center gap-1" role="group" aria-label="Filter recent breaches">
              {(["all", "open", "resolved"] as const).map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={recentStatus === st ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs capitalize tabular-nums"
                  onClick={() => setRecentStatus(st)}
                >
                  {st} ({st === "all" ? breaches.length : st === "open" ? open : resolved})
                </Button>
              ))}
            </div>
          </div>
          <BreachesTable filter={(b) => recentStatus === "all" || b.status === recentStatus} />
        </div>
      </PageContent>

      {/* Risk Appetite & KRI Limits Dialog */}
      <Dialog open={appetiteOpen} onOpenChange={setAppetiteOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Firm Risk Appetite &amp; KRI Limits</DialogTitle>
            <DialogDescription>
              Configure CRO tolerance caps powering the Risk Overview KRI posture bar.
            </DialogDescription>
          </DialogHeader>
          {!canConfigureRisk ? (
            <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5" />
              <span>Read-only: <span className="font-mono">risk.configure</span> required to edit limits.</span>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="kri-load" className="text-xs">Max Risk Load Index</Label>
              <Input
                id="kri-load"
                type="number"
                value={draftAppetite.maxRiskLoadIndex}
                disabled={!canConfigureRisk}
                onChange={(e) => setDraftAppetite({ ...draftAppetite, maxRiskLoadIndex: Number(e.target.value) })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="kri-crit" className="text-xs">Max Open Critical Breaches</Label>
              <Input
                id="kri-crit"
                type="number"
                value={draftAppetite.maxOpenCriticalBreaches}
                disabled={!canConfigureRisk}
                onChange={(e) => setDraftAppetite({ ...draftAppetite, maxOpenCriticalBreaches: Number(e.target.value) })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="kri-conc" className="text-xs">Max Symbol Conc. (%)</Label>
              <Input
                id="kri-conc"
                type="number"
                value={draftAppetite.maxSingleSymbolConcentrationPct}
                disabled={!canConfigureRisk}
                onChange={(e) =>
                  setDraftAppetite({
                    ...draftAppetite,
                    maxSingleSymbolConcentrationPct: Number(e.target.value),
                  })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="kri-gross" className="text-xs">Max Gross Notional ($)</Label>
              <Input
                id="kri-gross"
                type="number"
                value={draftAppetite.maxGrossNotionalUsd}
                disabled={!canConfigureRisk}
                onChange={(e) => setDraftAppetite({ ...draftAppetite, maxGrossNotionalUsd: Number(e.target.value) })}
                className="h-8 text-xs"
              />
            </div>
            <div className="col-span-2 space-y-1">
              <Label htmlFor="kri-stale" className="text-xs">Stale Open Breach SLA (days)</Label>
              <Input
                id="kri-stale"
                type="number"
                value={draftAppetite.maxStaleBreachDays}
                disabled={!canConfigureRisk}
                onChange={(e) => setDraftAppetite({ ...draftAppetite, maxStaleBreachDays: Number(e.target.value) })}
                className="h-8 text-xs"
              />
            </div>
          </div>
          <DialogFooter className="flex flex-wrap justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={handleResetAppetite} disabled={!canConfigureRisk}>
              Reset to Defaults
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setAppetiteOpen(false)}>
                Close
              </Button>
              <Button onClick={handleSaveAppetite} disabled={!canConfigureRisk}>
                Save Limits
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmEscalateOpen} onOpenChange={setConfirmEscalateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Escalate {analytics.unescalatedCriticalCount} critical breach{analytics.unescalatedCriticalCount === 1 ? "" : "es"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This opens an escalated Risk Case for every open critical breach so a risk officer takes formal ownership. Breaches that are already escalated will be skipped.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmEscalateOpen(false);
                escalateAllCritical();
              }}
            >
              Escalate {analytics.unescalatedCriticalCount} breach{analytics.unescalatedCriticalCount === 1 ? "" : "es"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Actionable Insights — derived risk factors + mitigations (finding #5) */
/* ------------------------------------------------------------------ */

interface RiskInsightAction {
  label: string;
  onClick: () => void;
  /** Brief explanation of what the action does (finding #3). */
  title?: string;
}

interface RiskInsight {
  id: string;
  title: string;
  detail: string;
  mitigation: string;
  severity: "critical" | "warning" | "info";
  actions: RiskInsightAction[];
}

function RiskInsightsPanel({
  tenantId,
  breaches,
}: {
  tenantId: string;
  breaches: Breach[];
}) {
  const { navigate, user } = usePlatform();
  const canConfigureRisk = hasPermission(user, "risk.configure");
  const open = breaches.filter((b) => b.status === "open");

  const insights: RiskInsight[] = [];

  // Top risk factor: most common breach type among open breaches
  if (open.length > 0) {
    const typeCounts: Record<string, number> = {};
    open.forEach((b) => { typeCounts[b.type] = (typeCounts[b.type] ?? 0) + 1; });
    const sorted = Object.entries(typeCounts).sort((a, b) => b[1] - a[1]);
    const [topType, topCount] = sorted[0];
    if (topCount > 1) {
      const label = formatBreachType(topType);
      insights.push({
        id: "top-risk-factor",
        title: `Top risk factor: ${label}`,
        detail: `${topCount} of ${open.length} open breaches are ${label.toLowerCase()} violations — the dominant risk driver this period.`,
        mitigation: "Review the daily-loss parameters for this program; consider whether thresholds are mis-calibrated for current market volatility.",
        severity: topCount >= 3 ? "critical" : "warning",
        actions: [
          ...(canConfigureRisk
            ? [
                {
                  label: "Adjust rules",
                  onClick: () => navigate("trading-events"),
                  title: "Open rule configuration to re-calibrate the thresholds driving these violations",
                },
              ]
            : []),
          {
            label: "View breaches",
            onClick: () => navigate("breaches"),
            title: "Open the full breach queue filtered visually by type",
          },
        ],
      });
    }
  }

  // Repeat offenders: traders with multiple open breaches
  if (open.length > 0) {
    const traderCounts: Record<string, { name: string; count: number }> = {};
    open.forEach((b) => {
      const t = traderCounts[b.traderId] ?? { name: b.traderName, count: 0 };
      t.count += 1;
      traderCounts[b.traderId] = t;
    });
    const repeatOffenders = Object.entries(traderCounts)
      .filter(([, v]) => v.count >= 2)
      .sort((a, b) => b[1].count - a[1].count);
    if (repeatOffenders.length > 0) {
      const [traderId, { name, count }] = repeatOffenders[0];
      insights.push({
        id: "repeat-offender",
        title: `Repeat risk: ${name}`,
        detail: `${name} has ${count} open breaches — repeated rule violations suggest the trader is struggling with risk discipline.`,
        mitigation: "Reach out with educational resources on drawdown management, or consider a temporary leverage reduction until compliance improves.",
        severity: "warning",
        actions: [
          {
            label: "Review trader",
            onClick: () => navigate("trader-detail", { id: traderId }),
            title: "Open this trader's profile: accounts, trades, and breach history",
          },
          ...(canConfigureRisk
            ? [
                {
                  label: "Adjust rules",
                  onClick: () => navigate("trading-events"),
                  title: "Repeated violations often mean mis-calibrated limits — review thresholds for this program",
                },
              ]
            : []),
        ],
      });
    }
  }

  // Critical breach requiring immediate triage
  const criticalOpen = open.filter((b) => b.severity === "critical");
  if (criticalOpen.length > 0) {
    const [first] = criticalOpen;
    insights.push({
      id: "critical-triage",
      title: "Critical breaches need immediate triage",
      detail: `${criticalOpen.length} critical-severity breach${criticalOpen.length > 1 ? "es are" : " is"} open — unaddressed critical violations can cascade to account suspension and liability.`,
      mitigation: "Prioritize review of each critical breach: confirm whether the breach was a genuine limit breach or a false-positive from data latency; resolve or escalate accordingly.",
      severity: "critical",
      actions: [
        ...(canConfigureRisk
          ? [
              {
                label: "Escalate",
                onClick: () => {
                  const results = criticalOpen.map((b) => escalateBreach(tenantId, b));
                  const created = results.filter((r) => r.created);
                  toast(
                    created.length > 0
                      ? {
                          title: `${created.length} breach${created.length === 1 ? "" : "es"} escalated`,
                          description: `Cases ${created.map((r) => r.id).join(", ")} opened and marked escalated — see Risk Cases.`,
                        }
                      : {
                          title: "Already escalated",
                          description: "These critical breaches already have escalated risk cases.",
                        },
                  );
                },
                title: "Open escalated risk cases for every critical breach so a risk officer owns triage",
              },
            ]
          : []),
        {
          label: "Triage now",
          onClick: () => navigate("breaches"),
          title: "Open the breach queue to review, resolve, or escalate each critical violation",
        },
        {
          label: "Review account",
          onClick: () => navigate("trader-detail", { id: first.traderId }),
          title: "Open the affected trader's profile",
        },
      ],
    });
  }

  // Stale breaches (open > 7 days)
  const staleCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const stale = open.filter((b) => new Date(b.triggeredAt).getTime() < staleCutoff);
  if (stale.length > 0) {
    insights.push({
      id: "stale-breaches",
      title: "Stale breaches pending resolution",
      detail: `${stale.length} open breach${stale.length > 1 ? "es have" : " has"} been waiting more than 7 days — unresolved items accumulate risk and erode operational discipline.`,
      mitigation: "Assign a risk officer to clear the backlog; use bulk-resolve if the underlying issue has been addressed at the policy level.",
      severity: "warning",
      actions: [
        {
          label: "Clear backlog",
          onClick: () => navigate("breaches"),
          title: "Open the breach queue to resolve stale items in bulk",
        },
      ],
    });
  }

  if (insights.length === 0) return null;

  const severityStyles = {
    critical: { border: "border-red-500/40", bg: "bg-red-50 dark:bg-red-950/30", text: "text-red-700 dark:text-red-400" },
    warning: { border: "border-amber-500/40", bg: "bg-amber-50 dark:bg-amber-950/30", text: "text-amber-700 dark:text-amber-400" },
    info: { border: "border-sky-500/40", bg: "bg-sky-50 dark:bg-sky-950/30", text: "text-sky-700 dark:text-sky-400" },
  };

  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-primary" />
        <p className="text-sm font-medium">Risk Insights &amp; Recommended Actions</p>
        <span className="ms-auto font-mono text-xs tabular-nums text-muted-foreground">
          {insights.length} recommendation{insights.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="space-y-3">
        {insights.map((insight) => {
          const style = severityStyles[insight.severity];
          return (
            <div key={insight.id} className={`rounded-md border ${style.border} ${style.bg} p-3`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-semibold ${style.text}`}>{insight.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{insight.detail}</p>
                  <div className="mt-2 rounded-md bg-background/60 p-2">
                    <p className="text-[11px] font-medium text-foreground/80">Mitigation:</p>
                    <p className="text-[11px] text-muted-foreground">{insight.mitigation}</p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1.5">
                  {insight.actions.map((action) => (
                    <Button
                      key={action.label}
                      size="sm"
                      variant="outline"
                      onClick={action.onClick}
                      title={action.title}
                      className="h-7 text-[11px]"
                    >
                      {action.label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Breaches list (with filters + drill-to-trader + empty state)       */
/* ------------------------------------------------------------------ */

// Only types that actually exist in the data — offering impossible filter
// values silently yields "No breaches" and reads as a broken filter.
const BREACH_TYPES = [
  "daily-drawdown",
  "max-drawdown",
  "profit-target-miss",
  "time-limit",
] as const;

const SEVERITIES = ["critical", "warning"] as const;
const STATUSES = ["open", "resolved"] as const;
const DATE_RANGES = ["24h", "7d", "30d"] as const;
const PHASE_LABELS: Record<EnrichedBreachRow["accountPhase"], string> = {
  "phase-1": "Phase 1",
  "phase-2": "Phase 2",
  funded: "Funded",
  unknown: "Unknown",
};

export function BreachesPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const trader = getTraderForUser(user);
  const canResolve = hasPermission(user, "risk.configure");
  useBreachVersion();
  const riskCaseVersion = useRiskCaseVersion();
  const appeals = useAppeals();
  const ops = useBreachesOpsState();
  const [preset, setPreset] = useState<"all" | "open" | "critical" | "warning" | "resolved">("all");

  const enrichedAll = useMemo(() => {
    void riskCaseVersion;
    const rawBreaches = (trader ? getTraderBreaches(trader.id) : getTenantBreaches(tid)).map(
      (b) => ({
        ...b,
        status: effectiveBreachStatus(b),
      }),
    );
    return enrichBreaches({
      breaches: rawBreaches,
      accounts: getTenantAccounts(tid),
      riskCases: getRiskCases(tid),
      appeals,
      dispositionsByBreachId: ops.dispositionsByBreachId,
    });
  }, [tid, trader, riskCaseVersion, appeals, ops.dispositionsByBreachId]);

  const analytics = useMemo(() => computeBreachesAnalytics(enrichedAll), [enrichedAll]);
  const summary = useMemo(
    () => computeBreachSummary(enrichedAll.map((r) => r.breach)),
    [enrichedAll],
  );

  const togglePreset = (next: "open" | "critical" | "warning" | "resolved") =>
    setPreset((cur) => (cur === next ? "all" : next));

  const handleExportRegister = () => {
    const rows = buildBreachesRegisterCsvRows(enrichedAll);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`breaches-register-${tenant.slug}-${stamp}.csv`, rows);
    toast({
      title: "Breach register exported",
      description: `Downloaded ${rows.length} enriched breach record(s).`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Breaches"
        description={`Rule violation register, SLA aging, appeals linkage, and audited dispositions across ${plural(term("trader")).toLowerCase()}.`}
        icon={ShieldAlert}
        actions={
          !trader ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs"
                onClick={handleExportRegister}
              >
                <Download className="h-3.5 w-3.5" />
                Export Register CSV
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => navigate("appeals-queue")}
              >
                Appeals ({analytics.linkedOpenAppealsCount})
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => navigate("near-breach-radar")}
              >
                Near-Breach Radar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 gap-1 text-xs"
                onClick={() => navigate("risk-hub")}
              >
                Risk Hub
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : undefined
        }
      />
      <PageContent>
        {!trader && !canResolve ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span> permission is
              required to escalate, resolve with disposition, or reopen breaches.
            </span>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => togglePreset("open")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              preset === "open" && "ring-2 ring-amber-500/40",
            )}
          >
            <MetricCard
              label="Open Breaches"
              value={summary.open}
              icon={ShieldAlert}
              tone={summary.open > 0 ? "warning" : "positive"}
              deltaLabel={`${analytics.staleOpenCount} stale (>7d) · ${analytics.fundedOpenCount} funded`}
            />
          </button>
          <button
            type="button"
            onClick={() => togglePreset("critical")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              preset === "critical" && "ring-2 ring-rose-500/40",
            )}
          >
            <MetricCard
              label="Critical Open"
              value={summary.criticalOpen}
              icon={AlertTriangle}
              tone={summary.criticalOpen > 0 ? "negative" : "positive"}
              deltaLabel={`${analytics.unescalatedCriticalCount} unescalated`}
            />
          </button>
          <button
            type="button"
            onClick={() => togglePreset("warning")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              preset === "warning" && "ring-2 ring-amber-500/40",
            )}
          >
            <MetricCard
              label="Warning Open"
              value={summary.warningOpen}
              icon={Activity}
              tone="warning"
              deltaLabel={`${analytics.evaluationOpenCount} evaluation open`}
            />
          </button>
          <button
            type="button"
            onClick={() => togglePreset("resolved")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              preset === "resolved" && "ring-2 ring-emerald-500/40",
            )}
          >
            <MetricCard
              label="Resolved"
              value={summary.resolved}
              icon={ShieldCheck}
              tone="positive"
              deltaLabel={`${analytics.falsePositiveReversedCount} false-positive reversed`}
            />
          </button>
        </div>

        {/* Breach Cause & Queue Breakdown Strip (admin-only) */}
        {!trader ? (
          <div className="flex flex-col gap-3 rounded-lg border bg-card p-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-foreground">Open Violation Mix:</span>
              {analytics.byType.map((item) => (
                <Badge key={item.type} variant="outline" className="font-mono text-[10.5px]">
                  {item.label}: {item.openCount}/{item.count}
                </Badge>
              ))}
              <Badge variant="secondary" className="font-mono text-[10.5px]">
                Funded: {analytics.fundedOpenCount} · Eval: {analytics.evaluationOpenCount}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[11px]"
                onClick={() => navigate("appeals-queue")}
              >
                Open Appeals ({analytics.linkedOpenAppealsCount})
                <ArrowUpRight className="h-3 w-3" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[11px]"
                onClick={() => navigate("execution-forensics")}
              >
                Forensics
                <ArrowUpRight className="h-3 w-3" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[11px]"
                onClick={() => navigate("risk-cases")}
              >
                Risk Cases
                <ArrowUpRight className="h-3 w-3" />
              </Button>
            </div>
          </div>
        ) : null}

        <BreachesTable
          filter={(b) => {
            if (preset === "open") return b.status === "open";
            if (preset === "critical") return b.status === "open" && b.severity === "critical";
            if (preset === "warning") return b.status === "open" && b.severity !== "critical";
            if (preset === "resolved") return b.status === "resolved";
            return true;
          }}
          showFilters
          enableBulk
        />
      </PageContent>
    </Page>
  );
}

function BreachesTable({
  filter,
  showFilters = false,
  enableBulk = false,
}: {
  filter: (b: Breach) => boolean;
  showFilters?: boolean;
  enableBulk?: boolean;
}) {
  const { runtime, navigate, tenant, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = tenant.currency ?? "USD";
  const actorLabel = user.name || user.email || "operator";
  const trader = getTraderForUser(user);
  useBreachVersion();
  const riskCaseVersion = useRiskCaseVersion();
  const appeals = useAppeals();
  const ops = useBreachesOpsState();
  const canResolve = hasPermission(user, "risk.configure");

  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [sevFilter, setSevFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [rangeFilter, setRangeFilter] = useState<string>("all");
  const [phaseFilter, setPhaseFilter] = useState<string>("all");
  const [triageFilter, setTriageFilter] = useState<string>("all");
  const [selected, setSelected] = useState<string[]>([]);

  // Resolve disposition dialog (single or bulk)
  const [resolveTargetIds, setResolveTargetIds] = useState<string[]>([]);
  const [dispositionCode, setDispositionCode] =
    useState<BreachDispositionCode>("confirmed_breach");
  const [dispositionRationale, setDispositionRationale] = useState("");
  const [dispositionError, setDispositionError] = useState<string | null>(null);

  // Reopen dialog
  const [reopenTarget, setReopenTarget] = useState<EnrichedBreachRow | null>(null);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenError, setReopenError] = useState<string | null>(null);

  const rangeCutoff = useMemo(() => {
    if (rangeFilter === "24h") return Date.now() - 24 * 60 * 60 * 1000;
    if (rangeFilter === "7d") return Date.now() - 7 * 24 * 60 * 60 * 1000;
    if (rangeFilter === "30d") return Date.now() - 30 * 24 * 60 * 60 * 1000;
    return 0;
  }, [rangeFilter]);

  const rows = useMemo(() => {
    void riskCaseVersion;
    const raw = (trader ? getTraderBreaches(trader.id) : getTenantBreaches(tid)).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
    const enriched = enrichBreaches({
      breaches: raw,
      accounts: getTenantAccounts(tid),
      riskCases: getRiskCases(tid),
      appeals,
      dispositionsByBreachId: ops.dispositionsByBreachId,
    });
    return enriched.filter((r) => {
      const b = r.breach;
      if (!filter(b)) return false;
      if (typeFilter !== "all" && b.type !== typeFilter) return false;
      if (sevFilter !== "all" && b.severity !== sevFilter) return false;
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (rangeCutoff > 0 && new Date(b.triggeredAt).getTime() < rangeCutoff) return false;
      if (phaseFilter !== "all" && r.accountPhase !== phaseFilter) return false;
      if (triageFilter === "stale" && !(b.status === "open" && r.slaState === "stale")) {
        return false;
      }
      if (
        triageFilter === "open_appeal" &&
        !(r.linkedAppealStatus === "open" || r.linkedAppealStatus === "under-review")
      ) {
        return false;
      }
      if (
        triageFilter === "unescalated_critical" &&
        !(b.status === "open" && b.severity === "critical" && !r.escalatedCaseId)
      ) {
        return false;
      }
      return true;
    });
  }, [
    tid,
    trader,
    riskCaseVersion,
    appeals,
    ops.dispositionsByBreachId,
    filter,
    typeFilter,
    sevFilter,
    statusFilter,
    rangeCutoff,
    phaseFilter,
    triageFilter,
  ]);

  const selectedOpen = rows.filter(
    (r) => selected.includes(r.breach.id) && r.breach.status === "open",
  );

  const openResolveDialog = (ids: string[]) => {
    setResolveTargetIds(ids);
    setDispositionCode("confirmed_breach");
    setDispositionRationale("");
    setDispositionError(null);
  };

  const handleConfirmResolve = () => {
    if (!canResolve || resolveTargetIds.length === 0) return;
    const err = validateBreachDispositionRationale(dispositionRationale);
    if (err) {
      setDispositionError(err);
      return;
    }
    resolveTargetIds.forEach((id) => resolveBreach(id));
    if (resolveTargetIds.length === 1) {
      recordBreachDisposition(
        resolveTargetIds[0],
        dispositionCode,
        dispositionRationale,
        actorLabel,
      );
    } else {
      recordBreachDispositionsBulk(
        resolveTargetIds,
        dispositionCode,
        dispositionRationale,
        actorLabel,
      );
    }
    toast({
      title: `Resolved ${resolveTargetIds.length} breach${resolveTargetIds.length === 1 ? "" : "es"}`,
      description: `Disposition: ${BREACH_DISPOSITION_META[dispositionCode].shortLabel}. Audit trail updated.`,
    });
    setResolveTargetIds([]);
    setSelected([]);
  };

  const handleConfirmReopen = () => {
    if (!canResolve || !reopenTarget) return;
    const err = validateBreachDispositionRationale(reopenReason);
    if (err) {
      setReopenError(err);
      return;
    }
    reopenBreach(reopenTarget.breach.id);
    recordBreachReopen(reopenTarget.breach.id, reopenReason, actorLabel);
    toast({
      title: `Reopened breach ${reopenTarget.breach.id}`,
      description: `${reopenTarget.breach.traderName} returned to open triage.`,
    });
    setReopenTarget(null);
    setReopenReason("");
    setReopenError(null);
  };

  const runBulkEscalate = () => {
    if (selectedOpen.length === 0) return;
    const results = selectedOpen.map((r) => escalateBreach(tid, r.breach));
    const created = results.filter((r) => r.created);
    recordAudit({
      action: "Bulk escalated breaches",
      entity: "risk-case",
      summary: `Escalated ${selectedOpen.length} breach(es); opened ${created.length} new risk case(s).`,
      severity: "warning",
      module: "risk",
      actor: actorLabel,
    });
    toast(
      created.length > 0
        ? {
            title: `${created.length} risk case${created.length === 1 ? "" : "s"} opened`,
            description: `Cases ${created.map((r) => r.id).join(", ")} marked escalated in Risk Cases.`,
          }
        : {
            title: "Already escalated",
            description: "All selected breaches already have escalated risk cases.",
          },
    );
    setSelected([]);
  };

  const columns: Column<EnrichedBreachRow>[] = [
    {
      key: "trader",
      header: `${term("trader")} & Account`,
      cell: (r) => (
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate("trader-detail", { id: r.breach.traderId });
            }}
            className="font-medium text-foreground underline-offset-2 hover:underline"
          >
            {r.breach.traderName}
          </button>
          <div className="flex flex-wrap items-center gap-1 font-mono text-[10.5px] text-muted-foreground">
            <span>{r.accountLogin}</span>
            {r.accountPhase !== "unknown" ? (
              <Badge variant="outline" className="px-1 py-0 font-sans text-[9.5px]">
                {PHASE_LABELS[r.accountPhase]}
              </Badge>
            ) : null}
            {r.accountEquityUsd > 0 ? (
              <span>· Eq {formatCurrency(r.accountEquityUsd, currency)}</span>
            ) : null}
          </div>
        </div>
      ),
      sortValue: (r) => r.breach.traderName,
    },
    {
      key: "type",
      header: "Violation",
      cell: (r) => (
        <div>
          <div className="text-xs font-medium text-foreground">
            {formatBreachType(r.breach.type)}
          </div>
          <div className="text-[11px] text-muted-foreground">{r.breach.rule}</div>
        </div>
      ),
      sortValue: (r) => r.breach.type,
    },
    {
      key: "severity",
      header: "Severity / SLA",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={breachSeverityTone(r.breach.severity)} className="capitalize">
            {r.breach.severity}
          </StatusBadge>
          {r.breach.status === "open" && r.slaState === "stale" ? (
            <StatusBadge tone="danger">Stale ({Math.floor(r.ageDays)}d)</StatusBadge>
          ) : r.breach.status === "open" && r.slaState === "aging" ? (
            <StatusBadge tone="warning">Aging ({Math.floor(r.ageDays)}d)</StatusBadge>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.breach.severity,
    },
    {
      key: "status",
      header: "Status & Disposition",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={r.breach.status === "open" ? "warning" : "success"} className="capitalize">
            {r.breach.status}
          </StatusBadge>
          {r.disposition ? (
            <StatusBadge tone={BREACH_DISPOSITION_META[r.disposition.code].tone}>
              {BREACH_DISPOSITION_META[r.disposition.code].shortLabel}
            </StatusBadge>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.breach.status,
    },
    {
      key: "links",
      header: "Linked Signals",
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.escalatedCaseId ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate("risk-cases");
              }}
              className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium hover:border-primary"
            >
              Case {r.escalatedCaseId}
            </button>
          ) : null}
          {r.linkedAppealId ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate("appeals-queue");
              }}
              className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-800 dark:text-amber-300"
            >
              Appeal ({r.linkedAppealStatus})
            </button>
          ) : null}
          {!r.escalatedCaseId && !r.linkedAppealId ? (
            <span className="text-[11px] text-muted-foreground">—</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "triggered",
      header: "Triggered",
      cell: (r) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          {new Date(r.breach.triggeredAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </span>
      ),
      sortValue: (r) => r.breach.triggeredAt,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => {
        const b = r.breach;
        return (
          <div className="flex items-center gap-1 whitespace-nowrap">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              title="Open forensic breach investigation and adjudication details"
              onClick={(e) => {
                e.stopPropagation();
                navigate("breach-detail", { id: b.id });
              }}
            >
              Investigate
            </Button>
            {b.status === "open" && b.severity === "critical" && !r.escalatedCaseId ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                disabled={!canResolve}
                title={
                  canResolve
                    ? "Open an escalated risk case for this breach so a risk officer owns it"
                    : "Requires Risk Rule Configuration access"
                }
                onClick={(e) => {
                  e.stopPropagation();
                  const res = escalateBreach(tid, b);
                  if (res.created) {
                    recordAudit({
                      action: "Escalated breach to risk case",
                      entity: "breach",
                      entityId: b.id,
                      summary: `${b.id} (${b.traderName} · ${b.type}) escalated to risk case ${res.id}.`,
                      severity: "warning",
                      module: "risk",
                      actor: actorLabel,
                    });
                  }
                  toast(
                    res.created
                      ? {
                          title: `Escalated — ${res.id}`,
                          description: `${b.traderName}'s breach opened as a risk case and marked escalated.`,
                        }
                      : {
                          title: "Already escalated",
                          description: `${res.id} already covers this breach — see Risk Cases.`,
                        },
                  );
                }}
              >
                Escalate
              </Button>
            ) : null}
            {b.status === "open" ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                disabled={!canResolve}
                title={canResolve ? undefined : "Requires Risk Rule Configuration access"}
                onClick={(e) => {
                  e.stopPropagation();
                  openResolveDialog([b.id]);
                }}
              >
                Resolve
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                disabled={!canResolve}
                title={canResolve ? "Reopen this resolved breach for further review" : "Requires Risk Rule Configuration access"}
                onClick={(e) => {
                  e.stopPropagation();
                  setReopenTarget(r);
                  setReopenReason("");
                  setReopenError(null);
                }}
              >
                Reopen
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const filters = showFilters ? (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={typeFilter} onValueChange={setTypeFilter}>
        <SelectTrigger size="sm" className="h-8 w-36 text-xs">
          <SelectValue placeholder="All types" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All types</SelectItem>
          {BREACH_TYPES.map((t) => (
            <SelectItem key={t} value={t}>{formatBreachType(t)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={sevFilter} onValueChange={setSevFilter}>
        <SelectTrigger size="sm" className="h-8 w-32 text-xs">
          <SelectValue placeholder="All severities" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All severities</SelectItem>
          {SEVERITIES.map((s) => (
            <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={statusFilter} onValueChange={setStatusFilter}>
        <SelectTrigger size="sm" className="h-8 w-32 text-xs">
          <SelectValue placeholder="All statuses" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          {STATUSES.map((s) => (
            <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={phaseFilter} onValueChange={setPhaseFilter}>
        <SelectTrigger size="sm" className="h-8 w-32 text-xs">
          <SelectValue placeholder="All phases" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All phases</SelectItem>
          <SelectItem value="funded">Funded</SelectItem>
          <SelectItem value="phase-2">Phase 2</SelectItem>
          <SelectItem value="phase-1">Phase 1</SelectItem>
        </SelectContent>
      </Select>
      <Select value={triageFilter} onValueChange={setTriageFilter}>
        <SelectTrigger size="sm" className="h-8 w-40 text-xs">
          <SelectValue placeholder="All triage" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All triage queues</SelectItem>
          <SelectItem value="stale">Stale (&gt;7d open)</SelectItem>
          <SelectItem value="open_appeal">Has open appeal</SelectItem>
          <SelectItem value="unescalated_critical">Unescalated critical</SelectItem>
        </SelectContent>
      </Select>
      <Select value={rangeFilter} onValueChange={setRangeFilter}>
        <SelectTrigger size="sm" className="h-8 w-28 text-xs">
          <SelectValue placeholder="Any date" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Any date</SelectItem>
          {DATE_RANGES.map((r) => (
            <SelectItem key={r} value={r}>Last {r}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  ) : undefined;

  return (
    <>
      <DataTable
        columns={columns}
        data={rows}
        rowKey={(r) => r.breach.id}
        searchableText={(r) =>
          `${r.breach.traderName} ${r.breach.type} ${r.breach.rule} ${r.accountLogin} ${r.escalatedCaseId ?? ""}`
        }
        searchPlaceholder="Search breaches, accounts, cases…"
        toolbar={filters}
        selectable={enableBulk && canResolve}
        selectedIds={selected}
        onSelectionChange={setSelected}
        bulkToolbar={
          enableBulk && canResolve && selectedOpen.length > 0 ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 whitespace-nowrap text-[11px] tabular-nums"
                onClick={() => openResolveDialog(selectedOpen.map((r) => r.breach.id))}
              >
                <CheckCircle2 className="me-1 h-3 w-3" /> Resolve selected ({selectedOpen.length})
              </Button>
              <Button
                size="sm"
                variant="destructive"
                className="h-7 whitespace-nowrap text-[11px] tabular-nums"
                onClick={runBulkEscalate}
              >
                <AlertTriangle className="me-1 h-3 w-3" /> Escalate selected ({selectedOpen.length})
              </Button>
            </>
          ) : null
        }
        onRowClick={(r) => navigate("breach-detail", { id: r.breach.id })}
        emptyTitle="No breaches"
        emptyDescription="When rule violations are detected, they will appear here for review."
      />

      {/* Audited Resolve Breach Disposition Dialog */}
      <Dialog
        open={resolveTargetIds.length > 0}
        onOpenChange={(open) => {
          if (!open) {
            setResolveTargetIds([]);
            setDispositionError(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Resolve {resolveTargetIds.length} Breach{resolveTargetIds.length === 1 ? "" : "es"}
            </DialogTitle>
            <DialogDescription>
              Select a formal disposition code and record an audit rationale (min 8 characters).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Disposition Code</Label>
              <Select
                value={dispositionCode}
                onValueChange={(v) => setDispositionCode(v as BreachDispositionCode)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(
                    Object.entries(BREACH_DISPOSITION_META) as Array<
                      [BreachDispositionCode, (typeof BREACH_DISPOSITION_META)[BreachDispositionCode]]
                    >
                  ).map(([code, meta]) => (
                    <SelectItem key={code} value={code}>
                      {meta.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {BREACH_DISPOSITION_META[dispositionCode].description}
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="breach-disp-rationale" className="text-xs font-semibold">
                Mandatory Audit Rationale
              </Label>
              <Textarea
                id="breach-disp-rationale"
                value={dispositionRationale}
                onChange={(e) => {
                  setDispositionRationale(e.target.value);
                  if (dispositionError) setDispositionError(null);
                }}
                placeholder="Document equity snapshot check, LP tick proof, or supervisor approval…"
                rows={3}
                className="text-xs"
              />
              {dispositionError ? (
                <p className="text-xs text-destructive">{dispositionError}</p>
              ) : null}
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setResolveTargetIds([]);
                setDispositionError(null);
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleConfirmResolve}>Confirm Disposition</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reopen Breach Dialog */}
      <Dialog
        open={Boolean(reopenTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setReopenTarget(null);
            setReopenError(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reopen Breach {reopenTarget?.breach.id}</DialogTitle>
            <DialogDescription>
              Return{" "}
              <span className="font-semibold text-foreground">
                {reopenTarget?.breach.traderName}
              </span>
              &apos;s violation to open triage and clear the previous disposition.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1 py-1">
            <Label htmlFor="breach-reopen-reason" className="text-xs font-semibold">
              Mandatory Reopen Rationale (min 8 chars)
            </Label>
            <Textarea
              id="breach-reopen-reason"
              value={reopenReason}
              onChange={(e) => {
                setReopenReason(e.target.value);
                if (reopenError) setReopenError(null);
              }}
              placeholder="Explain why this resolved breach needs supplemental investigation…"
              rows={3}
              className="text-xs"
            />
            {reopenError ? (
              <p className="text-xs text-destructive">{reopenError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setReopenTarget(null);
                setReopenError(null);
              }}
            >
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmReopen}>
              Reopen Breach
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
