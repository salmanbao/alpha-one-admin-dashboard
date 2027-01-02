"use client";

/**
 * Risk — Group vs Payouts (Broker Server Group & Program Cohort Profitability Desk).
 *
 * Dual-lens economics view grouping real trading accounts by MT5/MT4/DXTrade
 * server group path or program cohort. Attributes every payout to accounts
 * (direct `accountId` -> funded accounts -> remaining accounts) so zero
 * funded-trader payouts are lost, tracks pending liabilities separately,
 * evaluates guardrail health, and provides audited group governance actions.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  Eye,
  Layers,
  Lock,
  RotateCcw,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  TrendingUp,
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
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantChallenges,
  getTenantPayouts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import { cn } from "@/lib/utils";
import { effectiveBreachStatus, useBreachVersion } from "../breach-store";
import {
  DEFAULT_GROUP_ECONOMICS_POLICY,
  GROUP_GOVERNANCE_META,
  GROUP_GOVERNANCE_ORDER,
  buildGroupVsPayoutsCsvRows,
  computeGroupVsPayoutsReport,
  filterAndSortGroupRows,
  validateGroupActionRationale,
  validateGroupPolicy,
  type GroupDateRange,
  type GroupEconomicsPolicy,
  type GroupGovernanceTag,
  type GroupHealth,
  type GroupPayoutsRow,
  type GroupSortKey,
  type GroupingLens,
} from "../risk-group-payouts-logic";
import {
  clearGroupGovernanceAction,
  resetGroupEconomicsPolicy,
  setGroupGovernanceAction,
  updateGroupEconomicsPolicy,
  useRiskGroupPayoutsOpsState,
} from "../risk-group-payouts-ops-store";

const DATE_RANGES: Array<{ value: GroupDateRange; label: string }> = [
  { value: "all", label: "All time" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "ytd", label: "Year to date" },
];

function healthMeta(health: GroupHealth): {
  label: string;
  tone: "success" | "warning" | "danger";
} {
  switch (health) {
    case "breached":
      return { label: "Breached", tone: "danger" };
    case "watch":
      return { label: "Watch", tone: "warning" };
    case "healthy":
    default:
      return { label: "Healthy", tone: "success" };
  }
}

export function RiskGroupVsPayoutsPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const breachVersion = useBreachVersion();
  const ops = useRiskGroupPayoutsOpsState();

  // Controls
  const [lens, setLens] = useState<GroupingLens>("server_group");
  const [range, setRange] = useState<GroupDateRange>("all");
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [healthFilter, setHealthFilter] = useState<"all" | GroupHealth>("all");
  const [sortKey, setSortKey] = useState<GroupSortKey>("payouts");

  // Dialogs
  const [inspectKey, setInspectKey] = useState<string | null>(null);

  const [controlTarget, setControlTarget] = useState<GroupPayoutsRow | null>(
    null,
  );
  const [controlTag, setControlTag] =
    useState<GroupGovernanceTag>("route_a_book");
  const [controlReason, setControlReason] = useState("");
  const [controlError, setControlError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<GroupEconomicsPolicy>(
    ops.policy,
  );
  const [policyError, setPolicyError] = useState<string | null>(null);

  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const challenges = useMemo(() => getTenantChallenges(tid), [tid]);
  const payouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const breaches = useMemo(() => {
    void breachVersion;
    return getTenantBreaches(tid).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
  }, [tid, breachVersion]);

  const report = useMemo(
    () =>
      computeGroupVsPayoutsReport({
        accounts,
        challenges,
        payouts,
        traders,
        breaches,
        lens,
        range,
        policy: ops.policy,
        actionsByGroupKey: ops.actionsByGroupKey,
      }),
    [accounts, challenges, payouts, traders, breaches, lens, range, ops.policy, ops.actionsByGroupKey],
  );

  const inspectRow = useMemo(
    () => report.rows.find((r) => r.key === inspectKey) ?? null,
    [report.rows, inspectKey],
  );

  const platforms = useMemo(() => {
    const set = new Set<string>();
    for (const r of report.rows) set.add(r.platform);
    return Array.from(set).sort();
  }, [report.rows]);

  const filteredRows = useMemo(
    () =>
      filterAndSortGroupRows(report.rows, {
        search,
        platform: platformFilter,
        health: healthFilter,
        sortKey,
      }),
    [report.rows, search, platformFilter, healthFilter, sortKey],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    platformFilter !== "all" ||
    healthFilter !== "all" ||
    sortKey !== "payouts";

  // Totals for footer (reflects filtered subset).
  const footerTotals = useMemo(() => {
    const accountsCount = filteredRows.reduce((s, r) => s + r.accountCount, 0);
    const fundedCount = filteredRows.reduce((s, r) => s + r.fundedCount, 0);
    const revenue = filteredRows.reduce(
      (s, r) => s + r.estimatedFeeRevenueUsd,
      0,
    );
    const disbursed = filteredRows.reduce(
      (s, r) => s + r.disbursedPayoutsUsd,
      0,
    );
    const pending = filteredRows.reduce((s, r) => s + r.pendingPayoutsUsd, 0);
    const net = revenue - disbursed;
    const pr = revenue > 0 ? Math.round((disbursed / revenue) * 1000) / 10 : 0;
    const margin = revenue > 0 ? Math.round((net / revenue) * 1000) / 10 : 0;
    const avgMargin =
      filteredRows.length > 0
        ? Math.round(
            (filteredRows.reduce((s, r) => s + r.profitMarginPct, 0) /
              filteredRows.length) *
              10,
          ) / 10
        : 0;
    return {
      accountsCount,
      fundedCount,
      revenue,
      disbursed,
      pending,
      net,
      pr,
      margin,
      avgMargin,
    };
  }, [filteredRows]);

  const chartData = useMemo(
    () =>
      report.rows.slice(0, 8).map((r) => ({
        group: r.groupName
          .replace("Instant / Funded Program", "Instant")
          .replace("2-Step Verification", "2-Step P2")
          .replace("2-Step Evaluation", "2-Step P1"),
        payouts: r.disbursedPayoutsUsd,
      })),
    [report.rows],
  );

  const openControlDialog = (row: GroupPayoutsRow) => {
    setControlTarget(row);
    setControlTag(row.governanceAction?.tag ?? "route_a_book");
    setControlReason(row.governanceAction?.reason ?? "");
    setControlError(null);
  };

  const handleSaveControl = () => {
    if (!controlTarget) return;
    const err = validateGroupActionRationale(controlReason);
    if (err) {
      setControlError(err);
      return;
    }
    setGroupGovernanceAction(
      controlTarget.key,
      controlTarget.groupName,
      controlTag,
      controlReason,
      actorLabel,
    );
    toast({
      title: "Group control recorded",
      description: `${GROUP_GOVERNANCE_META[controlTag].label} applied to ${controlTarget.groupName}.`,
    });
    setControlTarget(null);
    setControlReason("");
    setControlError(null);
  };

  const handleClearControl = () => {
    if (!controlTarget) return;
    clearGroupGovernanceAction(
      controlTarget.key,
      controlTarget.groupName,
      actorLabel,
    );
    toast({
      title: "Group control cleared",
      description: `Removed override on ${controlTarget.groupName}.`,
    });
    setControlTarget(null);
    setControlReason("");
    setControlError(null);
  };

  const openPolicyDialog = () => {
    setDraftPolicy({ ...ops.policy });
    setPolicyError(null);
    setPolicyOpen(true);
  };

  const handleSavePolicy = () => {
    const err = validateGroupPolicy(draftPolicy);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateGroupEconomicsPolicy(draftPolicy, actorLabel);
    toast({
      title: "Guardrails updated",
      description: "Group health thresholds and fee rate recalculated.",
    });
    setPolicyOpen(false);
    setPolicyError(null);
  };

  const handleResetPolicy = () => {
    const next = resetGroupEconomicsPolicy(actorLabel);
    setDraftPolicy({ ...next });
    setPolicyError(null);
    toast({
      title: "Guardrails reset",
      description: "Restored default group economics policy.",
    });
  };

  const handleExportCsv = () => {
    const rows = buildGroupVsPayoutsCsvRows(filteredRows);
    exportToCsv(
      rows,
      [
        { key: "groupKey", header: "Group Key", value: (r) => r.groupKey },
        { key: "groupName", header: "Group Name", value: (r) => r.groupName },
        { key: "serverGroupPath", header: "Server Group Path", value: (r) => r.serverGroupPath },
        { key: "platform", header: "Platform", value: (r) => r.platform },
        { key: "phase", header: "Phase", value: (r) => r.phase },
        { key: "accountSizeTierUsd", header: "Size Tier", value: (r) => r.accountSizeTierUsd },
        { key: "accounts", header: "Accounts", value: (r) => r.accounts },
        { key: "fundedAccounts", header: "Funded Accounts", value: (r) => r.fundedAccounts },
        { key: "breachedAccounts", header: "Breached Accounts", value: (r) => r.breachedAccounts },
        { key: "breachRatePct", header: "Breach Rate %", value: (r) => r.breachRatePct },
        { key: "estFeeRevenueUsd", header: "Est Fee Revenue", value: (r) => r.estFeeRevenueUsd },
        { key: "disbursedPayoutsUsd", header: `Disbursed ${plural(term("payout"))}`, value: (r) => r.disbursedPayoutsUsd },
        { key: "pendingPayoutsUsd", header: `Pending ${plural(term("payout"))}`, value: (r) => r.pendingPayoutsUsd },
        { key: "payoutSharePct", header: "Payout Share %", value: (r) => r.payoutSharePct },
        { key: "payoutCount", header: "Payout Count", value: (r) => r.payoutCount },
        { key: "avgPayoutUsd", header: "Avg Payout", value: (r) => r.avgPayoutUsd },
        { key: "excludedPayoutsCount", header: "Excluded (Rej/Fail)", value: (r) => r.excludedPayoutsCount },
        { key: "netContributionUsd", header: "Net Contribution", value: (r) => r.netContributionUsd },
        { key: "payoutRatioPct", header: "Payout Ratio %", value: (r) => r.payoutRatioPct },
        { key: "profitMarginPct", header: "Profit Margin %", value: (r) => r.profitMarginPct },
        { key: "health", header: "Health", value: (r) => r.health },
        { key: "healthNote", header: "Health Note", value: (r) => r.healthNote },
        { key: "governanceAction", header: "Governance Control", value: (r) => r.governanceAction },
        { key: "governanceReason", header: "Control Rationale", value: (r) => r.governanceReason },
      ],
      `risk-group-vs-payouts-${lens}-${range}-${Date.now()}.csv`,
    );
    toast({
      title: "Export complete",
      description: `Exported ${filteredRows.length} group rows to CSV.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Group vs Payouts"
        description={`Broker server group and program cohort profitability — attributes every funded ${term("payout").toLowerCase()} directly to its real platform group with guardrail health and governance controls.`}
        icon={Layers}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-md border bg-muted/30 p-0.5">
              <Button
                size="sm"
                variant={lens === "server_group" ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => {
                  setLens("server_group");
                  setPlatformFilter("all");
                }}
              >
                Server Groups
              </Button>
              <Button
                size="sm"
                variant={lens === "program_cohort" ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => {
                  setLens("program_cohort");
                  setPlatformFilter("all");
                }}
              >
                Program Cohorts
              </Button>
            </div>
            <Select
              value={range}
              onValueChange={(v) => setRange(v as GroupDateRange)}
            >
              <SelectTrigger
                className="h-8 w-[130px] text-xs"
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
              className="h-8 gap-1.5 text-xs"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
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
              permission is required to apply group governance controls or
              update guardrail thresholds.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Active Groups"
            value={report.totalGroups}
            deltaLabel={`${report.breachedGroupCount} breached · ${report.watchGroupCount} watch`}
            icon={Server}
            tone={report.breachedGroupCount > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Est. Fee Revenue"
            value={formatCurrency(report.totalRevenueUsd, currency)}
            deltaLabel={`${report.totalAccounts} accounts · ${ops.policy.baseFeeRatePct}% rate`}
            icon={Wallet}
            tone="positive"
          />
          <MetricCard
            label="Disbursed Payouts"
            value={formatCurrency(report.totalDisbursedPayoutsUsd, currency)}
            deltaLabel={`PR ${report.overallPayoutRatioPct}% · Pend ${formatCompact(report.totalPendingPayoutsUsd)}`}
            icon={Wallet}
            tone={
              report.overallPayoutRatioPct > ops.policy.maxPayoutRatioCapPct
                ? "negative"
                : "warning"
            }
          />
          <MetricCard
            label="Net Contribution"
            value={`${report.netContributionUsd >= 0 ? "+" : ""}${formatCurrency(report.netContributionUsd, currency)}`}
            deltaLabel={`Margin ${report.overallMarginPct}% · avg ${report.avgGroupMarginPct}%`}
            icon={TrendingUp}
            tone={report.netContributionUsd >= 0 ? "positive" : "negative"}
          />
          <MetricCard
            label="Highest Bleed Group"
            value={
              report.worstBleedGroup
                ? report.worstBleedGroup.groupName
                : "None"
            }
            deltaLabel={
              report.worstBleedGroup
                ? `PR ${report.worstBleedGroup.payoutRatioPct}% · ${formatCompact(report.worstBleedGroup.disbursedPayoutsUsd)}`
                : "No disbursed payouts"
            }
            icon={AlertTriangle}
            tone={
              report.worstBleedGroup?.health === "breached"
                ? "negative"
                : "default"
            }
          />
        </div>

        {/* Chart + Cohort Health & Connected Desks */}
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="rounded-lg border bg-card p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Top 8 {lens === "server_group" ? "Server Groups" : "Program Cohorts"} — Disbursed Payouts
                </p>
                <p className="text-xs text-muted-foreground">
                  Account-first attribution ensures funded-trader payouts are
                  never dropped.
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                {report.excludedPayoutsCount} rej/fail excl.
              </Badge>
            </div>
            <BarSeries
              data={chartData}
              xKey="group"
              yKey="payouts"
              color="var(--brand-primary)"
              height={200}
              formatValue={(v) => formatCurrency(v, currency)}
              label={`Disbursed payouts across top ${chartData.length} groups`}
            />
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-4">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Cohort Reconciliation & Health
                </p>
                <p className="text-xs text-muted-foreground">
                  Guardrail status across {report.totalGroups} active cohorts.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-rose-700 dark:text-rose-400">
                    {report.breachedGroupCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Breached</p>
                </div>
                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-amber-700 dark:text-amber-400">
                    {report.watchGroupCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Watch</p>
                </div>
                <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {Math.max(
                      0,
                      report.totalGroups -
                        report.breachedGroupCount -
                        report.watchGroupCount,
                    )}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Healthy</p>
                </div>
              </div>

              <div className="space-y-1.5 rounded-md border bg-muted/20 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Unattributed payouts</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatCurrency(report.unattributedPayoutsUsd, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Excluded (rej/fail)</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {report.excludedPayoutsCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Pending liability</span>
                  <span className="font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    {formatCurrency(report.totalPendingPayoutsUsd, currency)}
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
                  onClick={() => navigate("server-catalog")}
                >
                  Server Catalog <ArrowUpRight className="h-3 w-3" />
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
                  onClick={() => navigate("risk-label-vs-payouts")}
                >
                  Label vs Payouts <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-highest-earners")}
                >
                  Highest Earners <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-coupon-vs-payouts")}
                >
                  Coupon vs Payouts <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-statistics")}
                >
                  Risk Statistics <ArrowUpRight className="h-3 w-3" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Filter & Sort Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-2.5">
          <div className="relative w-full md:w-64">
            <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search group name, path, phase…"
              className="h-8 ps-8 text-xs"
              aria-label="Search groups"
            />
          </div>

          <Select value={platformFilter} onValueChange={setPlatformFilter}>
            <SelectTrigger
              className="h-8 w-[150px] text-xs"
              aria-label="Filter by platform"
            >
              <SelectValue placeholder="Platform" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All platforms</SelectItem>
              {platforms.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={healthFilter}
            onValueChange={(v) => setHealthFilter(v as "all" | GroupHealth)}
          >
            <SelectTrigger
              className="h-8 w-[135px] text-xs"
              aria-label="Filter by health"
            >
              <SelectValue placeholder="Health" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All health</SelectItem>
              <SelectItem value="breached">Breached</SelectItem>
              <SelectItem value="watch">Watch</SelectItem>
              <SelectItem value="healthy">Healthy</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sortKey}
            onValueChange={(v) => setSortKey(v as GroupSortKey)}
          >
            <SelectTrigger
              className="h-8 w-[170px] text-xs"
              aria-label="Sort groups"
            >
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="payouts">Sort: Disbursed payouts</SelectItem>
              <SelectItem value="revenue">Sort: Fee revenue</SelectItem>
              <SelectItem value="payout_ratio">Sort: Payout ratio %</SelectItem>
              <SelectItem value="net_loss">Sort: Net firm loss</SelectItem>
              <SelectItem value="breach_rate">Sort: Breach rate %</SelectItem>
              <SelectItem value="accounts">Sort: Account count</SelectItem>
            </SelectContent>
          </Select>

          {hasActiveFilters ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 px-2 text-xs"
              onClick={() => {
                setSearch("");
                setPlatformFilter("all");
                setHealthFilter("all");
                setSortKey("payouts");
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Reset filters
            </Button>
          ) : null}

          <span className="ms-auto text-xs text-muted-foreground">
            {filteredRows.length} of {report.totalGroups} groups ·{" "}
            {footerTotals.accountsCount} accounts
          </span>
        </div>

        {/* Grouped Economics Table */}
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">
                  Group / Server Path
                </TableHead>
                <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">
                  Platform / Tier
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  Accounts / Breach %
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  Est. Fee Revenue
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  Disbursed / Pending
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  PR / Margin / Net
                </TableHead>
                <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">
                  Health / Control
                </TableHead>
                <TableHead className="h-9 px-3 text-end text-xs uppercase tracking-wide">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="px-3 py-8 text-center text-sm text-muted-foreground"
                  >
                    No groups match your filters. Try expanding the date range
                    or clearing filters.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRows.map((g) => {
                  const hm = healthMeta(g.health);
                  return (
                    <TableRow key={g.key} className="hover:bg-muted/30">
                      <TableCell className="px-3 py-2.5">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs font-semibold text-foreground">
                            {g.groupName}
                          </span>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {g.serverGroupPath}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="px-3 py-2.5">
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant="outline" className="text-[10px]">
                            {g.platform}
                          </Badge>
                          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                            {formatCurrency(g.accountSizeTierUsd, currency)} ·{" "}
                            {g.phaseLabel}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="px-3 py-2.5 text-end tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="text-xs font-medium text-foreground">
                            {g.accountCount} total
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {g.fundedCount} funded ·{" "}
                            <span
                              className={cn(
                                g.breachRatePct >=
                                  ops.policy.maxBreachRateWarnPct &&
                                  "font-semibold text-amber-700 dark:text-amber-400",
                              )}
                            >
                              {g.breachRatePct}% br
                            </span>
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="px-3 py-2.5 text-end font-mono text-xs font-medium tabular-nums">
                        {formatCurrency(g.estimatedFeeRevenueUsd, currency)}
                      </TableCell>

                      <TableCell className="px-3 py-2.5 text-end tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="font-mono text-xs font-semibold text-foreground">
                            {formatCurrency(g.disbursedPayoutsUsd, currency)}
                          </span>
                          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                            <span>
                              {g.payoutSharePct}% · {g.payoutCount} paid
                            </span>
                            {g.pendingPayoutsUsd > 0 ? (
                              <Badge
                                variant="outline"
                                className="border-amber-500/40 px-1 py-0 text-[9px] text-amber-700 dark:text-amber-400"
                              >
                                +{formatCompact(g.pendingPayoutsUsd)} pend
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="px-3 py-2.5 text-end tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className={cn(
                                "font-mono text-[10px]",
                                g.payoutRatioPct >
                                  ops.policy.maxPayoutRatioCapPct
                                  ? "border-rose-500/50 text-rose-700 dark:text-rose-400"
                                  : g.payoutRatioPct >
                                      ops.policy.maxPayoutRatioCapPct * 0.8
                                    ? "border-amber-500/40 text-amber-700 dark:text-amber-400"
                                    : "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
                              )}
                            >
                              PR {g.payoutRatioPct}%
                            </Badge>
                            <span className="text-[10px] text-muted-foreground">
                              M {g.profitMarginPct}%
                            </span>
                          </div>
                          <span
                            className={cn(
                              "font-mono text-[11px] font-semibold",
                              g.netContributionUsd >= 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-rose-700 dark:text-rose-400",
                            )}
                          >
                            {g.netContributionUsd >= 0 ? "+" : ""}
                            {formatCurrency(g.netContributionUsd, currency)}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="px-3 py-2.5">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge tone={hm.tone}>{hm.label}</StatusBadge>
                          {g.governanceAction ? (
                            <StatusBadge
                              tone={
                                GROUP_GOVERNANCE_META[g.governanceAction.tag]
                                  .tone
                              }
                            >
                              {
                                GROUP_GOVERNANCE_META[g.governanceAction.tag]
                                  .shortLabel
                              }
                            </StatusBadge>
                          ) : (
                            <span className="max-w-[150px] truncate text-[10px] text-muted-foreground">
                              {g.healthNote}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="px-3 py-2.5 text-end">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1 px-2 text-[11px]"
                            onClick={() => setInspectKey(g.key)}
                          >
                            <Eye className="h-3 w-3" />
                            Inspect
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            disabled={!canConfigure}
                            onClick={() => openControlDialog(g)}
                          >
                            <ShieldCheck className="h-3 w-3" />
                            Control
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
            <TableFooter>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableCell className="px-3 py-2.5 text-xs font-semibold">
                  Totals ({filteredRows.length} groups)
                </TableCell>
                <TableCell className="px-3 py-2.5 text-xs text-muted-foreground">
                  {lens === "server_group" ? "Server groups" : "Program cohorts"}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-end text-xs font-semibold tabular-nums">
                  {footerTotals.accountsCount} ({footerTotals.fundedCount} funded)
                </TableCell>
                <TableCell className="px-3 py-2.5 text-end font-mono text-xs font-semibold tabular-nums">
                  {formatCurrency(footerTotals.revenue, currency)}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-end font-mono text-xs font-semibold tabular-nums">
                  <div>{formatCurrency(footerTotals.disbursed, currency)}</div>
                  <div className="text-[10px] font-normal text-amber-700 dark:text-amber-400">
                    +{formatCurrency(footerTotals.pending, currency)} pend
                  </div>
                </TableCell>
                <TableCell className="px-3 py-2.5 text-end tabular-nums">
                  <div className="flex flex-col items-end gap-0.5">
                    <Badge
                      variant="outline"
                      className="border-foreground/30 font-mono text-[10px]"
                    >
                      PR {footerTotals.pr}% · M {footerTotals.margin}% (avg{" "}
                      {footerTotals.avgMargin}%)
                    </Badge>
                    <span
                      className={cn(
                        "font-mono text-xs font-semibold",
                        footerTotals.net >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400",
                      )}
                    >
                      {footerTotals.net >= 0 ? "+" : ""}
                      {formatCurrency(footerTotals.net, currency)}
                    </span>
                  </div>
                </TableCell>
                <TableCell colSpan={2} className="px-3 py-2.5 text-end text-[11px] text-muted-foreground">
                  Rej/fail excluded: {report.excludedPayoutsCount}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>

        <p className="text-xs text-muted-foreground">
          Estimated fee revenue models each account tier at{" "}
          {ops.policy.baseFeeRatePct}% (min $35 floor). Payouts attribute to{" "}
          <span className="font-mono">accountId</span> first, then to the{" "}
          {term("trader").toLowerCase()}&apos;s funded accounts, and finally to
          remaining accounts — eliminating silent omission of funded{" "}
          {plural(term("payout")).toLowerCase()}.
        </p>
      </PageContent>

      {/* Dialog 1: Group Member Accounts Inspector */}
      <Dialog
        open={!!inspectRow}
        onOpenChange={(open) => {
          if (!open) setInspectKey(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          {inspectRow ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>{inspectRow.groupName}</span>
                  <StatusBadge tone={healthMeta(inspectRow.health).tone}>
                    {healthMeta(inspectRow.health).label}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription className="font-mono text-xs">
                  {inspectRow.serverGroupPath} · {inspectRow.healthNote}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Est. Fee Revenue
                    </p>
                    <p className="font-mono text-sm font-semibold">
                      {formatCurrency(inspectRow.estimatedFeeRevenueUsd, currency)}
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Disbursed
                    </p>
                    <p className="font-mono text-sm font-semibold">
                      {formatCurrency(inspectRow.disbursedPayoutsUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      +{formatCompact(inspectRow.pendingPayoutsUsd)} pending
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Payout Ratio / Margin
                    </p>
                    <p className="font-mono text-sm font-semibold">
                      {inspectRow.payoutRatioPct}% / {inspectRow.profitMarginPct}%
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Net Contribution
                    </p>
                    <p
                      className={cn(
                        "font-mono text-sm font-semibold",
                        inspectRow.netContributionUsd >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400",
                      )}
                    >
                      {inspectRow.netContributionUsd >= 0 ? "+" : ""}
                      {formatCurrency(inspectRow.netContributionUsd, currency)}
                    </p>
                  </div>
                </div>

                {inspectRow.governanceAction ? (
                  <div className="rounded-md border bg-muted/25 p-2.5 text-xs">
                    <span className="font-semibold">
                      Active Control:{" "}
                      {GROUP_GOVERNANCE_META[inspectRow.governanceAction.tag].label}
                    </span>{" "}
                    by {inspectRow.governanceAction.actor} —{" "}
                    <span className="text-muted-foreground">
                      {inspectRow.governanceAction.reason}
                    </span>
                  </div>
                ) : null}

                <div className="max-h-72 overflow-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="h-8 px-2.5 text-[10px] uppercase">
                          Login
                        </TableHead>
                        <TableHead className="h-8 px-2.5 text-[10px] uppercase">
                          {term("trader")}
                        </TableHead>
                        <TableHead className="h-8 px-2.5 text-[10px] uppercase">
                          Status
                        </TableHead>
                        <TableHead className="h-8 px-2.5 text-end text-[10px] uppercase">
                          Balance
                        </TableHead>
                        <TableHead className="h-8 px-2.5 text-end text-[10px] uppercase">
                          Est. Fee
                        </TableHead>
                        <TableHead className="h-8 px-2.5 text-end text-[10px] uppercase">
                          Disbursed
                        </TableHead>
                        <TableHead className="h-8 px-2.5 text-end text-[10px] uppercase">
                          Net
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {inspectRow.members.map((m) => (
                        <TableRow key={m.account.id}>
                          <TableCell className="px-2.5 py-2 font-mono text-[11px]">
                            {m.account.login}
                          </TableCell>
                          <TableCell className="px-2.5 py-2">
                            <button
                              type="button"
                              onClick={() =>
                                navigate("trader-detail", {
                                  id: m.account.traderId,
                                })
                              }
                              className="text-start text-xs font-medium text-foreground hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                            >
                              {m.account.traderName}
                            </button>
                            <div className="text-[10px] text-muted-foreground">
                              {m.traderEmail}
                            </div>
                          </TableCell>
                          <TableCell className="px-2.5 py-2">
                            <div className="flex items-center gap-1">
                              <StatusBadge
                                tone={
                                  m.account.status === "breached"
                                    ? "danger"
                                    : m.account.status === "active"
                                      ? "success"
                                      : "muted"
                                }
                              >
                                {m.account.status}
                              </StatusBadge>
                              {m.openBreachCount > 0 ? (
                                <Badge
                                  variant="outline"
                                  className="border-rose-500/40 px-1 py-0 text-[9px] text-rose-700 dark:text-rose-400"
                                >
                                  {m.openBreachCount} br
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="px-2.5 py-2 text-end font-mono text-[11px] tabular-nums">
                            {formatCurrency(m.account.balance, currency)}
                          </TableCell>
                          <TableCell className="px-2.5 py-2 text-end font-mono text-[11px] tabular-nums">
                            {formatCurrency(m.estimatedFeeRevenueUsd, currency)}
                          </TableCell>
                          <TableCell className="px-2.5 py-2 text-end font-mono text-[11px] tabular-nums">
                            {formatCurrency(m.disbursedPayoutsUsd, currency)}
                            {m.pendingPayoutsUsd > 0 ? (
                              <div className="text-[9px] text-amber-700 dark:text-amber-400">
                                +{formatCompact(m.pendingPayoutsUsd)} pend
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "px-2.5 py-2 text-end font-mono text-[11px] font-semibold tabular-nums",
                              m.netContributionUsd >= 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-rose-700 dark:text-rose-400",
                            )}
                          >
                            {m.netContributionUsd >= 0 ? "+" : ""}
                            {formatCurrency(m.netContributionUsd, currency)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("server-catalog")}
                >
                  Open Server Catalog
                  <ArrowUpRight className="ms-1 h-3 w-3" />
                </Button>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setInspectKey(null)}
                  >
                    Close
                  </Button>
                  <Button
                    size="sm"
                    disabled={!canConfigure}
                    onClick={() => {
                      const target = inspectRow;
                      setInspectKey(null);
                      openControlDialog(target);
                    }}
                  >
                    Apply Control
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Group Governance Control */}
      <Dialog
        open={!!controlTarget}
        onOpenChange={(open) => {
          if (!open) {
            setControlTarget(null);
            setControlError(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Group Governance Control</DialogTitle>
            <DialogDescription>
              {controlTarget
                ? `Apply an audited routing, pricing, or enrollment control to ${controlTarget.groupName} (${controlTarget.serverGroupPath}).`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="group-control-select" className="text-xs">
                Control Action
              </Label>
              <Select
                value={controlTag}
                onValueChange={(v) => setControlTag(v as GroupGovernanceTag)}
              >
                <SelectTrigger id="group-control-select" className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GROUP_GOVERNANCE_ORDER.map((tag) => (
                    <SelectItem key={tag} value={tag}>
                      {GROUP_GOVERNANCE_META[tag].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {GROUP_GOVERNANCE_META[controlTag].description}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="group-control-reason" className="text-xs">
                Mandatory Audit Rationale (min 8 chars)
              </Label>
              <Textarea
                id="group-control-reason"
                value={controlReason}
                onChange={(e) => {
                  setControlReason(e.target.value);
                  if (controlError) setControlError(null);
                }}
                placeholder="Summarize payout ratio breach, spread/LP findings, or approval reference…"
                className="min-h-[88px] text-xs"
              />
              {controlError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {controlError}
                </p>
              ) : null}
            </div>
          </div>

          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div>
              {controlTarget?.governanceAction ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-xs text-rose-600 hover:text-rose-700"
                  disabled={!canConfigure}
                  onClick={handleClearControl}
                >
                  Clear Control
                </Button>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setControlTarget(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!canConfigure}
                onClick={handleSaveControl}
              >
                Save Control
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Group Guardrails Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Group Economics Guardrails</DialogTitle>
            <DialogDescription>
              Configure fee modeling and automated cohort health thresholds.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="grp-fee-rate" className="text-xs">
                Base Fee Rate (% of account tier)
              </Label>
              <Input
                id="grp-fee-rate"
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
                Default {DEFAULT_GROUP_ECONOMICS_POLICY.baseFeeRatePct}% ($600 per
                $100k account tier).
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="grp-pr-cap" className="text-xs">
                Max Payout Ratio Cap (%)
              </Label>
              <Input
                id="grp-pr-cap"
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
              <Label htmlFor="grp-min-margin" className="text-xs">
                Minimum Margin Floor (%)
              </Label>
              <Input
                id="grp-min-margin"
                type="number"
                step="1"
                min="-50"
                max="90"
                disabled={!canConfigure}
                value={draftPolicy.minMarginFloorPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    minMarginFloorPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="grp-breach-warn" className="text-xs">
                Breach Rate Warning (%)
              </Label>
              <Input
                id="grp-breach-warn"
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
