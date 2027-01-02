"use client";

/**
 * Risk — Coupon vs Payouts (Promo Economics, Abuse Forensics & Kill-Switch Desk).
 *
 * Wired to the live `@pfaas/platform-core` shared promo registry. Preserves
 * the Full-Price (no-coupon) benchmark, calculates exact Gross Fee -> Discount
 * Subsidy -> Affiliate Commission Drag -> Net Fee Revenue, excludes rejected
 * and failed payouts, overlays live breach/collusion cluster flags, and lets
 * authorized risk officers pause/resume live promo codes with audit logging.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  getSharedPromosVersion,
  listSharedPromoCoupons,
  subscribeSharedPromos,
  upsertSharedPromoCoupon,
  type SharedPromoCoupon,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  Eye,
  Lock,
  PauseCircle,
  Percent,
  PlayCircle,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Ticket,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { useClusterCases } from "@/lib/clusters-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantPayouts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver } from "@/lib/platform/terminology";
import { cn } from "@/lib/utils";
import { effectiveBreachStatus, useBreachVersion } from "../breach-store";
import {
  COUPON_GOVERNANCE_META,
  COUPON_GOVERNANCE_ORDER,
  DEFAULT_COUPON_ECONOMICS_POLICY,
  buildCouponVsPayoutsCsvRows,
  computeCouponVsPayoutsReport,
  filterAndSortCouponRows,
  validateCouponActionRationale,
  validateCouponPolicy,
  type CouponCohortRow,
  type CouponDateRange,
  type CouponEconomicsPolicy,
  type CouponGovernanceTag,
  type CouponHealth,
  type CouponSortKey,
} from "../risk-coupon-payouts-logic";
import {
  clearCouponGovernanceAction,
  resetCouponEconomicsPolicy,
  setCouponGovernanceAction,
  updateCouponEconomicsPolicy,
  useRiskCouponPayoutsOpsState,
} from "../risk-coupon-payouts-ops-store";

const DATE_RANGES: Array<{ value: CouponDateRange; label: string }> = [
  { value: "all", label: "All time" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "ytd", label: "Year to date" },
];

function healthMeta(health: CouponHealth): {
  label: string;
  tone: "success" | "warning" | "danger";
} {
  switch (health) {
    case "bleeding":
      return { label: "Bleeding", tone: "danger" };
    case "watch":
      return { label: "Watch", tone: "warning" };
    case "healthy":
    default:
      return { label: "Healthy", tone: "success" };
  }
}

export function RiskCouponVsPayoutsPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const promosVersion = useSyncExternalStore(
    subscribeSharedPromos,
    getSharedPromosVersion,
    () => 0,
  );
  const breachVersion = useBreachVersion();
  const clusters = useClusterCases(tid);
  const ops = useRiskCouponPayoutsOpsState();

  // Filter / sort state
  const [range, setRange] = useState<CouponDateRange>("all");
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [healthFilter, setHealthFilter] = useState<"all" | CouponHealth>("all");
  const [activeFilter, setActiveFilter] = useState<"all" | "active" | "paused">("all");
  const [sortKey, setSortKey] = useState<CouponSortKey>("payouts");

  // Dialogs
  const [inspectCode, setInspectCode] = useState<string | null>(null);

  const [controlTarget, setControlTarget] = useState<CouponCohortRow | null>(null);
  const [controlTag, setControlTag] = useState<CouponGovernanceTag>("pause_code");
  const [controlReason, setControlReason] = useState("");
  const [controlError, setControlError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<CouponEconomicsPolicy>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const sharedCoupons = useMemo<SharedPromoCoupon[]>(() => {
    void promosVersion;
    return listSharedPromoCoupons();
  }, [promosVersion]);

  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const payouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const breaches = useMemo(() => {
    void breachVersion;
    return getTenantBreaches(tid).map((b) => ({
      ...b,
      status: effectiveBreachStatus(b),
    }));
  }, [tid, breachVersion]);

  const report = useMemo(
    () =>
      computeCouponVsPayoutsReport({
        coupons: sharedCoupons,
        traders,
        accounts,
        payouts,
        breaches,
        clusters,
        range,
        policy: ops.policy,
        actionsByCode: ops.actionsByCode,
      }),
    [sharedCoupons, traders, accounts, payouts, breaches, clusters, range, ops.policy, ops.actionsByCode],
  );

  const inspectRow = useMemo(() => {
    if (!inspectCode) return null;
    if (inspectCode === "FULL_PRICE") return report.baselineRow;
    return report.couponRows.find((r) => r.code === inspectCode) ?? null;
  }, [inspectCode, report.couponRows, report.baselineRow]);

  const sources = useMemo(() => {
    const set = new Set<string>();
    for (const r of report.couponRows) set.add(r.source);
    return Array.from(set).sort();
  }, [report.couponRows]);

  const filteredRows = useMemo(
    () =>
      filterAndSortCouponRows(report.couponRows, {
        search,
        source: sourceFilter,
        health: healthFilter,
        activeFilter,
        sortKey,
      }),
    [report.couponRows, search, sourceFilter, healthFilter, activeFilter, sortKey],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    sourceFilter !== "all" ||
    healthFilter !== "all" ||
    activeFilter !== "all" ||
    sortKey !== "payouts";

  const chartData = useMemo(
    () => [
      { code: "FULL PRICE", payouts: report.baselineRow.disbursedPayoutsUsd },
      ...report.couponRows.slice(0, 7).map((r) => ({
        code: r.code,
        payouts: r.disbursedPayoutsUsd,
      })),
    ],
    [report.baselineRow.disbursedPayoutsUsd, report.couponRows],
  );

  const toggleLiveCouponActive = (row: CouponCohortRow, nextActive: boolean, reason?: string) => {
    const existing = sharedCoupons.find(
      (c) => c.code.toUpperCase() === row.code.toUpperCase(),
    );
    if (!existing) return;
    upsertSharedPromoCoupon({
      code: existing.code,
      discountPct: existing.discountPct,
      source: existing.source,
      description: existing.description,
      affiliateCode: existing.affiliateCode,
      active: nextActive,
      maxRedemptions: existing.maxRedemptions,
      redemptions: existing.redemptions,
    });
    recordAudit({
      action: nextActive
        ? "risk_coupon_payouts.coupon.resumed"
        : "risk_coupon_payouts.coupon.paused",
      entity: "promo_coupon",
      entityId: existing.code,
      summary: `${nextActive ? "Resumed" : "Paused"} live promo code ${existing.code}${reason ? `: ${reason}` : " from Risk Coupon vs Payouts desk."}`,
      severity: nextActive ? "info" : "warning",
      module: "risk",
      actor: actorLabel,
    });
    toast({
      title: nextActive ? `${existing.code} resumed` : `${existing.code} paused`,
      description: nextActive
        ? "Live checkout redemptions are now enabled."
        : "Blocked new redemptions in the shared promo registry.",
    });
  };

  const openControlDialog = (row: CouponCohortRow, presetTag?: CouponGovernanceTag) => {
    setControlTarget(row);
    setControlTag(presetTag ?? row.governanceAction?.tag ?? (row.active ? "pause_code" : "desk_verified"));
    setControlReason(row.governanceAction?.reason ?? "");
    setControlError(null);
  };

  const handleSaveControl = () => {
    if (!controlTarget) return;
    const err = validateCouponActionRationale(controlReason);
    if (err) {
      setControlError(err);
      return;
    }
    setCouponGovernanceAction(
      controlTarget.code,
      controlTag,
      controlReason,
      actorLabel,
    );
    if (controlTag === "pause_code" && controlTarget.active) {
      toggleLiveCouponActive(controlTarget, false, controlReason.trim());
    } else {
      toast({
        title: "Control saved",
        description: `${COUPON_GOVERNANCE_META[controlTag].label} recorded for ${controlTarget.code}.`,
      });
    }
    setControlTarget(null);
    setControlReason("");
    setControlError(null);
  };

  const handleClearControl = () => {
    if (!controlTarget) return;
    clearCouponGovernanceAction(controlTarget.code, actorLabel);
    toast({
      title: "Control cleared",
      description: `Removed risk governance tag from ${controlTarget.code}.`,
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
    const err = validateCouponPolicy(draftPolicy);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateCouponEconomicsPolicy(draftPolicy, actorLabel);
    toast({
      title: "Guardrails updated",
      description: "Coupon subsidy, affiliate drag, and payout caps recalculated.",
    });
    setPolicyOpen(false);
    setPolicyError(null);
  };

  const handleResetPolicy = () => {
    const next = resetCouponEconomicsPolicy(actorLabel);
    setDraftPolicy({ ...next });
    setPolicyError(null);
    toast({
      title: "Guardrails reset",
      description: "Restored default coupon economics policy.",
    });
  };

  const handleExportCsv = () => {
    const rows = buildCouponVsPayoutsCsvRows(filteredRows, report.baselineRow);
    exportToCsv(
      rows,
      [
        { key: "code", header: "Coupon Code", value: (r) => r.code },
        { key: "active", header: "Active", value: (r) => r.active },
        { key: "source", header: "Source", value: (r) => r.source },
        { key: "affiliateCode", header: "Affiliate Code", value: (r) => r.affiliateCode },
        { key: "discountPct", header: "Discount %", value: (r) => r.discountPct },
        { key: "orders", header: "Orders", value: (r) => r.orders },
        { key: "traders", header: "Traders", value: (r) => r.traders },
        { key: "fundedAccounts", header: "Funded Accounts", value: (r) => r.fundedAccounts },
        { key: "fundedRatePct", header: "Funded Rate %", value: (r) => r.fundedRatePct },
        { key: "grossFeeUsd", header: "Gross Fee", value: (r) => r.grossFeeUsd },
        { key: "discountSubsidyUsd", header: "Discount Subsidy", value: (r) => r.discountSubsidyUsd },
        { key: "affiliateDragUsd", header: "Affiliate Drag", value: (r) => r.affiliateDragUsd },
        { key: "netFeeRevenueUsd", header: "Net Fee Revenue", value: (r) => r.netFeeRevenueUsd },
        { key: "disbursedPayoutsUsd", header: "Disbursed Payouts", value: (r) => r.disbursedPayoutsUsd },
        { key: "pendingPayoutsUsd", header: "Pending Payouts", value: (r) => r.pendingPayoutsUsd },
        { key: "payoutCount", header: "Payout Count", value: (r) => r.payoutCount },
        { key: "excludedPayoutsCount", header: "Excluded (Rej/Fail)", value: (r) => r.excludedPayoutsCount },
        { key: "netContributionUsd", header: "Net Contribution", value: (r) => r.netContributionUsd },
        { key: "payoutRatioPct", header: "Payout Ratio %", value: (r) => r.payoutRatioPct },
        { key: "vsBaselinePrDeltaPct", header: "vs Full-Price PR (pp)", value: (r) => r.vsBaselinePrDeltaPct },
        { key: "profitMarginPct", header: "Profit Margin %", value: (r) => r.profitMarginPct },
        { key: "openBreachCount", header: "Open Breaches", value: (r) => r.openBreachCount },
        { key: "clusterHitCount", header: "Cluster Hits", value: (r) => r.clusterHitCount },
        { key: "health", header: "Health", value: (r) => r.health },
        { key: "healthNote", header: "Health Note", value: (r) => r.healthNote },
        { key: "governanceAction", header: "Governance Control", value: (r) => r.governanceAction },
        { key: "governanceReason", header: "Control Rationale", value: (r) => r.governanceReason },
      ],
      `risk-coupon-vs-payouts-${range}-${Date.now()}.csv`,
    );
    toast({
      title: "Export complete",
      description: `Exported ${filteredRows.length} coupon rows + full-price baseline.`,
    });
  };

  const columns: Column<CouponCohortRow>[] = [
    {
      key: "code",
      header: "Coupon Code",
      cell: (r) => (
        <div className="flex flex-col items-start gap-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-semibold text-foreground">
              {r.code}
            </span>
            <StatusBadge tone={r.active ? "success" : "muted"}>
              {r.active ? "Active" : "Paused"}
            </StatusBadge>
          </div>
          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <Badge variant="outline" className="px-1 py-0 text-[9px] uppercase">
              {r.source}
            </Badge>
            {r.affiliateCode ? (
              <span className="font-mono">{r.affiliateCode}</span>
            ) : null}
          </div>
        </div>
      ),
      sortValue: (r) => r.code,
    },
    {
      key: "discountOrders",
      header: "Discount / Orders",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5 tabular-nums">
          <Badge variant="outline" className="font-mono text-[10px]">
            -{r.discountPct}%
          </Badge>
          <span className="text-[11px] text-muted-foreground">
            {formatCompact(r.orders)} ord · {r.fundedAccounts} funded ({r.fundedRatePct}%)
          </span>
        </div>
      ),
      sortValue: (r) => r.orders,
      numeric: true,
    },
    {
      key: "netRevenue",
      header: "Net Fee Revenue",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5 tabular-nums">
          <span className="font-mono text-xs font-semibold text-foreground">
            {formatCurrency(r.netFeeRevenueUsd, currency)}
          </span>
          <span className="text-[10px] text-muted-foreground">
            Gross {formatCompact(r.grossFeeUsd)} · -{formatCompact(r.discountSubsidyUsd)} sub
            {r.affiliateDragUsd > 0
              ? ` · -${formatCompact(r.affiliateDragUsd)} aff`
              : ""}
          </span>
        </div>
      ),
      sortValue: (r) => r.netFeeRevenueUsd,
      numeric: true,
    },
    {
      key: "payouts",
      header: "Disbursed / Pending",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5 tabular-nums">
          <span className="font-mono text-xs font-semibold text-foreground">
            {formatCurrency(r.disbursedPayoutsUsd, currency)}
          </span>
          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <span>{r.payoutCount} paid</span>
            {r.pendingPayoutsUsd > 0 ? (
              <Badge
                variant="outline"
                className="border-amber-500/40 px-1 py-0 text-[9px] text-amber-700 dark:text-amber-400"
              >
                +{formatCompact(r.pendingPayoutsUsd)} pend
              </Badge>
            ) : null}
          </div>
        </div>
      ),
      sortValue: (r) => r.disbursedPayoutsUsd,
      numeric: true,
    },
    {
      key: "prDelta",
      header: "PR / vs Full-Price",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5 tabular-nums">
          <div className="flex items-center gap-1">
            <Badge
              variant="outline"
              className={cn(
                "font-mono text-[10px]",
                r.payoutRatioPct > ops.policy.maxPayoutRatioCapPct
                  ? "border-rose-500/50 text-rose-700 dark:text-rose-400"
                  : r.payoutRatioPct > ops.policy.maxPayoutRatioCapPct * 0.8
                    ? "border-amber-500/40 text-amber-700 dark:text-amber-400"
                    : "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
              )}
            >
              PR {r.payoutRatioPct}%
            </Badge>
            <span
              className={cn(
                "font-mono text-[10px]",
                r.vsBaselinePrDeltaPct > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : r.vsBaselinePrDeltaPct < 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-muted-foreground",
              )}
            >
              {r.vsBaselinePrDeltaPct > 0 ? "+" : ""}
              {r.vsBaselinePrDeltaPct}pp
            </span>
          </div>
          <span
            className={cn(
              "font-mono text-[11px] font-semibold",
              r.netContributionUsd >= 0
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-rose-700 dark:text-rose-400",
            )}
          >
            {r.netContributionUsd >= 0 ? "+" : ""}
            {formatCurrency(r.netContributionUsd, currency)}
          </span>
        </div>
      ),
      sortValue: (r) => r.payoutRatioPct,
      numeric: true,
    },
    {
      key: "health",
      header: "Abuse / Health",
      cell: (r) => {
        const hm = healthMeta(r.health);
        return (
          <div className="flex flex-col items-start gap-1">
            <div className="flex flex-wrap items-center gap-1">
              <StatusBadge tone={hm.tone}>{hm.label}</StatusBadge>
              {r.clusterHitCount > 0 ? (
                <StatusBadge tone="warning">
                  Cluster ({r.clusterHitCount})
                </StatusBadge>
              ) : null}
              {r.openBreachCount > 0 ? (
                <StatusBadge tone="danger">
                  Breach ({r.openBreachCount})
                </StatusBadge>
              ) : null}
            </div>
            {r.governanceAction ? (
              <StatusBadge
                tone={COUPON_GOVERNANCE_META[r.governanceAction.tag].tone}
              >
                {COUPON_GOVERNANCE_META[r.governanceAction.tag].shortLabel}
              </StatusBadge>
            ) : (
              <span className="max-w-[160px] truncate text-[10px] text-muted-foreground">
                {r.healthNote}
              </span>
            )}
          </div>
        );
      },
      sortValue: (r) =>
        (r.health === "bleeding" ? 200 : r.health === "watch" ? 100 : 0) +
        r.clusterHitCount * 10 +
        r.openBreachCount,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={() => setInspectCode(r.code)}
          >
            <Eye className="h-3 w-3" />
            Inspect
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-[11px]"
            disabled={!canConfigure}
            onClick={() => openControlDialog(r)}
          >
            <ShieldCheck className="h-3 w-3" />
            Control
          </Button>
          {r.active ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-rose-500/40 px-2 text-[11px] text-rose-700 hover:text-rose-800 dark:text-rose-400"
              disabled={!canConfigure}
              onClick={() => openControlDialog(r, "pause_code")}
            >
              <PauseCircle className="h-3 w-3" />
              Pause
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-emerald-500/40 px-2 text-[11px] text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
              disabled={!canConfigure}
              onClick={() => toggleLiveCouponActive(r, true)}
            >
              <PlayCircle className="h-3 w-3" />
              Resume
            </Button>
          )}
        </div>
      ),
      width: "240px",
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Coupon vs Payouts"
        description={`Live promo registry economics benchmarked against full-price sales — tracks discount subsidies, affiliate drag, payout extraction, and promo abuse flags.`}
        icon={Ticket}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={range}
              onValueChange={(v) => setRange(v as CouponDateRange)}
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
              permission is required to pause/resume live promo codes, apply
              governance controls, or edit economics guardrails.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Active / Bleeding"
            value={`${report.activeCoupons} / ${report.totalCoupons}`}
            deltaLabel={`${report.bleedingCouponsCount} bleeding · ${report.watchCouponsCount} watch`}
            icon={Ticket}
            tone={report.bleedingCouponsCount > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Net Coupon Revenue"
            value={formatCurrency(report.totalNetCouponRevenueUsd, currency)}
            deltaLabel={`Sub -${formatCompact(report.totalDiscountSubsidyUsd)} · Aff -${formatCompact(report.totalAffiliateDragUsd)}`}
            icon={Wallet}
            tone="positive"
          />
          <MetricCard
            label="Disbursed Payouts"
            value={formatCurrency(report.totalCouponDisbursedPayoutsUsd, currency)}
            deltaLabel={`PR ${report.overallCouponPayoutRatioPct}% vs ${report.baselineRow.payoutRatioPct}% base · Pend ${formatCompact(report.totalCouponPendingPayoutsUsd)}`}
            icon={Wallet}
            tone={
              report.overallCouponPayoutRatioPct >
              ops.policy.maxPayoutRatioCapPct
                ? "negative"
                : "warning"
            }
          />
          <MetricCard
            label="Coupon Margin"
            value={`${report.overallCouponMarginPct}%`}
            deltaLabel={`Full-price margin ${report.baselineRow.profitMarginPct}%`}
            icon={TrendingUp}
            tone={
              report.overallCouponMarginPct >= ops.policy.minMarginFloorPct
                ? "positive"
                : "negative"
            }
          />
          <MetricCard
            label="Weighted Avg Discount"
            value={`${report.weightedAvgDiscountPct}%`}
            deltaLabel={
              report.worstBleedingCoupon
                ? `Worst: ${report.worstBleedingCoupon.code}`
                : "All cohorts healthy"
            }
            icon={Percent}
            tone={report.worstBleedingCoupon ? "warning" : "default"}
          />
        </div>

        {/* Full-Price vs Discounted Benchmark Card */}
        <div className="grid gap-3 rounded-lg border bg-card p-3.5 md:grid-cols-2">
          <div className="flex flex-col justify-between gap-2 rounded-md border bg-muted/20 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-foreground">
                  FULL_PRICE (Baseline)
                </span>
                <StatusBadge tone={healthMeta(report.baselineRow.health).tone}>
                  {healthMeta(report.baselineRow.health).label}
                </StatusBadge>
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 gap-1 px-2 text-[11px]"
                onClick={() => setInspectCode("FULL_PRICE")}
              >
                <Eye className="h-3 w-3" />
                Inspect
              </Button>
            </div>
            <div className="grid grid-cols-4 gap-2 text-xs tabular-nums">
              <div>
                <p className="text-[10px] text-muted-foreground">Orders</p>
                <p className="font-mono font-semibold">{report.baselineRow.orders}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Net Fees</p>
                <p className="font-mono font-semibold">
                  {formatCompact(report.baselineRow.netFeeRevenueUsd)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Payouts</p>
                <p className="font-mono font-semibold">
                  {formatCompact(report.baselineRow.disbursedPayoutsUsd)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">PR / Margin</p>
                <p className="font-mono font-semibold">
                  {report.baselineRow.payoutRatioPct}% / {report.baselineRow.profitMarginPct}%
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-2 rounded-md border bg-muted/20 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-foreground">
                  ALL COUPONS ({report.totalCoupons})
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  -{report.weightedAvgDiscountPct}% wtd
                </Badge>
              </div>
              <span
                className={cn(
                  "font-mono text-[11px] font-semibold",
                  report.overallCouponPayoutRatioPct >
                    report.baselineRow.payoutRatioPct
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              >
                {report.overallCouponPayoutRatioPct - report.baselineRow.payoutRatioPct >= 0
                  ? "+"
                  : ""}
                {(
                  report.overallCouponPayoutRatioPct -
                  report.baselineRow.payoutRatioPct
                ).toFixed(1)}
                pp vs base
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-xs tabular-nums">
              <div>
                <p className="text-[10px] text-muted-foreground">Orders</p>
                <p className="font-mono font-semibold">{report.totalCouponOrders}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Net Fees</p>
                <p className="font-mono font-semibold">
                  {formatCompact(report.totalNetCouponRevenueUsd)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Payouts</p>
                <p className="font-mono font-semibold">
                  {formatCompact(report.totalCouponDisbursedPayoutsUsd)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">PR / Margin</p>
                <p className="font-mono font-semibold">
                  {report.overallCouponPayoutRatioPct}% / {report.overallCouponMarginPct}%
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Chart + Promo Health & Connected Desks */}
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="rounded-lg border bg-card p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Full-Price vs Top Promo Codes — Disbursed Payouts
                </p>
                <p className="text-xs text-muted-foreground">
                  Excludes rejected and failed payout requests; compares live
                  shared promo cohorts against organic sales.
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                {report.excludedPayoutsCount} rej/fail excl.
              </Badge>
            </div>
            <BarSeries
              data={chartData}
              xKey="code"
              yKey="payouts"
              color="var(--brand-primary)"
              height={200}
              formatValue={(v) => formatCurrency(v, currency)}
              label={`Disbursed payouts comparing full-price against ${chartData.length - 1} top promo codes`}
            />
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-4">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Promo Leakage & Abuse Summary
                </p>
                <p className="text-xs text-muted-foreground">
                  Live sync with shared promo registry ({sharedCoupons.length} codes).
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-rose-700 dark:text-rose-400">
                    {report.bleedingCouponsCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Bleeding</p>
                </div>
                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-amber-700 dark:text-amber-400">
                    {report.watchCouponsCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Watch</p>
                </div>
                <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {Math.max(
                      0,
                      report.totalCoupons -
                        report.bleedingCouponsCount -
                        report.watchCouponsCount,
                    )}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Healthy</p>
                </div>
              </div>

              <div className="space-y-1.5 rounded-md border bg-muted/20 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Discount subsidy</span>
                  <span className="font-mono font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                    -{formatCurrency(report.totalDiscountSubsidyUsd, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Affiliate drag</span>
                  <span className="font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    -{formatCurrency(report.totalAffiliateDragUsd, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Pending payouts</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatCurrency(report.totalCouponPendingPayoutsUsd, currency)}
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
                  onClick={() => navigate("affiliate-coupons")}
                >
                  Affiliate Coupons <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("offer-management")}
                >
                  Offers <ArrowUpRight className="h-3 w-3" />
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
                  onClick={() => navigate("risk-group-vs-payouts")}
                >
                  Group vs Payouts <ArrowUpRight className="h-3 w-3" />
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
                  onClick={() => navigate("pre-payout-audit")}
                >
                  Pre-Payout Audit <ArrowUpRight className="h-3 w-3" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Single Unified Filter & Sort Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-2.5">
          <div className="relative w-full md:w-64">
            <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, affiliate, source…"
              className="h-8 ps-8 text-xs"
              aria-label="Search coupons"
            />
          </div>

          <Select value={sourceFilter} onValueChange={setSourceFilter}>
            <SelectTrigger
              className="h-8 w-[140px] text-xs"
              aria-label="Filter by source"
            >
              <SelectValue placeholder="Source" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              {sources.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={healthFilter}
            onValueChange={(v) => setHealthFilter(v as "all" | CouponHealth)}
          >
            <SelectTrigger
              className="h-8 w-[130px] text-xs"
              aria-label="Filter by health"
            >
              <SelectValue placeholder="Health" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All health</SelectItem>
              <SelectItem value="bleeding">Bleeding</SelectItem>
              <SelectItem value="watch">Watch</SelectItem>
              <SelectItem value="healthy">Healthy</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={activeFilter}
            onValueChange={(v) =>
              setActiveFilter(v as "all" | "active" | "paused")
            }
          >
            <SelectTrigger
              className="h-8 w-[125px] text-xs"
              aria-label="Filter by status"
            >
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All status</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="paused">Paused</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sortKey}
            onValueChange={(v) => setSortKey(v as CouponSortKey)}
          >
            <SelectTrigger
              className="h-8 w-[170px] text-xs"
              aria-label="Sort coupons"
            >
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="payouts">Sort: Disbursed payouts</SelectItem>
              <SelectItem value="net_revenue">Sort: Net revenue</SelectItem>
              <SelectItem value="payout_ratio">Sort: Payout ratio %</SelectItem>
              <SelectItem value="net_loss">Sort: Net firm loss</SelectItem>
              <SelectItem value="discount_subsidy">
                Sort: Discount subsidy
              </SelectItem>
              <SelectItem value="orders">Sort: Orders</SelectItem>
            </SelectContent>
          </Select>

          {hasActiveFilters ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 px-2 text-xs"
              onClick={() => {
                setSearch("");
                setSourceFilter("all");
                setHealthFilter("all");
                setActiveFilter("all");
                setSortKey("payouts");
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Reset filters
            </Button>
          ) : null}

          <span className="ms-auto text-xs text-muted-foreground">
            {filteredRows.length} of {report.totalCoupons} coupons ·{" "}
            {report.totalCouponOrders} orders
          </span>
        </div>

        {/* Coupon Economics Table (no duplicate searchableText) */}
        <div className="rounded-lg border bg-card">
          <DataTable
            columns={columns}
            data={filteredRows}
            rowKey={(r) => r.code}
            pageSize={10}
            emptyTitle="No coupons match your filters"
            emptyDescription="Adjust source, health, status, or search filters to view promo cohort economics."
          />
        </div>

        <p className="text-xs text-muted-foreground">
          Coupons load live from the shared promo registry (
          <span className="font-mono">pfaas:demo:shared-promos</span>). Gross
          fees model each account at {ops.policy.baseFeeRatePct}% (min $35),
          discount subsidies deduct the coupon %, and affiliate codes incur{" "}
          {ops.policy.affiliateCommissionPct}% commission drag. Pausing a code
          here updates checkout availability immediately across apps.
        </p>
      </PageContent>

      {/* Dialog 1: Coupon Cohort Inspector */}
      <Dialog
        open={!!inspectRow}
        onOpenChange={(open) => {
          if (!open) setInspectCode(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          {inspectRow ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span className="font-mono">{inspectRow.code}</span>
                  <StatusBadge tone={healthMeta(inspectRow.health).tone}>
                    {healthMeta(inspectRow.health).label}
                  </StatusBadge>
                  <Badge variant="outline" className="text-[10px] uppercase">
                    {inspectRow.source}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  {inspectRow.description} · {inspectRow.healthNote}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Gross Fee
                    </p>
                    <p className="font-mono text-sm font-semibold">
                      {formatCurrency(inspectRow.grossFeeUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      -{formatCompact(inspectRow.discountSubsidyUsd)} sub
                      {inspectRow.affiliateDragUsd > 0
                        ? ` · -${formatCompact(inspectRow.affiliateDragUsd)} aff`
                        : ""}
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Net Collected Fee
                    </p>
                    <p className="font-mono text-sm font-semibold">
                      {formatCurrency(inspectRow.netFeeRevenueUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {inspectRow.orders} orders · {inspectRow.fundedAccounts} funded
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Disbursed / PR
                    </p>
                    <p className="font-mono text-sm font-semibold">
                      {formatCurrency(inspectRow.disbursedPayoutsUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      PR {inspectRow.payoutRatioPct}%
                      {!inspectRow.isBaseline
                        ? ` (${inspectRow.vsBaselinePrDeltaPct >= 0 ? "+" : ""}${inspectRow.vsBaselinePrDeltaPct}pp vs base)`
                        : ""}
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
                    <p className="text-[10px] text-muted-foreground">
                      Margin {inspectRow.profitMarginPct}%
                    </p>
                  </div>
                </div>

                {inspectRow.openBreachCount > 0 || inspectRow.clusterHitCount > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs">
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <span>
                      Abuse telemetry: <strong>{inspectRow.openBreachCount}</strong>{" "}
                      open breach(es) and <strong>{inspectRow.clusterHitCount}</strong>{" "}
                      active collusion cluster hit(s) in this cohort.
                    </span>
                  </div>
                ) : null}

                {inspectRow.governanceAction ? (
                  <div className="rounded-md border bg-muted/25 p-2.5 text-xs">
                    <span className="font-semibold">
                      Active Control:{" "}
                      {COUPON_GOVERNANCE_META[inspectRow.governanceAction.tag].label}
                    </span>{" "}
                    by {inspectRow.governanceAction.actor} —{" "}
                    <span className="text-muted-foreground">
                      {inspectRow.governanceAction.reason}
                    </span>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-foreground">
                    Cohort {term("trader")}s ({inspectRow.members.length})
                  </p>
                  <div className="max-h-56 overflow-y-auto rounded-md border p-2">
                    {inspectRow.members.length === 0 ? (
                      <p className="p-2 text-xs text-muted-foreground">
                        No {term("trader").toLowerCase()}s attributed to this code yet.
                      </p>
                    ) : (
                      inspectRow.members.map((m) => (
                        <div
                          key={m.trader.id}
                          className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-xs odd:bg-muted/30"
                        >
                          <div className="flex flex-col items-start">
                            <button
                              type="button"
                              onClick={() =>
                                navigate("trader-detail", { id: m.trader.id })
                              }
                              className="font-medium text-foreground hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                            >
                              {m.trader.name}
                            </button>
                            <span className="text-[10px] text-muted-foreground">
                              {m.trader.email} · {m.fundedAccounts} funded
                              {m.clusterHitCount > 0 ? " · cluster hit" : ""}
                              {m.openBreachCount > 0
                                ? ` · ${m.openBreachCount} breach(es)`
                                : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                            <span className="text-muted-foreground">
                              Fee {formatCompact(m.netFeeRevenueUsd)}
                            </span>
                            <span>
                              Paid {formatCurrency(m.disbursedPayoutsUsd, currency)}
                            </span>
                            <span
                              className={cn(
                                "font-semibold",
                                m.netContributionUsd >= 0
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-700 dark:text-rose-400",
                              )}
                            >
                              {m.netContributionUsd >= 0 ? "+" : ""}
                              {formatCompact(m.netContributionUsd)}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("affiliate-coupons")}
                >
                  Manage in Affiliate Coupons
                  <ArrowUpRight className="ms-1 h-3 w-3" />
                </Button>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setInspectCode(null)}
                  >
                    Close
                  </Button>
                  {!inspectRow.isBaseline ? (
                    <Button
                      size="sm"
                      disabled={!canConfigure}
                      onClick={() => {
                        const target = inspectRow;
                        setInspectCode(null);
                        openControlDialog(target);
                      }}
                    >
                      Apply Control
                    </Button>
                  ) : null}
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Coupon Governance Control & Live Kill-Switch */}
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
            <DialogTitle>Promo Risk Control</DialogTitle>
            <DialogDescription>
              {controlTarget
                ? `Record an audited risk action for promo code ${controlTarget.code}.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="cpn-control-select" className="text-xs">
                Governance Action
              </Label>
              <Select
                value={controlTag}
                onValueChange={(v) => setControlTag(v as CouponGovernanceTag)}
              >
                <SelectTrigger id="cpn-control-select" className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COUPON_GOVERNANCE_ORDER.map((tag) => (
                    <SelectItem key={tag} value={tag}>
                      {COUPON_GOVERNANCE_META[tag].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {COUPON_GOVERNANCE_META[controlTag].description}
              </p>
            </div>

            {controlTag === "pause_code" && controlTarget?.active ? (
              <div className="flex items-center gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-900 dark:text-rose-200">
                <PauseCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>
                  Saving this action will immediately deactivate{" "}
                  <strong className="font-mono">{controlTarget.code}</strong> in
                  the shared promo registry across all checkout surfaces.
                </span>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="cpn-control-reason" className="text-xs">
                Mandatory Audit Rationale (min 8 chars)
              </Label>
              <Textarea
                id="cpn-control-reason"
                value={controlReason}
                onChange={(e) => {
                  setControlReason(e.target.value);
                  if (controlError) setControlError(null);
                }}
                placeholder="Document payout ratio breach, bonus-hunter cluster evidence, or campaign sunset decision…"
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
                {controlTag === "pause_code" && controlTarget?.active
                  ? "Pause Code & Save"
                  : "Save Control"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Coupon Guardrails Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Coupon Economics Guardrails</DialogTitle>
            <DialogDescription>
              Adjust fee basis, affiliate commission drag, payout caps, and
              minimum cohort margin floor.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="cpn-fee-rate" className="text-xs">
                Base Fee Rate (% of account size)
              </Label>
              <Input
                id="cpn-fee-rate"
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
                Default {DEFAULT_COUPON_ECONOMICS_POLICY.baseFeeRatePct}% ($600
                per $100k account).
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="cpn-aff-drag" className="text-xs">
                Affiliate Commission Drag (%)
              </Label>
              <Input
                id="cpn-aff-drag"
                type="number"
                step="1"
                min="0"
                max="60"
                disabled={!canConfigure}
                value={draftPolicy.affiliateCommissionPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    affiliateCommissionPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cpn-pr-cap" className="text-xs">
                Max Payout Ratio Cap (%)
              </Label>
              <Input
                id="cpn-pr-cap"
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
              <Label htmlFor="cpn-min-margin" className="text-xs">
                Minimum Margin Floor (%)
              </Label>
              <Input
                id="cpn-min-margin"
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
