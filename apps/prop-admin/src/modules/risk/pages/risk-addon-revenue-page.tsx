"use client";

/**
 * Risk — Add-on Revenue & Risk (Adverse-Selection & Risk-Adjusted Margin Desk).
 *
 * Wired live to `@/lib/add-on-entitlements-store`. Tracks net add-on revenue
 * (after refunds), attach rates, holder breach rates, attributed incremental
 * payout risk cost on rule-relaxing entitlements (`custom-leverage`,
 * `extended-drawdown`, `weekend-trading`), suggested break-even pricing, and
 * live disable/enable + re-pricing controls with audit trails.
 */

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Download,
  Eye,
  Gauge,
  HeadphonesIcon,
  Lock,
  PackagePlus,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Wallet,
  Zap,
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
import {
  getAddOnProducts,
  getPurchases,
  updateAddOnProduct,
  useAddOnVersion,
  type EntitlementType,
} from "@/lib/add-on-entitlements-store";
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
  ADDON_GOVERNANCE_META,
  ADDON_GOVERNANCE_ORDER,
  DEFAULT_ADDON_RISK_POLICY,
  buildAddonRevenueCsvRows,
  computeAddonRevenueReport,
  filterAndSortAddonRows,
  validateAddonActionRationale,
  validateAddonRiskPolicy,
  type AddonDateRange,
  type AddonEconomicsRow,
  type AddonGovernanceTag,
  type AddonHealth,
  type AddonRiskPolicy,
  type AddonRiskTier,
  type AddonSortKey,
} from "../risk-addon-revenue-logic";
import {
  clearAddonGovernanceAction,
  resetAddonRiskPolicy,
  setAddonGovernanceAction,
  updateAddonRiskPolicy,
  useRiskAddonRevenueOpsState,
} from "../risk-addon-revenue-ops-store";

const DATE_RANGES: Array<{ value: AddonDateRange; label: string }> = [
  { value: "all", label: "All time" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "ytd", label: "Year to date" },
];

type ChartMode = "revenue" | "net" | "risk_cost";

function entitlementIcon(type: EntitlementType) {
  switch (type) {
    case "express-payout":
      return Zap;
    case "weekend-trading":
      return CalendarDays;
    case "priority-support":
      return HeadphonesIcon;
    case "custom-leverage":
      return Gauge;
    case "extended-drawdown":
    default:
      return ShieldAlert;
  }
}

function tierTone(tier: AddonRiskTier): "danger" | "warning" | "info" {
  switch (tier) {
    case "rule_relaxing":
      return "danger";
    case "liquidity":
      return "warning";
    case "service":
    default:
      return "info";
  }
}

function healthMeta(health: AddonHealth): {
  label: string;
  tone: "success" | "warning" | "danger";
} {
  switch (health) {
    case "dilutive":
      return { label: "Dilutive", tone: "danger" };
    case "watch":
      return { label: "Watch", tone: "warning" };
    case "accretive":
    default:
      return { label: "Accretive", tone: "success" };
  }
}

