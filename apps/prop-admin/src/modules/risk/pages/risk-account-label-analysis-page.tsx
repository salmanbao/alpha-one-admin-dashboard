"use client";

/**
 * Risk — Account Label Analysis (Behavioral Risk Tags & Acquisition Labels Desk).
 *
 * Dual-lens institutional breakdown:
 * - Behavioral Risk Tags: classifies accounts using live positions, breaches,
 *   AML holds, collusion clusters, floating drawdown, and trade frequency.
 * - Acquisition Labels: reconciles 1-to-1 with `?view=risk-label-vs-payouts`.
 *
 * Eliminates legacy payout & pass/fail double-counting bugs, excludes rejected
 * and failed payouts, adds switchable BarSeries analytics, audited Re-Tag
 * overrides across both lenses, and cross-desk links.
 */

import { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Lock,
  RotateCcw,
  Search,
  Settings2,
  Tag,
  Tags,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { BarSeries } from "@/components/platform/charts";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import {
  StatusBadge,
  formatCompact,
  formatCurrency,
} from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { useClusterCases } from "@/lib/clusters-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantPayouts,
  getTenantPositions,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver } from "@/lib/platform/terminology";
import { cn } from "@/lib/utils";
import { listAmlAlerts, useAmlVersion } from "../aml-store";
import { effectiveBreachStatus, useBreachVersion } from "../breach-store";
import {
  BEHAVIORAL_TAG_META,
  BEHAVIORAL_TAG_ORDER,
  DEFAULT_LABEL_ANALYSIS_POLICY,
  buildAccountLabelAnalysisCsvRows,
  computeAccountLabelAnalysisReport,
  validateBehavioralOverrideRationale,
  validateLabelAnalysisPolicy,
  type AnalysisDateRange,
  type AnalysisLens,
  type AnalyzedAccountRow,
  type BehavioralTagKey,
  type ChartMetricKey,
  type LabelAnalysisCohortRow,
  type LabelAnalysisPolicy,
  type RoutingDirective,
  type TagHealth,
} from "../risk-account-label-analysis-logic";
import {
  clearBehavioralTagOverride,
  resetLabelAnalysisPolicy,
  setBehavioralTagOverride,
  updateLabelAnalysisPolicy,
  useRiskAccountLabelAnalysisOpsState,
} from "../risk-account-label-analysis-ops-store";
import {
  ACCOUNT_LABEL_META,
  ACCOUNT_LABEL_ORDER,
  type AccountLabelKey,
} from "../risk-label-payouts-logic";
import {
  clearAccountLabelOverride,
  setAccountLabelOverride,
  useRiskLabelPayoutsOpsState,
} from "../risk-label-payouts-ops-store";

const DATE_RANGES: Array<{ value: AnalysisDateRange; label: string }> = [
  { value: "all", label: "All time" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "ytd", label: "Year to date" },
];

function routingLabel(r: RoutingDirective): {
  label: string;
  tone: "success" | "warning" | "danger" | "muted";
} {
  switch (r) {
    case "a_book_stp":
      return { label: "A-Book STP", tone: "success" };
    case "restrict_audit":
      return { label: "Restrict / Audit", tone: "danger" };
    case "watch_cap":
      return { label: "Watch / Cap", tone: "warning" };
    case "b_book_core":
    default:
      return { label: "B-Book Core", tone: "muted" };
  }
}

function healthMeta(h: TagHealth): {
  label: string;
  tone: "success" | "warning" | "danger";
} {
  switch (h) {
    case "critical":
      return { label: "Critical", tone: "danger" };
    case "watch":
      return { label: "Watch", tone: "warning" };
    case "healthy":
    default:
      return { label: "Healthy", tone: "success" };
  }
}

export function RiskAccountLabelAnalysisPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const breachVersion = useBreachVersion();
  const amlVersion = useAmlVersion();
  const clusters = useClusterCases(tid);
  const analysisOps = useRiskAccountLabelAnalysisOpsState();
  const acqOps = useRiskLabelPayoutsOpsState();

  // Controls
  const [lens, setLens] = useState<AnalysisLens>("behavioral");
  const [range, setRange] = useState<AnalysisDateRange>("all");
  const [chartMetric, setChartMetric] = useState<ChartMetricKey>("payouts");
  const [search, setSearch] = useState("");
  const [phaseFilter, setPhaseFilter] = useState("all");
  const [healthFilter, setHealthFilter] = useState<"all" | TagHealth>("all");
  const [expanded, setExpanded] = useState<Set<string>>(
    new Set(["cluster-copy", "martingale-grid"]),
  );

  // Dialogs
  const [retagTarget, setRetagTarget] = useState<AnalyzedAccountRow | null>(null);
  const [retagValue, setRetagValue] = useState<string>("organic-swing");
  const [retagReason, setRetagReason] = useState("");
  const [retagError, setRetagError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<LabelAnalysisPolicy>(
    analysisOps.policy,
  );
  const [policyError, setPolicyError] = useState<string | null>(null);

  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const positions = useMemo(() => getTenantPositions(tid), [tid]);
  const payouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const breaches = useMemo(() => {
    void breachVersion;
    return getTenantBreaches(tid).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
  }, [tid, breachVersion]);
  const amlAlerts = useMemo(() => {
    void amlVersion;
    return listAmlAlerts();
  }, [amlVersion]);

  const report = useMemo(
    () =>
      computeAccountLabelAnalysisReport({
        accounts,
        positions,
        payouts,
        traders,
        breaches,
        amlAlerts,
        clusters,
        lens,
        range,
        policy: analysisOps.policy,
        behavioralOverridesByAccountId:
          analysisOps.behavioralOverridesByAccountId,
        acquisitionOverridesByAccountId: acqOps.overridesByAccountId,
      }),
    [
      accounts,
      positions,
      payouts,
      traders,
      breaches,
      amlAlerts,
      clusters,
      lens,
      range,
      analysisOps.policy,
      analysisOps.behavioralOverridesByAccountId,
      acqOps.overridesByAccountId,
    ],
  );

  const q = search.trim().toLowerCase();
  const filteredGroups = useMemo<LabelAnalysisCohortRow[]>(() => {
    return report.groups
      .filter((g) => (healthFilter === "all" ? true : g.health === healthFilter))
      .map((g) => {
        const nextAccs = g.accounts.filter((item) => {
          if (phaseFilter !== "all" && item.account.phase !== phaseFilter) {
            return false;
          }
          if (!q) return true;
          return (
            item.account.id.toLowerCase().includes(q) ||
            item.account.login.toLowerCase().includes(q) ||
            item.account.traderName.toLowerCase().includes(q) ||
            item.traderEmail.toLowerCase().includes(q) ||
            g.label.toLowerCase().includes(q)
          );
        });
        return { ...g, accounts: nextAccs };
      })
      .filter((g) => g.accounts.length > 0);
  }, [report.groups, healthFilter, phaseFilter, q]);

  const effectiveExpanded = useMemo<Set<string>>(() => {
    if (q && filteredGroups.length > 0) {
      return new Set(filteredGroups.map((g) => g.key));
    }
    return expanded;
  }, [q, filteredGroups, expanded]);

  const overrideCount =
    lens === "behavioral"
      ? Object.keys(analysisOps.behavioralOverridesByAccountId).length
      : Object.keys(acqOps.overridesByAccountId).length;

  const hasActiveFilters =
    search.trim().length > 0 ||
    phaseFilter !== "all" ||
    healthFilter !== "all";

  const chartData = useMemo(
    () =>
      report.groups.map((g) => ({
        tag: g.shortLabel,
        value:
          chartMetric === "payouts"
            ? g.disbursedPayoutsUsd
            : chartMetric === "pass_rate"
              ? g.passRatePct
              : g.failRatePct,
      })),
    [report.groups, chartMetric],
  );

  const toggleGroup = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const openRetagDialog = (item: AnalyzedAccountRow) => {
    setRetagTarget(item);
    setRetagValue(item.tagKey);
    setRetagReason(item.overrideReason ?? "");
    setRetagError(null);
  };

  const handleSaveRetag = () => {
    if (!retagTarget) return;
    const err = validateBehavioralOverrideRationale(retagReason);
    if (err) {
      setRetagError(err);
      return;
    }
    if (lens === "behavioral") {
      setBehavioralTagOverride(
        retagTarget.account.id,
        retagTarget.account.login,
        retagValue as BehavioralTagKey,
        retagReason,
        actorLabel,
      );
      toast({
        title: "Behavioral tag updated",
        description: `${retagTarget.account.login} moved to ${BEHAVIORAL_TAG_META[retagValue as BehavioralTagKey].label}.`,
      });
    } else {
      setAccountLabelOverride(
        retagTarget.account.id,
        retagTarget.account.login,
        retagValue as AccountLabelKey,
        retagReason,
        actorLabel,
      );
      toast({
        title: "Acquisition label updated",
        description: `${retagTarget.account.login} synced with Label vs Payouts -> ${ACCOUNT_LABEL_META[retagValue as AccountLabelKey].label}.`,
      });
    }
    setRetagTarget(null);
    setRetagReason("");
    setRetagError(null);
  };

  const handleClearRetag = () => {
    if (!retagTarget) return;
    if (lens === "behavioral") {
      clearBehavioralTagOverride(
        retagTarget.account.id,
        retagTarget.account.login,
        actorLabel,
      );
    } else {
      clearAccountLabelOverride(
        retagTarget.account.id,
        retagTarget.account.login,
        actorLabel,
      );
    }
    toast({
      title: "Override cleared",
      description: `${retagTarget.account.login} reverted to automated classification.`,
    });
    setRetagTarget(null);
    setRetagReason("");
    setRetagError(null);
  };

  const openPolicyDialog = () => {
    setDraftPolicy({ ...analysisOps.policy });
    setPolicyError(null);
    setPolicyOpen(true);
  };

  const handleSavePolicy = () => {
    const err = validateLabelAnalysisPolicy(draftPolicy);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateLabelAnalysisPolicy(draftPolicy, actorLabel);
    toast({
      title: "Guardrails updated",
      description: "Health checks and pass-rate targets recalculated live.",
    });
    setPolicyOpen(false);
    setPolicyError(null);
  };

  const handleResetPolicy = () => {
    const next = resetLabelAnalysisPolicy(actorLabel);
    setDraftPolicy({ ...next });
    setPolicyError(null);
    toast({
      title: "Guardrails reset",
      description: "Restored default label analysis policy.",
    });
  };

  const handleExportCsv = (mode: "summary" | "accounts") => {
    const csvRows = buildAccountLabelAnalysisCsvRows(filteredGroups, mode);
    if (mode === "summary") {
      exportToCsv(
        csvRows,
        [
          { key: "tagKey", header: "Tag Key", value: (r) => r.tagKey },
          { key: "label", header: "Label", value: (r) => r.label },
          { key: "routing", header: "Routing", value: (r) => r.routing },
          { key: "total", header: "Total", value: (r) => r.total },
          { key: "active", header: "Active", value: (r) => r.active },
          { key: "funded", header: "Funded", value: (r) => r.funded },
          { key: "passedCount", header: "Passed", value: (r) => r.passedCount },
          { key: "failedCount", header: "Failed", value: (r) => r.failedCount },
          { key: "passRatePct", header: "Pass Rate %", value: (r) => r.passRatePct },
          { key: "failRatePct", header: "Fail Rate %", value: (r) => r.failRatePct },
          { key: "avgWinRatePct", header: "Avg Win Rate %", value: (r) => r.avgWinRatePct },
          { key: "openBreachCount", header: "Open Breaches", value: (r) => r.openBreachCount },
          { key: "clusterHitCount", header: "Cluster Hits", value: (r) => r.clusterHitCount },
          { key: "revenueUsd", header: "Est Fee Revenue", value: (r) => r.revenueUsd },
          { key: "disbursedPayoutsUsd", header: "Disbursed Payouts", value: (r) => r.disbursedPayoutsUsd },
          { key: "pendingPayoutsUsd", header: "Pending Payouts", value: (r) => r.pendingPayoutsUsd },
          { key: "netContributionUsd", header: "Net Contribution", value: (r) => r.netContributionUsd },
          { key: "payoutRatioPct", header: "Payout Ratio %", value: (r) => r.payoutRatioPct },
          { key: "profitMarginPct", header: "Profit Margin %", value: (r) => r.profitMarginPct },
          { key: "health", header: "Health", value: (r) => r.health },
          { key: "healthNote", header: "Health Note", value: (r) => r.healthNote },
        ],
        `risk-account-label-analysis-summary-${lens}-${range}-${Date.now()}.csv`,
      );
    } else {
      exportToCsv(
        csvRows,
        [
          { key: "tagKey", header: "Tag Key", value: (r) => r.tagKey },
          { key: "tagLabel", header: "Tag Label", value: (r) => r.tagLabel },
          { key: "isOverridden", header: "Manual Override", value: (r) => r.isOverridden },
          { key: "overrideReason", header: "Override Reason", value: (r) => r.overrideReason },
          { key: "accountId", header: "Account ID", value: (r) => r.accountId },
          { key: "login", header: "Login", value: (r) => r.login },
          { key: "traderName", header: term("trader"), value: (r) => r.traderName },
          { key: "traderEmail", header: "Email", value: (r) => r.traderEmail },
          { key: "phase", header: "Phase", value: (r) => r.phase },
          { key: "status", header: "Status", value: (r) => r.status },
          { key: "balance", header: "Balance", value: (r) => r.balance },
          { key: "equityDeltaPct", header: "Equity Delta %", value: (r) => r.equityDeltaPct },
          { key: "winRatePct", header: "Win Rate %", value: (r) => r.winRatePct },
          { key: "openPositionsCount", header: "Open Positions", value: (r) => r.openPositionsCount },
          { key: "openBreachCount", header: "Open Breaches", value: (r) => r.openBreachCount },
          { key: "amlHoldActive", header: "AML Hold", value: (r) => r.amlHoldActive },
          { key: "clusterHitCount", header: "Cluster Hits", value: (r) => r.clusterHitCount },
          { key: "estFeeRevenueUsd", header: "Est Fee Revenue", value: (r) => r.estFeeRevenueUsd },
          { key: "disbursedPayoutsUsd", header: "Disbursed Payouts", value: (r) => r.disbursedPayoutsUsd },
          { key: "pendingPayoutsUsd", header: "Pending Payouts", value: (r) => r.pendingPayoutsUsd },
          { key: "netContributionUsd", header: "Net Contribution", value: (r) => r.netContributionUsd },
        ],
        `risk-account-label-analysis-accounts-${lens}-${range}-${Date.now()}.csv`,
      );
    }
    toast({
      title: "Export complete",
      description: `Exported ${csvRows.length} ${mode} rows (${lens}).`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Account Label Analysis"
        description="Behavioral risk tag breakdown (VIP, scalper, EA, martingale, cluster) and reconciled acquisition-channel analysis with zero double-counting."
        icon={Activity}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-md border bg-muted/30 p-0.5">
              <Button
                size="sm"
                variant={lens === "behavioral" ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => {
                  setLens("behavioral");
                  setExpanded(new Set(["cluster-copy", "martingale-grid"]));
                }}
              >
                Behavioral Tags
              </Button>
              <Button
                size="sm"
                variant={lens === "acquisition" ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => {
                  setLens("acquisition");
                  setExpanded(new Set(["paid", "giveaway"]));
                }}
              >
                Acquisition Labels
              </Button>
            </div>
            <Select
              value={range}
              onValueChange={(v) => setRange(v as AnalysisDateRange)}
            >
              <SelectTrigger
                className="h-8 w-[125px] text-xs"
                aria-label="Date range"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DATE_RANGES.map((r) => (
                  <SelectItem key={r.value} value={r.value}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={openPolicyDialog}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Guardrails
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1 text-xs"
              onClick={() => handleExportCsv("summary")}
            >
              <Download className="h-3.5 w-3.5" />
              Summary CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1 text-xs"
              onClick={() => handleExportCsv("accounts")}
            >
              <Download className="h-3.5 w-3.5" />
              Accounts CSV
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
        }
      />

      <PageContent className="space-y-4">
        {!canConfigure ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Read-only mode: <span className="font-mono">risk.configure</span>{" "}
              permission is required to re-tag accounts or update analysis
              guardrails.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Active Tags"
            value={report.totalLabels}
            deltaLabel={`${report.criticalTagCount} critical · ${report.watchTagCount} watch`}
            icon={Tags}
            tone={report.criticalTagCount > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Total Accounts"
            value={report.totalAccounts}
            deltaLabel={`${report.totalFunded} funded · ${overrideCount} manual tag(s)`}
            icon={Users}
            tone="default"
          />
          <MetricCard
            label="Pass / Fail Rate"
            value={`${report.overallPassRatePct}%`}
            deltaLabel={`Fail ${report.overallFailRatePct}% · target ≥ ${analysisOps.policy.minPassRateTargetPct}%`}
            icon={CheckCircle2}
            tone={
              report.overallPassRatePct >=
              analysisOps.policy.minPassRateTargetPct
                ? "positive"
                : "warning"
            }
          />
          <MetricCard
            label="Disbursed Payouts"
            value={formatCurrency(report.totalDisbursedPayoutsUsd, currency)}
            deltaLabel={`PR ${report.overallPayoutRatioPct}% · Pend ${formatCompact(report.totalPendingPayoutsUsd)}`}
            icon={Wallet}
            tone={
              report.overallPayoutRatioPct >
              analysisOps.policy.maxPayoutRatioCapPct
                ? "negative"
                : "warning"
            }
          />
          <MetricCard
            label="Est. Fee Revenue"
            value={formatCurrency(report.totalRevenueUsd, currency)}
            deltaLabel={`Margin ${report.overallMarginPct}% · Top risk: ${report.highestRiskTag?.shortLabel ?? "—"}`}
            icon={TrendingUp}
            tone={report.overallMarginPct >= 30 ? "positive" : "warning"}
          />
        </div>

        {/* Interactive Chart + Connected Desks Panel */}
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="rounded-lg border bg-card p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {lens === "behavioral"
                    ? "Behavioral Risk Tag Comparison"
                    : "Acquisition Label Comparison"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {chartMetric === "payouts"
                    ? "Disbursed payouts attributed once per payout (accountId → funded → remaining)."
                    : chartMetric === "pass_rate"
                      ? "Funded & passed share of accounts in each tag (strictly ≤ 100%)."
                      : "Breached & blocked share of accounts in each tag."}
                </p>
              </div>
              <div className="flex items-center rounded-md border bg-muted/30 p-0.5">
                <Button
                  size="sm"
                  variant={chartMetric === "payouts" ? "default" : "ghost"}
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setChartMetric("payouts")}
                >
                  Payouts $
                </Button>
                <Button
                  size="sm"
                  variant={chartMetric === "pass_rate" ? "default" : "ghost"}
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setChartMetric("pass_rate")}
                >
                  Pass %
                </Button>
                <Button
                  size="sm"
                  variant={chartMetric === "breach_rate" ? "default" : "ghost"}
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setChartMetric("breach_rate")}
                >
                  Breach %
                </Button>
              </div>
            </div>
            <BarSeries
              data={chartData}
              xKey="tag"
              yKey="value"
              color="var(--brand-primary)"
              height={200}
              formatValue={(v) =>
                chartMetric === "payouts"
                  ? formatCurrency(v, currency)
                  : `${v}%`
              }
              label={`Cohort comparison by ${chartMetric}`}
            />
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-4">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Tag Health & Reconciliation
                </p>
                <p className="text-xs text-muted-foreground">
                  {lens === "acquisition"
                    ? "Synced 1-to-1 with Label vs Payouts overrides."
                    : "Derived from live positions, breaches, AML & clusters."}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-rose-700 dark:text-rose-400">
                    {report.criticalTagCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Critical</p>
                </div>
                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-amber-700 dark:text-amber-400">
                    {report.watchTagCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Watch</p>
                </div>
                <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {Math.max(
                      0,
                      report.totalLabels -
                        report.criticalTagCount -
                        report.watchTagCount,
                    )}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Healthy</p>
                </div>
              </div>

              <div className="space-y-1.5 rounded-md border bg-muted/20 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Excluded (rej/fail)</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {report.excludedPayoutsCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Manual overrides</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {overrideCount}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5 border-t pt-3">
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Connected Desks
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-label-vs-payouts")}
                >
                  Label vs Payouts <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("execution-forensics")}
                >
                  Execution Forensics <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("trader-risk-scoring")}
                >
                  Risk Scoring <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("sim-to-live-desk")}
                >
                  Sim-to-Live <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-group-vs-payouts")}
                >
                  Group vs Payouts <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-coupon-vs-payouts")}
                >
                  Coupon vs Payouts <ArrowUpRight className="h-3 w-3" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Filter & Expand Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-2.5">
          <div className="relative w-full md:w-64">
            <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search account, login, ${term("trader").toLowerCase()}…`}
              className="h-8 ps-8 text-xs"
              aria-label="Search accounts"
            />
          </div>

          <Select value={phaseFilter} onValueChange={setPhaseFilter}>
            <SelectTrigger
              className="h-8 w-[135px] text-xs"
              aria-label="Filter by phase"
            >
              <SelectValue placeholder="Phase" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All phases</SelectItem>
              <SelectItem value="phase-1">Phase 1</SelectItem>
              <SelectItem value="phase-2">Phase 2</SelectItem>
              <SelectItem value="funded">Funded</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={healthFilter}
            onValueChange={(v) => setHealthFilter(v as "all" | TagHealth)}
          >
            <SelectTrigger
              className="h-8 w-[130px] text-xs"
              aria-label="Filter by health"
            >
              <SelectValue placeholder="Health" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All health</SelectItem>
              <SelectItem value="critical">Critical</SelectItem>
              <SelectItem value="watch">Watch</SelectItem>
              <SelectItem value="healthy">Healthy</SelectItem>
            </SelectContent>
          </Select>

          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-xs"
            onClick={() =>
              setExpanded(new Set(filteredGroups.map((g) => g.key)))
            }
          >
            Expand all
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-xs"
            onClick={() => setExpanded(new Set())}
          >
            Collapse all
          </Button>

          {hasActiveFilters ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 px-2 text-xs"
              onClick={() => {
                setSearch("");
                setPhaseFilter("all");
                setHealthFilter("all");
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </Button>
          ) : null}

          <span className="ms-auto text-xs text-muted-foreground">
            {filteredGroups.reduce((s, g) => s + g.accounts.length, 0)} of{" "}
            {report.totalAccounts} accounts across {filteredGroups.length} tags
          </span>
        </div>

        {/* Grouped Expandable Tag Table */}
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="h-9 w-10 px-3" />
                <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">
                  {lens === "behavioral" ? "Behavioral Tag" : "Acquisition Label"}
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  Accounts
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  Pass / Fail %
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  Signals
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  Est. Revenue
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  Disbursed / Pend
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  PR / Margin
                </TableHead>
                <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">
                  Health
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredGroups.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="px-3 py-8 text-center text-sm text-muted-foreground"
                  >
                    No accounts match your filters for this lens.
                  </TableCell>
                </TableRow>
              ) : (
                filteredGroups.map((g) => (
                  <TagCohortRow
                    key={g.key}
                    group={g}
                    isOpen={effectiveExpanded.has(g.key)}
                    onToggle={() => toggleGroup(g.key)}
                    currency={currency}
                    traderLabel={term("trader")}
                    canConfigure={canConfigure}
                    onNavigateTrader={(id) => navigate("trader-detail", { id })}
                    onRetag={openRetagDialog}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <p className="text-xs text-muted-foreground">
          Disbursed payouts attribute strictly once per payout (direct{" "}
          <span className="font-mono">accountId</span>, then funded accounts,
          then remaining accounts). Pass and fail rates derive solely from
          account lifecycle status so rates remain bounded at 100%.
        </p>
      </PageContent>

      {/* Dialog 1: Re-Tag Account (Behavioral or Acquisition) */}
      <Dialog
        open={!!retagTarget}
        onOpenChange={(open) => {
          if (!open) {
            setRetagTarget(null);
            setRetagError(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {lens === "behavioral"
                ? "Override Behavioral Risk Tag"
                : "Re-Label Acquisition Channel"}
            </DialogTitle>
            <DialogDescription>
              {retagTarget
                ? `Account ${retagTarget.account.login} (${retagTarget.account.traderName}). ${
                    lens === "acquisition"
                      ? "Changes sync live with Label vs Payouts."
                      : "Stored with an immutable risk audit trail."
                  }`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="retag-select" className="text-xs">
                {lens === "behavioral" ? "Behavioral Tag" : "Acquisition Label"}
              </Label>
              <Select value={retagValue} onValueChange={setRetagValue}>
                <SelectTrigger id="retag-select" className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {lens === "behavioral"
                    ? BEHAVIORAL_TAG_ORDER.map((k) => (
                        <SelectItem key={k} value={k}>
                          {BEHAVIORAL_TAG_META[k].label}
                        </SelectItem>
                      ))
                    : ACCOUNT_LABEL_ORDER.map((k) => (
                        <SelectItem key={k} value={k}>
                          {ACCOUNT_LABEL_META[k].label}
                        </SelectItem>
                      ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="retag-reason" className="text-xs">
                Mandatory Audit Rationale (min 8 chars)
              </Label>
              <Textarea
                id="retag-reason"
                value={retagReason}
                onChange={(e) => {
                  setRetagReason(e.target.value);
                  if (retagError) setRetagError(null);
                }}
                placeholder="Document trade pattern, EA fingerprint, or desk approval…"
                className="min-h-[84px] text-xs"
              />
              {retagError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {retagError}
                </p>
              ) : null}
            </div>
          </div>

          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div>
              {retagTarget?.isOverridden ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-xs text-rose-600 hover:text-rose-700"
                  disabled={!canConfigure}
                  onClick={handleClearRetag}
                >
                  Clear Override
                </Button>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRetagTarget(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!canConfigure}
                onClick={handleSaveRetag}
              >
                Save Tag
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Guardrails Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Label Analysis Guardrails</DialogTitle>
            <DialogDescription>
              Configure fee modeling and target risk/pass-rate thresholds.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="la-fee-rate" className="text-xs">
                Base Fee Rate (% of balance)
              </Label>
              <Input
                id="la-fee-rate"
                type="number"
                step="0.05"
                min="0.1"
                max="5"
                disabled={!canConfigure}
                value={draftPolicy.baseFeeRatePct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    baseFeeRatePct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
              <p className="text-[10px] text-muted-foreground">
                Default {DEFAULT_LABEL_ANALYSIS_POLICY.baseFeeRatePct}% ($600
                per $100k account).
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="la-pr-cap" className="text-xs">
                Max Payout Ratio Cap (%)
              </Label>
              <Input
                id="la-pr-cap"
                type="number"
                step="1"
                min="10"
                max="150"
                disabled={!canConfigure}
                value={draftPolicy.maxPayoutRatioCapPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    maxPayoutRatioCapPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="la-breach-warn" className="text-xs">
                Breach / Fail Rate Warning (%)
              </Label>
              <Input
                id="la-breach-warn"
                type="number"
                step="1"
                min="10"
                max="95"
                disabled={!canConfigure}
                value={draftPolicy.maxBreachRateWarnPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    maxBreachRateWarnPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="la-pass-target" className="text-xs">
                Minimum Pass Rate Target (%)
              </Label>
              <Input
                id="la-pass-target"
                type="number"
                step="1"
                min="5"
                max="95"
                disabled={!canConfigure}
                value={draftPolicy.minPassRateTargetPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    minPassRateTargetPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            {policyError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {policyError}
              </p>
            ) : null}
          </div>

          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canConfigure}
              onClick={handleResetPolicy}
            >
              Reset Defaults
            </Button>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPolicyOpen(false)}
              >
                Close
              </Button>
              <Button
                size="sm"
                disabled={!canConfigure}
                onClick={handleSavePolicy}
              >
                Save Guardrails
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

function TagCohortRow({
  group,
  isOpen,
  onToggle,
  currency,
  traderLabel,
  canConfigure,
  onNavigateTrader,
  onRetag,
}: {
  group: LabelAnalysisCohortRow;
  isOpen: boolean;
  onToggle: () => void;
  currency: string;
  traderLabel: string;
  canConfigure: boolean;
  onNavigateTrader: (id: string) => void;
  onRetag: (item: AnalyzedAccountRow) => void;
}) {
  const routing = routingLabel(group.recommendedRouting);
  const hm = healthMeta(group.health);

  return (
    <>
      <TableRow className="cursor-pointer hover:bg-muted/30" onClick={onToggle}>
        <TableCell className="px-3 py-2.5">
          <button
            type="button"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-muted"
            aria-label={isOpen ? "Collapse tag group" : "Expand tag group"}
            aria-expanded={isOpen}
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          >
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        </TableCell>
        <TableCell className="px-3 py-2.5">
          <div className="flex flex-col items-start gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-foreground">
                {group.label}
              </span>
              <StatusBadge tone={routing.tone}>{routing.label}</StatusBadge>
            </div>
            <span className="max-w-[290px] text-[11px] text-muted-foreground">
              {group.description}
            </span>
          </div>
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end tabular-nums">
          <div className="flex flex-col items-end">
            <span className="text-xs font-semibold">{group.total}</span>
            <span className="text-[10px] text-muted-foreground">
              {group.active} act · {group.funded} fnd
            </span>
          </div>
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end tabular-nums">
          <div className="flex flex-col items-end">
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {group.passRatePct}%
            </span>
            <span className="text-[10px] text-rose-700 dark:text-rose-400">
              {group.failRatePct}% fail
            </span>
          </div>
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end tabular-nums">
          <div className="flex flex-col items-end text-[10px] text-muted-foreground">
            <span className="text-xs font-medium text-foreground">
              WR {group.avgWinRatePct}%
            </span>
            <span>
              {group.openBreachCount} br · {group.clusterHitCount} cl
            </span>
          </div>
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end font-mono text-xs font-medium tabular-nums">
          {formatCurrency(group.revenueUsd, currency)}
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end font-mono tabular-nums">
          <div className="flex flex-col items-end">
            <span className="text-xs font-semibold">
              {formatCurrency(group.disbursedPayoutsUsd, currency)}
            </span>
            {group.pendingPayoutsUsd > 0 ? (
              <span className="text-[10px] text-amber-700 dark:text-amber-400">
                +{formatCompact(group.pendingPayoutsUsd)} pend
              </span>
            ) : null}
          </div>
        </TableCell>
        <TableCell className="px-3 py-2.5 text-end tabular-nums">
          <div className="flex flex-col items-end gap-0.5">
            <Badge
              variant="outline"
              className={cn(
                "font-mono text-[10px]",
                group.profitMarginPct >= 50
                  ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                  : group.profitMarginPct >= 20
                    ? "border-amber-500/40 text-amber-700 dark:text-amber-400"
                    : "border-rose-500/40 text-rose-700 dark:text-rose-400",
              )}
            >
              M {group.profitMarginPct}%
            </Badge>
            <span className="text-[10px] text-muted-foreground">
              PR {group.payoutRatioPct}%
            </span>
          </div>
        </TableCell>
        <TableCell className="px-3 py-2.5">
          <div className="flex flex-col items-start gap-0.5">
            <StatusBadge tone={hm.tone}>{hm.label}</StatusBadge>
            <span className="max-w-[140px] truncate text-[10px] text-muted-foreground">
              {group.healthNote}
            </span>
          </div>
        </TableCell>
      </TableRow>

      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={9} className="bg-muted/10 p-0">
          <Collapsible open={isOpen}>
            <CollapsibleContent>
              <div className="px-4 py-3">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="h-8 px-2.5 text-[10px] uppercase tracking-wide">
                        Login / ID
                      </TableHead>
                      <TableHead className="h-8 px-2.5 text-[10px] uppercase tracking-wide">
                        {traderLabel}
                      </TableHead>
                      <TableHead className="h-8 px-2.5 text-[10px] uppercase tracking-wide">
                        Phase / Status
                      </TableHead>
                      <TableHead className="h-8 px-2.5 text-end text-[10px] uppercase tracking-wide">
                        Balance / Eq Δ%
                      </TableHead>
                      <TableHead className="h-8 px-2.5 text-end text-[10px] uppercase tracking-wide">
                        WR / Pos
                      </TableHead>
                      <TableHead className="h-8 px-2.5 text-end text-[10px] uppercase tracking-wide">
                        Fee / Disbursed
                      </TableHead>
                      <TableHead className="h-8 px-2.5 text-[10px] uppercase tracking-wide">
                        Flags
                      </TableHead>
                      <TableHead className="h-8 px-2.5 text-end text-[10px] uppercase tracking-wide">
                        Action
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.accounts.slice(0, 30).map((item) => (
                      <TableRow key={item.account.id} className="hover:bg-muted/30">
                        <TableCell className="px-2.5 py-2 font-mono text-[11px]">
                          <div className="font-medium">{item.account.login}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {item.account.id}
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-2">
                          <button
                            type="button"
                            onClick={() => onNavigateTrader(item.account.traderId)}
                            className="text-start text-xs font-medium text-foreground hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                          >
                            {item.account.traderName}
                          </button>
                          <div className="text-[10px] text-muted-foreground">
                            {item.traderEmail}
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-2">
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge variant="outline" className="text-[10px]">
                              {item.account.phase}
                            </Badge>
                            <StatusBadge
                              tone={
                                item.account.status === "breached" ||
                                item.account.status === "blocked"
                                  ? "danger"
                                  : item.account.status === "active"
                                    ? "success"
                                    : "muted"
                              }
                            >
                              {item.account.status}
                            </StatusBadge>
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-2 text-end font-mono text-[11px] tabular-nums">
                          <div>
                            {formatCurrency(
                              item.account.balance,
                              item.account.currency || currency,
                            )}
                          </div>
                          <div
                            className={cn(
                              "text-[10px]",
                              item.equityDeltaPct < 0
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600 dark:text-emerald-400",
                            )}
                          >
                            {item.equityDeltaPct >= 0 ? "+" : ""}
                            {item.equityDeltaPct}%
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-2 text-end font-mono text-[11px] tabular-nums">
                          <div>{item.traderWinRatePct}%</div>
                          <div className="text-[10px] text-muted-foreground">
                            {item.openPositionsCount} pos
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-2 text-end font-mono text-[11px] tabular-nums">
                          <div className="text-muted-foreground">
                            {formatCompact(item.estimatedFeeRevenueUsd)}
                          </div>
                          <div className="font-semibold text-foreground">
                            {formatCurrency(item.disbursedPayoutsUsd, currency)}
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-2">
                          <div className="flex flex-wrap items-center gap-1">
                            {item.isOverridden ? (
                              <StatusBadge tone="info">Manual</StatusBadge>
                            ) : null}
                            {item.amlHoldActive ? (
                              <StatusBadge tone="danger">AML</StatusBadge>
                            ) : null}
                            {item.openBreachCount > 0 ? (
                              <StatusBadge tone="warning">
                                {item.openBreachCount} br
                              </StatusBadge>
                            ) : null}
                            {item.clusterHitCount > 0 ? (
                              <StatusBadge tone="warning">
                                {item.clusterHitCount} cl
                              </StatusBadge>
                            ) : null}
                            {!item.isOverridden &&
                            !item.amlHoldActive &&
                            item.openBreachCount === 0 &&
                            item.clusterHitCount === 0 ? (
                              <span className="text-[10px] text-muted-foreground">
                                —
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-2 text-end">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            disabled={!canConfigure}
                            onClick={() => onRetag(item)}
                          >
                            <Tag className="h-3 w-3" />
                            Re-Tag
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {group.accounts.length > 30 ? (
                      <TableRow className="hover:bg-transparent">
                        <TableCell
                          colSpan={8}
                          className="px-3 py-2 text-center text-xs text-muted-foreground"
                        >
                          +{group.accounts.length - 30} more accounts (export
                          Accounts CSV for full list).
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </TableCell>
      </TableRow>
    </>
  );
}