export function RiskAddonRevenuePage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actorLabel = user.name || user.email || "operator";

  const addOnVersion = useAddOnVersion();
  const breachVersion = useBreachVersion();
  const ops = useRiskAddonRevenueOpsState();

  // Filters / chart state
  const [range, setRange] = useState<AddonDateRange>("all");
  const [chartMode, setChartMode] = useState<ChartMode>("net");
  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState<"all" | AddonRiskTier>("all");
  const [healthFilter, setHealthFilter] = useState<"all" | AddonHealth>("all");
  const [enabledFilter, setEnabledFilter] = useState<
    "all" | "enabled" | "disabled"
  >("all");
  const [sortKey, setSortKey] = useState<AddonSortKey>("revenue");

  // Dialogs
  const [inspectId, setInspectId] = useState<string | null>(null);

  const [controlTarget, setControlTarget] = useState<AddonEconomicsRow | null>(
    null,
  );
  const [controlTag, setControlTag] =
    useState<AddonGovernanceTag>("reprice_up");
  const [controlPrice, setControlPrice] = useState<string>("");
  const [controlReason, setControlReason] = useState("");
  const [controlError, setControlError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [draftPolicy, setDraftPolicy] = useState<AddonRiskPolicy>(ops.policy);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const products = useMemo(() => {
    void addOnVersion;
    return getAddOnProducts();
  }, [addOnVersion]);

  const purchases = useMemo(() => {
    void addOnVersion;
    return getPurchases();
  }, [addOnVersion]);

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
      computeAddonRevenueReport({
        products,
        purchases,
        traders,
        accounts,
        payouts,
        breaches,
        range,
        policy: ops.policy,
        actionsByAddonId: ops.actionsByAddonId,
      }),
    [
      products,
      purchases,
      traders,
      accounts,
      payouts,
      breaches,
      range,
      ops.policy,
      ops.actionsByAddonId,
    ],
  );

  const inspectRow = useMemo(
    () => report.rows.find((r) => r.product.id === inspectId) ?? null,
    [report.rows, inspectId],
  );

  const filteredRows = useMemo(
    () =>
      filterAndSortAddonRows(report.rows, {
        search,
        riskTier: tierFilter,
        health: healthFilter,
        enabledFilter,
        sortKey,
      }),
    [report.rows, search, tierFilter, healthFilter, enabledFilter, sortKey],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    tierFilter !== "all" ||
    healthFilter !== "all" ||
    enabledFilter !== "all" ||
    sortKey !== "revenue";

  const chartData = useMemo(
    () =>
      report.rows.map((r) => ({
        addon: r.product.name
          .replace("Weekend Trading Pass", "Weekend Pass")
          .replace("Extended Drawdown", "Ext. DD")
          .replace("Priority Support", "Priority Sup.")
          .replace("Custom Leverage", "Custom Lev.")
          .replace("Express Payout", "Express Pay"),
        value:
          chartMode === "revenue"
            ? r.netAddonRevenueUsd
            : chartMode === "net"
              ? r.riskAdjustedNetUsd
              : r.estimatedRiskCostUsd,
      })),
    [report.rows, chartMode],
  );

  const openControlDialog = (
    row: AddonEconomicsRow,
    presetTag?: AddonGovernanceTag,
  ) => {
    const tag =
      presetTag ??
      row.governanceAction?.tag ??
      (row.health === "dilutive" ? "reprice_up" : "desk_verified");
    setControlTarget(row);
    setControlTag(tag);
    setControlPrice(String(Math.max(row.product.price, row.suggestedMinPriceUsd)));
    setControlReason(row.governanceAction?.reason ?? "");
    setControlError(null);
  };

  const handleToggleEnabled = (row: AddonEconomicsRow, enabled: boolean) => {
    updateAddOnProduct(row.product.id, { enabled }, actorLabel);
    toast({
      title: enabled ? `${row.product.name} enabled` : `${row.product.name} disabled`,
      description: enabled
        ? "Add-on is now available in storefront checkout."
        : "Removed from checkout to prevent new purchases.",
    });
  };

  const handleSaveControl = () => {
    if (!controlTarget) return;
    const err = validateAddonActionRationale(controlReason);
    if (err) {
      setControlError(err);
      return;
    }

    if (controlTag === "reprice_up") {
      const parsed = Number(controlPrice);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setControlError("Enter a valid positive unit price.");
        return;
      }
      updateAddOnProduct(controlTarget.product.id, { price: parsed }, actorLabel);
    } else if (controlTag === "disable_addon" && controlTarget.product.enabled) {
      updateAddOnProduct(controlTarget.product.id, { enabled: false }, actorLabel);
    }

    setAddonGovernanceAction(
      controlTarget.product.id,
      controlTarget.product.name,
      controlTag,
      controlReason,
      actorLabel,
    );
    toast({
      title: "Add-on control recorded",
      description: `${ADDON_GOVERNANCE_META[controlTag].label} applied to ${controlTarget.product.name}.`,
    });
    setControlTarget(null);
    setControlReason("");
    setControlError(null);
  };

  const handleClearControl = () => {
    if (!controlTarget) return;
    clearAddonGovernanceAction(
      controlTarget.product.id,
      controlTarget.product.name,
      actorLabel,
    );
    toast({
      title: "Control cleared",
      description: `Removed governance tag on ${controlTarget.product.name}.`,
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
    const err = validateAddonRiskPolicy(draftPolicy);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateAddonRiskPolicy(draftPolicy, actorLabel);
    toast({
      title: "Risk model updated",
      description: "Adverse-selection cost and suggested pricing recalculated.",
    });
    setPolicyOpen(false);
    setPolicyError(null);
  };

  const handleResetPolicy = () => {
    const next = resetAddonRiskPolicy(actorLabel);
    setDraftPolicy({ ...next });
    setPolicyError(null);
    toast({
      title: "Risk model reset",
      description: "Restored default attribution weights and margin floors.",
    });
  };

  const handleExportCsv = () => {
    const csvRows = buildAddonRevenueCsvRows(filteredRows);
    exportToCsv(
      csvRows,
      [
        { key: "id", header: "ID", value: (r) => r.id },
        { key: "name", header: "Add-on", value: (r) => r.name },
        { key: "entitlementType", header: "Entitlement Type", value: (r) => r.entitlementType },
        { key: "enabled", header: "Enabled", value: (r) => r.enabled },
        { key: "riskTier", header: "Risk Tier", value: (r) => r.riskTier },
        { key: "unitPriceUsd", header: "Unit Price", value: (r) => r.unitPriceUsd },
        { key: "suggestedMinPriceUsd", header: "Suggested Min Price", value: (r) => r.suggestedMinPriceUsd },
        { key: "orders", header: "Orders", value: (r) => r.orders },
        { key: "liveOrders", header: "Live Orders", value: (r) => r.liveOrders },
        { key: "unitsSold", header: "Units Sold", value: (r) => r.unitsSold },
        { key: "refundedCount", header: "Refunded Count", value: (r) => r.refundedCount },
        { key: "attachRatePct", header: "Attach Rate %", value: (r) => r.attachRatePct },
        { key: "grossRevenueUsd", header: "Gross Revenue", value: (r) => r.grossRevenueUsd },
        { key: "refundedRevenueUsd", header: "Refunded Revenue", value: (r) => r.refundedRevenueUsd },
        { key: "netAddonRevenueUsd", header: "Net Add-on Revenue", value: (r) => r.netAddonRevenueUsd },
        { key: "holderDisbursedPayoutsUsd", header: "Holder Payouts", value: (r) => r.holderDisbursedPayoutsUsd },
        { key: "holderPendingPayoutsUsd", header: "Holder Pending Payouts", value: (r) => r.holderPendingPayoutsUsd },
        { key: "holderBreachRatePct", header: "Holder Breach Rate %", value: (r) => r.holderBreachRatePct },
        { key: "estimatedRiskCostUsd", header: "Attributed Risk Cost", value: (r) => r.estimatedRiskCostUsd },
        { key: "riskAdjustedNetUsd", header: "Risk-Adjusted Net", value: (r) => r.riskAdjustedNetUsd },
        { key: "riskAdjustedMarginPct", header: "Risk-Adjusted Margin %", value: (r) => r.riskAdjustedMarginPct },
        { key: "health", header: "Health", value: (r) => r.health },
        { key: "healthNote", header: "Health Note", value: (r) => r.healthNote },
        { key: "governanceAction", header: "Governance Control", value: (r) => r.governanceAction },
        { key: "governanceReason", header: "Control Rationale", value: (r) => r.governanceReason },
      ],
      `risk-addon-revenue-${range}-${Date.now()}.csv`,
    );
    toast({
      title: "Export complete",
      description: `Exported ${filteredRows.length} add-on economics rows to CSV.`,
    });
  };

  const columns: Column<AddonEconomicsRow>[] = [
    {
      key: "addon",
      header: "Add-on / Risk Tier",
      cell: (r) => {
        const Icon = entitlementIcon(r.product.entitlementType);
        return (
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 rounded-md bg-muted/60 p-1.5">
              <Icon className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <div className="flex flex-col items-start gap-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-foreground">
                  {r.product.name}
                </span>
                <StatusBadge tone={r.product.enabled ? "success" : "muted"}>
                  {r.product.enabled ? "Enabled" : "Disabled"}
                </StatusBadge>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusBadge tone={tierTone(r.riskTier)}>
                  {r.riskLabel}
                </StatusBadge>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {r.product.entitlementType}
                </span>
              </div>
            </div>
          </div>
        );
      },
      sortValue: (r) => r.product.name,
    },
    {
      key: "priceAttach",
      header: "Price / Attach %",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5 tabular-nums">
          <div className="flex items-center gap-1">
            <span className="font-mono text-xs font-semibold">
              {formatCurrency(r.product.price, currency)}
            </span>
            {r.suggestedMinPriceUsd > r.product.price ? (
              <Badge
                variant="outline"
                className="border-amber-500/40 px-1 py-0 font-mono text-[9px] text-amber-700 dark:text-amber-400"
              >
                min {formatCurrency(r.suggestedMinPriceUsd, currency)}
              </Badge>
            ) : null}
          </div>
          <span className="text-[10px] text-muted-foreground">
            {r.attachRatePct}% attach · {r.orders} ord ({r.unitsSold}u)
          </span>
        </div>
      ),
      sortValue: (r) => r.attachRatePct,
      numeric: true,
    },
    {
      key: "revenue",
      header: "Net Add-on Revenue",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5 tabular-nums">
          <span className="font-mono text-xs font-semibold text-foreground">
            {formatCurrency(r.netAddonRevenueUsd, currency)}
          </span>
          <span className="text-[10px] text-muted-foreground">
            {r.liveOrders > 0 ? `${r.liveOrders} live` : "cohort"}
            {r.refundedRevenueUsd > 0
              ? ` · -${formatCompact(r.refundedRevenueUsd)} ref`
              : ""}
          </span>
        </div>
      ),
      sortValue: (r) => r.netAddonRevenueUsd,
      numeric: true,
    },
    {
      key: "riskCost",
      header: "Risk Cost / Payouts",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5 tabular-nums">
          <span
            className={cn(
              "font-mono text-xs font-semibold",
              r.estimatedRiskCostUsd > r.netAddonRevenueUsd
                ? "text-rose-700 dark:text-rose-400"
                : r.estimatedRiskCostUsd > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400",
            )}
          >
            {r.estimatedRiskCostUsd > 0
              ? `-${formatCurrency(r.estimatedRiskCostUsd, currency)}`
              : "$0"}
          </span>
          <span className="text-[10px] text-muted-foreground">
            Paid {formatCompact(r.holderDisbursedPayoutsUsd)} ·{" "}
            {r.holderBreachRatePct}% br
          </span>
        </div>
      ),
      sortValue: (r) => r.estimatedRiskCostUsd,
      numeric: true,
    },
    {
      key: "netAdjusted",
      header: "Risk-Adjusted Net",
      cell: (r) => (
        <div className="flex flex-col items-end gap-0.5 tabular-nums">
          <span
            className={cn(
              "font-mono text-xs font-semibold",
              r.riskAdjustedNetUsd >= 0
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-rose-700 dark:text-rose-400",
            )}
          >
            {r.riskAdjustedNetUsd >= 0 ? "+" : ""}
            {formatCurrency(r.riskAdjustedNetUsd, currency)}
          </span>
          <Badge
            variant="outline"
            className={cn(
              "font-mono text-[10px]",
              r.riskAdjustedMarginPct >= ops.policy.minNetMarginFloorPct + 15
                ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                : r.riskAdjustedMarginPct >= ops.policy.minNetMarginFloorPct
                  ? "border-amber-500/40 text-amber-700 dark:text-amber-400"
                  : "border-rose-500/50 text-rose-700 dark:text-rose-400",
            )}
          >
            M {r.riskAdjustedMarginPct}%
          </Badge>
        </div>
      ),
      sortValue: (r) => r.riskAdjustedNetUsd,
      numeric: true,
    },
    {
      key: "health",
      header: "Health / Control",
      cell: (r) => {
        const hm = healthMeta(r.health);
        return (
          <div className="flex flex-col items-start gap-1">
            <StatusBadge tone={hm.tone}>{hm.label}</StatusBadge>
            {r.governanceAction ? (
              <StatusBadge
                tone={ADDON_GOVERNANCE_META[r.governanceAction.tag].tone}
              >
                {ADDON_GOVERNANCE_META[r.governanceAction.tag].shortLabel}
              </StatusBadge>
            ) : (
              <span className="max-w-[155px] truncate text-[10px] text-muted-foreground">
                {r.healthNote}
              </span>
            )}
          </div>
        );
      },
      sortValue: (r) =>
        r.health === "dilutive" ? 2 : r.health === "watch" ? 1 : 0,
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
            onClick={() => setInspectId(r.product.id)}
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
          {r.product.enabled ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-rose-500/40 px-2 text-[11px] text-rose-700 hover:text-rose-800 dark:text-rose-400"
              disabled={!canConfigure}
              onClick={() => openControlDialog(r, "disable_addon")}
            >
              <PauseCircle className="h-3 w-3" />
              Disable
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-emerald-500/40 px-2 text-[11px] text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
              disabled={!canConfigure}
              onClick={() => handleToggleEnabled(r, true)}
            >
              <PlayCircle className="h-3 w-3" />
              Enable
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
        title="Add-on Revenue & Risk"
        description="Net add-on economics paired with adverse-selection payout risk — evaluates whether rule-relaxing upgrades stay accretive after tail payouts."
        icon={PackagePlus}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={range}
              onValueChange={(v) => setRange(v as AddonDateRange)}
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
              Risk Model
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
              permission is required to re-price, disable/enable add-ons, or
              modify risk attribution weights.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Active Add-ons"
            value={`${report.enabledProducts} / ${report.totalProducts}`}
            deltaLabel={`${report.accretiveCount} accretive · ${report.dilutiveCount} dilutive`}
            icon={PackagePlus}
            tone={report.dilutiveCount > 0 ? "negative" : "default"}
          />
          <MetricCard
            label="Net Add-on Revenue"
            value={formatCurrency(report.totalNetAddonRevenueUsd, currency)}
            deltaLabel={`${report.totalOrders} orders · ${report.blendedAttachRatePct}% attach`}
            icon={Wallet}
            tone="positive"
          />
          <MetricCard
            label="Attributed Risk Cost"
            value={formatCurrency(report.totalEstimatedRiskCostUsd, currency)}
            deltaLabel={`${ops.policy.payoutAttributionWeightPct}% base payout weight`}
            icon={ShieldAlert}
            tone={report.totalEstimatedRiskCostUsd > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Risk-Adjusted Net"
            value={`${report.totalRiskAdjustedNetUsd >= 0 ? "+" : ""}${formatCurrency(report.totalRiskAdjustedNetUsd, currency)}`}
            deltaLabel={`Net margin ${report.overallRiskAdjustedMarginPct}%`}
            icon={TrendingUp}
            tone={
              report.overallRiskAdjustedMarginPct >=
              ops.policy.minNetMarginFloorPct
                ? "positive"
                : "negative"
            }
          />
          <MetricCard
            label={report.mostDilutiveAddon ? "Most Dilutive" : "Top Earner"}
            value={
              (report.mostDilutiveAddon ?? report.topRevenueAddon)?.product
                .name ?? "—"
            }
            deltaLabel={
              report.mostDilutiveAddon
                ? `M ${report.mostDilutiveAddon.riskAdjustedMarginPct}% · min ${formatCurrency(report.mostDilutiveAddon.suggestedMinPriceUsd, currency)}`
                : report.topRevenueAddon
                  ? formatCurrency(
                      report.topRevenueAddon.netAddonRevenueUsd,
                      currency,
                    )
                  : "No sales"
            }
            icon={ShieldCheck}
            tone={report.mostDilutiveAddon ? "negative" : "default"}
          />
        </div>

        {/* Interactive Chart + Connected Desks Panel */}
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="rounded-lg border bg-card p-4 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Add-on Unit Economics Comparison
                </p>
                <p className="text-xs text-muted-foreground">
                  {chartMode === "revenue"
                    ? "Net collected add-on fees after refunds."
                    : chartMode === "net"
                      ? "Net add-on revenue minus attributed adverse-selection payout cost."
                      : "Estimated incremental payout liability weighted by rule-relaxation risk."}
                </p>
              </div>
              <div className="flex items-center rounded-md border bg-muted/30 p-0.5">
                <Button
                  size="sm"
                  variant={chartMode === "net" ? "default" : "ghost"}
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setChartMode("net")}
                >
                  Risk-Adj Net
                </Button>
                <Button
                  size="sm"
                  variant={chartMode === "revenue" ? "default" : "ghost"}
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setChartMode("revenue")}
                >
                  Net Revenue
                </Button>
                <Button
                  size="sm"
                  variant={chartMode === "risk_cost" ? "default" : "ghost"}
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setChartMode("risk_cost")}
                >
                  Risk Cost
                </Button>
              </div>
            </div>
            <BarSeries
              data={chartData}
              xKey="addon"
              yKey="value"
              color="var(--brand-primary)"
              height={200}
              formatValue={(v) => formatCurrency(v, currency)}
              label={`Add-on comparison by ${chartMode}`}
            />
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-4">
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Adverse-Selection Triage
                </p>
                <p className="text-xs text-muted-foreground">
                  Live sync with Add-on Entitlements catalog ({report.totalProducts} SKUs).
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {report.accretiveCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Accretive</p>
                </div>
                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-amber-700 dark:text-amber-400">
                    {report.watchCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Watch</p>
                </div>
                <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-2 text-center">
                  <p className="font-mono text-base font-bold text-rose-700 dark:text-rose-400">
                    {report.dilutiveCount}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Dilutive</p>
                </div>
              </div>

              <div className="space-y-1.5 rounded-md border bg-muted/20 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Excluded payouts</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {report.excludedPayoutsCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Units sold</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatCompact(report.totalUnits)}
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
                  onClick={() => navigate("add-on-entitlements")}
                >
                  Entitlements <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("challenge-marketplace")}
                >
                  Marketplace <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("pre-payout-audit")}
                >
                  Pre-Payout Audit <ArrowUpRight className="h-3 w-3" />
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
                  onClick={() => navigate("risk-group-vs-payouts")}
                >
                  Group vs Payouts <ArrowUpRight className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => navigate("risk-label-vs-payouts")}
                >
                  Label vs Payouts <ArrowUpRight className="h-3 w-3" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Unified Filter & Sort Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-2.5">
          <div className="relative w-full md:w-64">
            <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search add-on, entitlement…"
              className="h-8 ps-8 text-xs"
              aria-label="Search add-ons"
            />
          </div>

          <Select
            value={tierFilter}
            onValueChange={(v) => setTierFilter(v as "all" | AddonRiskTier)}
          >
            <SelectTrigger
              className="h-8 w-[145px] text-xs"
              aria-label="Filter by risk tier"
            >
              <SelectValue placeholder="Risk tier" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tiers</SelectItem>
              <SelectItem value="rule_relaxing">Rule-Relaxing</SelectItem>
              <SelectItem value="liquidity">Liquidity / SLA</SelectItem>
              <SelectItem value="service">Pure Service</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={healthFilter}
            onValueChange={(v) => setHealthFilter(v as "all" | AddonHealth)}
          >
            <SelectTrigger
              className="h-8 w-[130px] text-xs"
              aria-label="Filter by health"
            >
              <SelectValue placeholder="Health" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All health</SelectItem>
              <SelectItem value="dilutive">Dilutive</SelectItem>
              <SelectItem value="watch">Watch</SelectItem>
              <SelectItem value="accretive">Accretive</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={enabledFilter}
            onValueChange={(v) =>
              setEnabledFilter(v as "all" | "enabled" | "disabled")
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
              <SelectItem value="enabled">Enabled</SelectItem>
              <SelectItem value="disabled">Disabled</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sortKey}
            onValueChange={(v) => setSortKey(v as AddonSortKey)}
          >
            <SelectTrigger
              className="h-8 w-[175px] text-xs"
              aria-label="Sort add-ons"
            >
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="revenue">Sort: Net revenue</SelectItem>
              <SelectItem value="net_margin">Sort: Lowest margin</SelectItem>
              <SelectItem value="attach_rate">Sort: Attach rate %</SelectItem>
              <SelectItem value="payouts">Sort: Holder payouts</SelectItem>
              <SelectItem value="breach_rate">Sort: Breach rate %</SelectItem>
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
                setTierFilter("all");
                setHealthFilter("all");
                setEnabledFilter("all");
                setSortKey("revenue");
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </Button>
          ) : null}

          <span className="ms-auto text-xs text-muted-foreground">
            {filteredRows.length} of {report.totalProducts} add-ons
          </span>
        </div>

        {/* Add-on Economics Table (no duplicate searchableText) */}
        <div className="rounded-lg border bg-card">
          <DataTable
            columns={columns}
            data={filteredRows}
            rowKey={(r) => r.product.id}
            pageSize={10}
            emptyTitle="No add-ons match your filters"
            emptyDescription="Adjust tier, health, status, or search filters to view add-on economics."
          />
        </div>

        <p className="text-xs text-muted-foreground">
          Add-ons sync live with the entitlement catalog (
          <span className="font-mono">add-on-entitlements</span>). Live
          purchases merge cleanly with historical cohort baselines without
          duplication. Attributed risk cost scales holder disbursed payouts by{" "}
          {ops.policy.payoutAttributionWeightPct}% × each entitlement&apos;s
          adverse-selection multiplier (0.0x pure service → 1.35x extended
          drawdown).
        </p>
      </PageContent>

      {/* Dialog 1: Add-on Holder & Risk Inspector */}
      <Dialog
        open={!!inspectRow}
        onOpenChange={(open) => {
          if (!open) setInspectId(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          {inspectRow ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>{inspectRow.product.name}</span>
                  <StatusBadge tone={healthMeta(inspectRow.health).tone}>
                    {healthMeta(inspectRow.health).label}
                  </StatusBadge>
                  <StatusBadge tone={tierTone(inspectRow.riskTier)}>
                    {inspectRow.riskLabel}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription>
                  {inspectRow.product.description} · {inspectRow.riskSummary}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Net Revenue
                    </p>
                    <p className="font-mono text-sm font-semibold">
                      {formatCurrency(inspectRow.netAddonRevenueUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {inspectRow.orders} ord · {inspectRow.attachRatePct}% attach
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Attributed Risk Cost
                    </p>
                    <p className="font-mono text-sm font-semibold text-amber-700 dark:text-amber-400">
                      -{formatCurrency(inspectRow.estimatedRiskCostUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Paid {formatCompact(inspectRow.holderDisbursedPayoutsUsd)}
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Risk-Adj Net
                    </p>
                    <p
                      className={cn(
                        "font-mono text-sm font-semibold",
                        inspectRow.riskAdjustedNetUsd >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400",
                      )}
                    >
                      {inspectRow.riskAdjustedNetUsd >= 0 ? "+" : ""}
                      {formatCurrency(inspectRow.riskAdjustedNetUsd, currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Margin {inspectRow.riskAdjustedMarginPct}%
                    </p>
                  </div>
                  <div className="rounded-md border p-2">
                    <p className="text-[10px] uppercase text-muted-foreground">
                      Pricing / Breaches
                    </p>
                    <p className="font-mono text-sm font-semibold">
                      {formatCurrency(inspectRow.product.price, currency)}
                      {inspectRow.suggestedMinPriceUsd > inspectRow.product.price
                        ? ` → ${formatCurrency(inspectRow.suggestedMinPriceUsd, currency)}`
                        : ""}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Breach rate {inspectRow.holderBreachRatePct}%
                    </p>
                  </div>
                </div>

                {inspectRow.governanceAction ? (
                  <div className="rounded-md border bg-muted/25 p-2.5 text-xs">
                    <span className="font-semibold">
                      Active Control:{" "}
                      {ADDON_GOVERNANCE_META[inspectRow.governanceAction.tag].label}
                    </span>{" "}
                    by {inspectRow.governanceAction.actor} —{" "}
                    <span className="text-muted-foreground">
                      {inspectRow.governanceAction.reason}
                    </span>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-foreground">
                    Add-on Holders ({inspectRow.holders.length})
                  </p>
                  <div className="max-h-56 overflow-y-auto rounded-md border p-2">
                    {inspectRow.holders.length === 0 ? (
                      <p className="p-2 text-xs text-muted-foreground">
                        No {term("trader").toLowerCase()}s hold this add-on in the
                        selected date range.
                      </p>
                    ) : (
                      inspectRow.holders.map((h) => (
                        <div
                          key={`${h.source}-${h.trader.id}`}
                          className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-xs odd:bg-muted/30"
                        >
                          <div className="flex flex-col items-start">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  navigate("trader-detail", { id: h.trader.id })
                                }
                                className="font-medium text-foreground hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                              >
                                {h.trader.name}
                              </button>
                              <Badge variant="outline" className="px-1 py-0 text-[9px]">
                                {h.source === "live_purchase" ? "LIVE" : "COHORT"}
                              </Badge>
                            </div>
                            <span className="text-[10px] text-muted-foreground">
                              {h.trader.email} · {h.units}u
                              {h.isFunded ? " · funded" : ""}
                              {h.isBreached ? " · breached" : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                            <span className="text-muted-foreground">
                              Fee {formatCurrency(h.grossRevenueUsd - h.refundedUsd, currency)}
                            </span>
                            <span>
                              Paid {formatCurrency(h.disbursedPayoutsUsd, currency)}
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
                  onClick={() => navigate("add-on-entitlements")}
                >
                  Manage Entitlements
                  <ArrowUpRight className="ms-1 h-3 w-3" />
                </Button>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setInspectId(null)}
                  >
                    Close
                  </Button>
                  <Button
                    size="sm"
                    disabled={!canConfigure}
                    onClick={() => {
                      const target = inspectRow;
                      setInspectId(null);
                      openControlDialog(target);
                    }}
                  >
                    Apply Control / Re-Price
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Governance Control, Re-Price & Disable */}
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
            <DialogTitle>Add-on Risk Control</DialogTitle>
            <DialogDescription>
              {controlTarget
                ? `Apply an audited pricing, routing, or kill-switch control to ${controlTarget.product.name}.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="ao-control-select" className="text-xs">
                Control Action
              </Label>
              <Select
                value={controlTag}
                onValueChange={(v) => setControlTag(v as AddonGovernanceTag)}
              >
                <SelectTrigger id="ao-control-select" className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ADDON_GOVERNANCE_ORDER.map((tag) => (
                    <SelectItem key={tag} value={tag}>
                      {ADDON_GOVERNANCE_META[tag].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {ADDON_GOVERNANCE_META[controlTag].description}
              </p>
            </div>

            {controlTag === "reprice_up" && controlTarget ? (
              <div className="space-y-1">
                <Label htmlFor="ao-new-price" className="text-xs">
                  New Live Unit Price ({currency})
                </Label>
                <Input
                  id="ao-new-price"
                  type="number"
                  step="1"
                  min="1"
                  value={controlPrice}
                  onChange={(e) => setControlPrice(e.target.value)}
                  className="h-9 text-xs tabular-nums"
                />
                <p className="text-[10px] text-muted-foreground">
                  Current: {formatCurrency(controlTarget.product.price, currency)} ·
                  Suggested break-even min:{" "}
                  {formatCurrency(controlTarget.suggestedMinPriceUsd, currency)}.
                </p>
              </div>
            ) : null}

            {controlTag === "disable_addon" && controlTarget?.product.enabled ? (
              <div className="flex items-center gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-900 dark:text-rose-200">
                <PauseCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>
                  Saving will immediately disable{" "}
                  <strong>{controlTarget.product.name}</strong> in the live
                  add-on entitlement catalog.
                </span>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="ao-control-reason" className="text-xs">
                Mandatory Audit Rationale (min 8 chars)
              </Label>
              <Textarea
                id="ao-control-reason"
                value={controlReason}
                onChange={(e) => {
                  setControlReason(e.target.value);
                  if (controlError) setControlError(null);
                }}
                placeholder="Document adverse-selection margin finding, break-even price calc, or approval…"
                className="min-h-[84px] text-xs"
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

      {/* Dialog 3: Adverse-Selection Risk Model Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add-on Risk Attribution Model</DialogTitle>
            <DialogDescription>
              Tune how disbursed payouts attribute as incremental risk cost on
              rule-relaxing add-ons.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="ao-attr-weight" className="text-xs">
                Base Payout Attribution Weight (%)
              </Label>
              <Input
                id="ao-attr-weight"
                type="number"
                step="1"
                min="0"
                max="60"
                disabled={!canConfigure}
                value={draftPolicy.payoutAttributionWeightPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    payoutAttributionWeightPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
              <p className="text-[10px] text-muted-foreground">
                Default {DEFAULT_ADDON_RISK_POLICY.payoutAttributionWeightPct}%
                × multiplier (0.0x service, 0.35x express, 0.8x weekend, 1.15x
                leverage, 1.35x ext. DD).
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ao-min-margin" className="text-xs">
                Minimum Risk-Adjusted Margin Floor (%)
              </Label>
              <Input
                id="ao-min-margin"
                type="number"
                step="1"
                min="-20"
                max="85"
                disabled={!canConfigure}
                value={draftPolicy.minNetMarginFloorPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    minNetMarginFloorPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="ao-breach-warn" className="text-xs">
                Holder Breach Rate Warning (%)
              </Label>
              <Input
                id="ao-breach-warn"
                type="number"
                step="1"
                min="10"
                max="95"
                disabled={!canConfigure}
                value={draftPolicy.maxHolderBreachRateWarnPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    maxHolderBreachRateWarnPct: Number(e.target.value),
                  }))
                }
                className="h-9 text-xs tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="ao-refund-cap" className="text-xs">
                Refund Drag Warning (%)
              </Label>
              <Input
                id="ao-refund-cap"
                type="number"
                step="1"
                min="1"
                max="50"
                disabled={!canConfigure}
                value={draftPolicy.refundDragCapPct}
                onChange={(e) =>
                  setDraftPolicy((p) => ({
                    ...p,
                    refundDragCapPct: Number(e.target.value),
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
                Save Model
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
