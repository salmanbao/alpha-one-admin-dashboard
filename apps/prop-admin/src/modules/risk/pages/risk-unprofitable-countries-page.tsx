"use client";

/**
 * Risk — Unprofitable Countries Page (`?view=risk-unprofitable-countries`).
 *
 * Regional profitability & geo-risk command desk:
 * - Tiered account-size fee revenue estimates aligned to the selected date range
 * - Separates realized payouts, pending liability, and rejected/failed payouts
 * - Diagnoses whale-skewed regions, abuse hotspots, sharp cohorts, & low samples
 * - Persisted regional guardrails synced live with KYC Restricted Jurisdictions
 * - Top-earner deep-dive inspector with clickable trader profile drill-through
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Download,
  Eye,
  Filter,
  Globe,
  Lock,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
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
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import {
  addBlockedCountry,
  getKycBlacklistState,
  removeBlockedCountry,
  useKycBlacklistVersion,
} from "@/lib/kyc-blacklist-store";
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
import { cn } from "@/lib/utils";
import {
  DEFAULT_COUNTRY_THRESHOLD_POLICY,
  buildCountriesCsvRows,
  buildUnprofitableCountriesReport,
  classificationLabel,
  filterAndSortCountries,
  guardrailLabel,
  validateCountryThresholdPolicy,
  validateGuardrailNote,
  type CountryDateRange,
  type CountryGuardrailAction,
  type CountryProfitabilityRecord,
  type CountryRiskClassification,
  type CountrySortKey,
  type CountryThresholdPolicy,
  type CountryViewScope,
} from "../risk-unprofitable-countries-logic";
import {
  clearCountryGuardrail,
  resetCountryThresholdPolicy,
  setCountryGuardrail,
  updateCountryThresholdPolicy,
  useUnprofitableCountriesOpsState,
} from "../risk-unprofitable-countries-ops-store";

function classificationTone(
  c: CountryRiskClassification,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (c) {
    case "abuse_hotspot":
      return "danger";
    case "whale_skewed":
      return "warning";
    case "sharp_cohort":
      return "info";
    case "margin_watch":
      return "warning";
    case "healthy":
      return "success";
    case "low_sample":
    default:
      return "muted";
  }
}

function guardrailTone(
  g: CountryGuardrailAction,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (g) {
    case "geo_blocked":
      return "danger";
    case "payout_cap_abook":
      return "warning";
    case "enhanced_kyc":
      return "info";
    case "normal":
    default:
      return "muted";
  }
}

type ChartMetric = "ratio" | "payouts" | "loss";

export function RiskUnprofitableCountriesPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Officer";

  const blacklistVersion = useKycBlacklistVersion();
  const ops = useUnprofitableCountriesOpsState();

  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);
  const challenges = useMemo(() => getTenantChallenges(tid), [tid]);
  const payouts = useMemo(() => getTenantPayouts(tid), [tid]);
  const breaches = useMemo(() => getTenantBreaches(tid), [tid]);

  const blockedCountries = useMemo(() => {
    void blacklistVersion;
    return getKycBlacklistState().blockedCountries;
  }, [blacklistVersion]);

  // Unified filters & chart mode
  const [dateRange, setDateRange] = useState<CountryDateRange>("all");
  const [scope, setScope] = useState<CountryViewScope>("all");
  const [search, setSearch] = useState("");
  const [regionFilter, setRegionFilter] = useState("all");
  const [classificationFilter, setClassificationFilter] = useState<
    "all" | CountryRiskClassification
  >("all");
  const [guardrailFilter, setGuardrailFilter] = useState<
    "all" | CountryGuardrailAction
  >("all");
  const [sortKey, setSortKey] = useState<CountrySortKey>("net_pnl_asc");
  const [chartMetric, setChartMetric] = useState<ChartMetric>("ratio");

  const report = useMemo(
    () =>
      buildUnprofitableCountriesReport({
        traders,
        accounts,
        challenges,
        payouts,
        breaches,
        blockedCountries,
        overridesByCountry: ops.overridesByCountry,
        policy: ops.policy,
        dateRange,
      }),
    [
      traders,
      accounts,
      challenges,
      payouts,
      breaches,
      blockedCountries,
      ops.overridesByCountry,
      ops.policy,
      dateRange,
    ],
  );

  const uniqueRegions = useMemo(() => {
    const s = new Set<string>();
    for (const c of report.allCountries) s.add(c.region);
    return Array.from(s).sort();
  }, [report.allCountries]);

  const filtered = useMemo(
    () =>
      filterAndSortCountries(report.allCountries, {
        scope,
        search,
        region: regionFilter,
        classification: classificationFilter,
        guardrail: guardrailFilter,
        sortKey,
        policy: ops.policy,
      }),
    [
      report.allCountries,
      scope,
      search,
      regionFilter,
      classificationFilter,
      guardrailFilter,
      sortKey,
      ops.policy,
    ],
  );

  // Plain objects for BarSeries to avoid SeriesPoint TS2322
  const chartData = useMemo(() => {
    const base = [...report.allCountries]
      .sort((a, b) => {
        if (chartMetric === "payouts") {
          return b.effectivePayoutsUsd - a.effectivePayoutsUsd;
        }
        if (chartMetric === "loss") {
          return a.netPnlUsd - b.netPnlUsd;
        }
        return b.payoutToRevenueRatioPct - a.payoutToRevenueRatioPct;
      })
      .slice(0, 8);

    return base.map((c) => ({
      country: c.countryCode,
      value:
        chartMetric === "payouts"
          ? Math.round(c.effectivePayoutsUsd)
          : chartMetric === "loss"
            ? Math.round(Math.max(0, -c.netPnlUsd))
            : Math.round(c.payoutToRevenueRatioPct),
    }));
  }, [report.allCountries, chartMetric]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    scope !== "all" ||
    regionFilter !== "all" ||
    classificationFilter !== "all" ||
    guardrailFilter !== "all" ||
    dateRange !== "all" ||
    sortKey !== "net_pnl_asc";

  function clearFilters() {
    setSearch("");
    setScope("all");
    setRegionFilter("all");
    setClassificationFilter("all");
    setGuardrailFilter("all");
    setDateRange("all");
    setSortKey("net_pnl_asc");
  }

  // Dialog states
  const [inspectCode, setInspectCode] = useState<string | null>(null);
  const [guardrailCode, setGuardrailCode] = useState<string | null>(null);
  const [guardrailAction, setGuardrailAction] =
    useState<CountryGuardrailAction>("enhanced_kyc");
  const [guardrailCapInput, setGuardrailCapInput] = useState("");
  const [guardrailNote, setGuardrailNote] = useState("");
  const [guardrailError, setGuardrailError] = useState<string | null>(null);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState<CountryThresholdPolicy>(
    ops.policy,
  );
  const [policyError, setPolicyError] = useState<string | null>(null);

  const inspectedCountry = useMemo(
    () =>
      report.allCountries.find((c) => c.countryCode === inspectCode) ?? null,
    [report.allCountries, inspectCode],
  );

  const guardrailTarget = useMemo(
    () =>
      report.allCountries.find((c) => c.countryCode === guardrailCode) ?? null,
    [report.allCountries, guardrailCode],
  );

  function openGuardrailDialog(country: CountryProfitabilityRecord) {
    setGuardrailCode(country.countryCode);
    setGuardrailAction(
      country.activeGuardrail !== "normal"
        ? country.activeGuardrail
        : country.recommendedAction !== "normal"
          ? country.recommendedAction
          : "enhanced_kyc",
    );
    setGuardrailCapInput(
      country.maxAllocationUsd ? String(country.maxAllocationUsd) : "",
    );
    setGuardrailNote(country.guardrailNote ?? "");
    setGuardrailError(null);
  }

  function handleSaveGuardrail() {
    if (!guardrailTarget || !canConfigure) return;
    const err = validateGuardrailNote(guardrailNote);
    if (err) {
      setGuardrailError(err);
      return;
    }

    const parsedCap = Number(guardrailCapInput);
    const maxAllocationUsd =
      guardrailAction === "payout_cap_abook" &&
      Number.isFinite(parsedCap) &&
      parsedCap > 0
        ? Math.round(parsedCap)
        : undefined;

    // Sync geo-block directly with KYC Restricted Jurisdictions store.
    if (guardrailAction === "geo_blocked") {
      if (!guardrailTarget.isBlockedInKycBlacklist) {
        addBlockedCountry(guardrailTarget.countryName);
      }
    } else if (guardrailTarget.isBlockedInKycBlacklist) {
      removeBlockedCountry(guardrailTarget.countryName);
      removeBlockedCountry(guardrailTarget.countryCode);
    }

    setCountryGuardrail({
      countryCode: guardrailTarget.countryCode,
      countryName: guardrailTarget.countryName,
      action: guardrailAction,
      maxAllocationUsd,
      note: guardrailNote.trim(),
      actor,
    });

    setGuardrailCode(null);
    setGuardrailNote("");
    setGuardrailError(null);
    toast({
      title: `Guardrail updated for ${guardrailTarget.countryName}`,
      description:
        guardrailAction === "geo_blocked"
          ? "Country geo-blocked and synced with KYC Restricted Jurisdictions."
          : `Set to ${guardrailLabel(guardrailAction)} and written to audit log.`,
    });
  }

  function handleResetGuardrail(country: CountryProfitabilityRecord) {
    if (!canConfigure) return;
    if (country.isBlockedInKycBlacklist) {
      removeBlockedCountry(country.countryName);
      removeBlockedCountry(country.countryCode);
    }
    clearCountryGuardrail(country.countryCode, country.countryName, actor);
    setGuardrailCode(null);
    setGuardrailError(null);
    toast({
      title: `Cleared guardrail for ${country.countryName}`,
      description: "Restored to Normal monitoring and synced with KYC blacklist.",
    });
  }

  function openPolicyDialog() {
    setPolicyDraft(ops.policy);
    setPolicyError(null);
    setPolicyOpen(true);
  }

  function handleSavePolicy() {
    if (!canConfigure) return;
    const err = validateCountryThresholdPolicy(policyDraft);
    if (err) {
      setPolicyError(err);
      return;
    }
    updateCountryThresholdPolicy(policyDraft, actor);
    setPolicyOpen(false);
    setPolicyError(null);
    toast({
      title: "Regional threshold policy saved",
      description: `Watchlist ${policyDraft.watchlistRatioPct}% · Critical ${policyDraft.criticalRatioPct}% · Min sample ${policyDraft.minTradersForAction}.`,
    });
  }

  function handleResetPolicy() {
    if (!canConfigure) return;
    resetCountryThresholdPolicy(actor);
    setPolicyDraft(DEFAULT_COUNTRY_THRESHOLD_POLICY);
    setPolicyError(null);
    toast({
      title: "Threshold policy reset",
      description: "Restored default regional profitability thresholds.",
    });
  }

  function handleExportCsv() {
    const rows = buildCountriesCsvRows(filtered);
    exportToCsv(`risk-unprofitable-countries-${tid}.csv`, rows);
    toast({
      title: "Export complete",
      description: `Exported ${rows.length} country rows to CSV.`,
    });
  }

  const columns: Column<CountryProfitabilityRecord>[] = [
    {
      key: "country",
      header: "Country",
      cell: (r) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-[10px]">
              {r.countryCode}
            </Badge>
            <span className="text-xs font-medium text-foreground">
              {r.countryName}
            </span>
          </div>
          <div className="text-[10px] text-muted-foreground">{r.region}</div>
        </div>
      ),
      sortValue: (r) => r.countryName,
    },
    {
      key: "cohort",
      header: "Cohort",
      cell: (r) => (
        <div className="space-y-0.5 text-xs">
          <div className="font-medium tabular-nums">
            {r.tradersCount} trader{r.tradersCount === 1 ? "" : "s"} ·{" "}
            {r.fundedConversionPct}% funded
          </div>
          <div className="text-[10px] text-muted-foreground tabular-nums">
            {r.accountsCount} acct{r.accountsCount === 1 ? "" : "s"} ·{" "}
            {r.breachesCount} breach{r.breachesCount === 1 ? "" : "es"} (
            {r.breachRatePct}%)
          </div>
        </div>
      ),
      sortValue: (r) => r.tradersCount,
    },
    {
      key: "revenueVsPayouts",
      header: "Est. Fees vs. Payouts",
      numeric: true,
      cell: (r) => (
        <div className="space-y-0.5 text-right tabular-nums">
          <div className="text-xs font-medium">
            {formatCurrency(r.estimatedRevenueUsd, currency)} /{" "}
            <span className="text-foreground">
              {formatCurrency(r.effectivePayoutsUsd, currency)}
            </span>
          </div>
          <div className="text-[10px] text-muted-foreground">
            Paid {formatCurrency(r.realizedPayoutsUsd, currency)}
            {r.pendingLiabilityUsd > 0
              ? ` · Pending ${formatCurrency(r.pendingLiabilityUsd, currency)}`
              : ""}
            {r.rejectedPayoutsCount > 0
              ? ` · ${r.rejectedPayoutsCount} rej.`
              : ""}
          </div>
        </div>
      ),
      sortValue: (r) => r.effectivePayoutsUsd,
    },
    {
      key: "netPnl",
      header: "Net PnL / Ratio",
      numeric: true,
      cell: (r) => (
        <div className="space-y-0.5 text-right tabular-nums">
          <div
            className={cn(
              "text-xs font-semibold",
              r.netPnlUsd < 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-emerald-600 dark:text-emerald-400",
            )}
          >
            {r.netPnlUsd < 0 ? "−" : "+"}
            {formatCurrency(Math.abs(r.netPnlUsd), currency)}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {r.payoutToRevenueRatioPct}% payout/fee
          </div>
        </div>
      ),
      sortValue: (r) => r.netPnlUsd,
    },
    {
      key: "diagnosis",
      header: "Diagnosis & Whale %",
      cell: (r) => (
        <div className="space-y-1">
          <StatusBadge tone={classificationTone(r.classification)}>
            {classificationLabel(r.classification)}
          </StatusBadge>
          <div className="text-[10px] text-muted-foreground tabular-nums">
            Top 1 share: {r.topEarnerSharePct}%
            {r.isWhaleSkewed ? " (whale)" : ""}
          </div>
        </div>
      ),
      sortValue: (r) => r.topEarnerSharePct,
    },
    {
      key: "guardrail",
      header: "Active Guardrail",
      cell: (r) => (
        <div className="space-y-0.5">
          <StatusBadge tone={guardrailTone(r.activeGuardrail)}>
            {guardrailLabel(r.activeGuardrail)}
          </StatusBadge>
          {r.isBlockedInKycBlacklist ? (
            <div className="text-[10px] text-rose-600 dark:text-rose-400">
              KYC Blacklist synced
            </div>
          ) : r.maxAllocationUsd ? (
            <div className="text-[10px] text-muted-foreground tabular-nums">
              Cap {formatCurrency(r.maxAllocationUsd, currency)}
            </div>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.activeGuardrail,
    },
    {
      key: "actions",
      header: "Actions",
      numeric: true,
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setInspectCode(r.countryCode);
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            Inspect
          </Button>
          <Button
            size="sm"
            variant={r.recommendedAction !== "normal" && r.activeGuardrail === "normal" ? "outline" : "ghost"}
            className="h-7 gap-1 px-2 text-xs"
            disabled={!canConfigure}
            onClick={(e) => {
              e.stopPropagation();
              openGuardrailDialog(r);
            }}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Guardrail
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Unprofitable Countries"
        description="Tiered fee revenue vs. realized & pending payouts by jurisdiction, with whale-skew diagnostics and live KYC geo-blocking."
        icon={Globe}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={openPolicyDialog}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Threshold Policy
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={() => navigate("risk-hub")}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Risk Hub
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canConfigure ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Read-only access — <strong>risk.configure</strong> permission is required
              to modify threshold policy or apply country guardrails / geo-blocks.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Unprofitable Regions"
            value={report.unprofitableCountriesCount}
            icon={Globe}
            tone={report.unprofitableCountriesCount > 0 ? "warning" : "positive"}
            deltaLabel={`${report.watchlistCountriesCount} on watchlist (≥ ${ops.policy.watchlistRatioPct}%)`}
          />
          <MetricCard
            label="Regional Net Loss"
            value={
              report.totalNetLossUsd < 0
                ? `−${formatCurrency(Math.abs(report.totalNetLossUsd), currency)}`
                : formatCurrency(0, currency)
            }
            icon={TrendingDown}
            tone={report.totalNetLossUsd < 0 ? "negative" : "positive"}
            deltaLabel={
              report.worstCountry
                ? `Worst: ${report.worstCountry.countryCode} (${report.worstCountry.payoutToRevenueRatioPct}%)`
                : "No losing regions"
            }
          />
          <MetricCard
            label="Payout Liability Mix"
            value={formatCurrency(report.totalRealizedPayoutsUsd, currency)}
            icon={Wallet}
            tone={report.totalPendingLiabilityUsd > 0 ? "info" : "default"}
            deltaLabel={`+${formatCurrency(report.totalPendingLiabilityUsd, currency)} pending/approved`}
          />
          <MetricCard
            label="Whale-Skewed Regions"
            value={report.whaleSkewedCountriesCount}
            icon={Users}
            tone={report.whaleSkewedCountriesCount > 0 ? "warning" : "default"}
            deltaLabel={`≥ ${ops.policy.whaleConcentrationThresholdPct}% from top 1 trader`}
          />
          <MetricCard
            label="Active Geo Guardrails"
            value={report.guardedCountriesCount}
            icon={Ban}
            tone={report.guardedCountriesCount > 0 ? "info" : "default"}
            deltaLabel="Synced with KYC Restricted Jurisdictions"
          />
        </div>

        {/* Connected Desks Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Separator orientation="vertical" className="h-4" />
          {[
            { id: "risk-statistics", label: "Risk Statistics" },
            { id: "risk-highest-earners", label: "Highest Earners" },
            { id: "pre-payout-audit", label: "Pre-Payout Audit" },
            { id: "sim-to-live-desk", label: "Sim-to-Live A-Book" },
            { id: "account-ip-addresses", label: "Account IP Addresses" },
            { id: "kyc-risk", label: "KYC Risk & Blacklist" },
          ].map((desk) => (
            <Button
              key={desk.id}
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate(desk.id)}
            >
              {desk.label}
              <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
            </Button>
          ))}
        </div>

        {/* Regional Exposure Chart */}
        {chartData.length > 0 ? (
          <div className="rounded-lg border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Top 8 Countries by{" "}
                  {chartMetric === "ratio"
                    ? "Payout-to-Fee Ratio (%)"
                    : chartMetric === "payouts"
                      ? "Effective Payouts"
                      : "Net Loss Magnitude"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {ops.policy.includePendingLiability
                    ? "Includes pending, approved, and processing payout liabilities."
                    : "Realized paid payouts only (pending liabilities excluded)."}
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-md border bg-muted/30 p-0.5">
                {(
                  [
                    { id: "ratio", label: "Payout Ratio %" },
                    { id: "payouts", label: "Effective Payouts" },
                    { id: "loss", label: "Net Loss" },
                  ] as const
                ).map((tab) => (
                  <Button
                    key={tab.id}
                    size="sm"
                    variant={chartMetric === tab.id ? "secondary" : "ghost"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setChartMetric(tab.id)}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            </div>
            <BarSeries
              data={chartData}
              xKey="country"
              yKey="value"
              color={
                chartMetric === "loss" ? "var(--destructive, #e11d48)" : "var(--brand-primary)"
              }
              height={210}
              formatValue={(v) =>
                chartMetric === "ratio"
                  ? `${v}%`
                  : formatCurrency(v, currency)
              }
              label="Top 8 regional risk metric"
            />
          </div>
        ) : null}

        {/* Unified Filter & Scope Bar */}
        <div className="space-y-3 rounded-lg border bg-card p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Filter className="h-3.5 w-3.5" />
              <span>
                Showing <strong className="text-foreground">{filtered.length}</strong> of{" "}
                <strong className="text-foreground">{report.allCountries.length}</strong>{" "}
                regions
              </span>
            </div>
            {hasActiveFilters ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 gap-1 px-2 text-xs"
                onClick={clearFilters}
              >
                <X className="h-3.5 w-3.5" /> Clear Filters
              </Button>
            ) : null}
          </div>

          <div className="grid gap-2 md:grid-cols-3 lg:grid-cols-7">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search country name, ISO code, region…"
                className="h-8 pl-8 text-xs"
              />
            </div>

            <Select
              value={scope}
              onValueChange={(v) => setScope(v as CountryViewScope)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Scope" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Countries</SelectItem>
                <SelectItem value="watchlist_and_unprofitable">
                  Watchlist + Unprofitable
                </SelectItem>
                <SelectItem value="unprofitable">
                  Unprofitable (≥ {ops.policy.criticalRatioPct}%)
                </SelectItem>
              </SelectContent>
            </Select>

            <Select value={regionFilter} onValueChange={setRegionFilter}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Region" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Regions</SelectItem>
                {uniqueRegions.map((reg) => (
                  <SelectItem key={reg} value={reg}>
                    {reg}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={classificationFilter}
              onValueChange={(v) =>
                setClassificationFilter(v as "all" | CountryRiskClassification)
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Diagnosis" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Diagnoses</SelectItem>
                <SelectItem value="abuse_hotspot">Abuse Hotspot</SelectItem>
                <SelectItem value="whale_skewed">Whale-Skewed</SelectItem>
                <SelectItem value="sharp_cohort">Sharp Cohort</SelectItem>
                <SelectItem value="margin_watch">Margin Watch</SelectItem>
                <SelectItem value="healthy">Healthy</SelectItem>
                <SelectItem value="low_sample">Low Sample</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={guardrailFilter}
              onValueChange={(v) =>
                setGuardrailFilter(v as "all" | CountryGuardrailAction)
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Guardrail" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Guardrails</SelectItem>
                <SelectItem value="normal">Normal</SelectItem>
                <SelectItem value="enhanced_kyc">Enhanced KYC</SelectItem>
                <SelectItem value="payout_cap_abook">Cap / A-Book</SelectItem>
                <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={dateRange}
              onValueChange={(v) => setDateRange(v as CountryDateRange)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Range" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Time</SelectItem>
                <SelectItem value="30d">Last 30 days</SelectItem>
                <SelectItem value="90d">Last 90 days</SelectItem>
                <SelectItem value="1y">Last 1 year</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Sort by:</span>
              <Select
                value={sortKey}
                onValueChange={(v) => setSortKey(v as CountrySortKey)}
              >
                <SelectTrigger className="h-7 w-[195px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="net_pnl_asc">Worst Net PnL First</SelectItem>
                  <SelectItem value="payout_ratio_desc">
                    Highest Payout Ratio %
                  </SelectItem>
                  <SelectItem value="total_payouts_desc">
                    Largest Effective Payouts
                  </SelectItem>
                  <SelectItem value="whale_pct_desc">
                    Highest Whale Concentration
                  </SelectItem>
                  <SelectItem value="traders_desc">Most Traders</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Fee revenue is tier-estimated from challenge/account size (fallback $229) and
              date-aligned with payouts.
            </p>
          </div>
        </div>

        {/* Countries DataTable — NO duplicate searchableText */}
        <div className="rounded-lg border bg-card">
          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(r) => r.countryCode}
            onRowClick={(r) => setInspectCode(r.countryCode)}
            pageSize={12}
            emptyTitle="No regions match your current filters"
            emptyDescription="Switch scope to All Countries or clear filters to inspect regional cohorts."
          />
        </div>
      </PageContent>

      {/* Dialog 1: Country Deep-Dive Inspector */}
      <Dialog
        open={inspectedCountry !== null}
        onOpenChange={(open) => {
          if (!open) setInspectCode(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          {inspectedCountry ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono">
                    {inspectedCountry.countryCode}
                  </Badge>
                  <span>{inspectedCountry.countryName}</span>
                  <StatusBadge
                    tone={classificationTone(inspectedCountry.classification)}
                  >
                    {classificationLabel(inspectedCountry.classification)}
                  </StatusBadge>
                  <StatusBadge tone={guardrailTone(inspectedCountry.activeGuardrail)}>
                    {guardrailLabel(inspectedCountry.activeGuardrail)}
                  </StatusBadge>
                </DialogTitle>
                <DialogDescription>
                  {inspectedCountry.region} · {inspectedCountry.tradersCount} trader
                  {inspectedCountry.tradersCount === 1 ? "" : "s"} ·{" "}
                  {inspectedCountry.accountsCount} account
                  {inspectedCountry.accountsCount === 1 ? "" : "s"} · Recommended:{" "}
                  <strong>{guardrailLabel(inspectedCountry.recommendedAction)}</strong>
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {inspectedCountry.isWhaleSkewed ? (
                  <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      <strong>Whale-skewed region:</strong> One trader accounts for{" "}
                      <strong>{inspectedCountry.topEarnerSharePct}%</strong> of payouts in{" "}
                      {inspectedCountry.countryName}. Consider routing that trader to A-Book
                      or applying allocation caps rather than blanket geo-blocking the
                      country.
                    </span>
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded-md border p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Est. Fee Revenue
                    </div>
                    <div className="mt-0.5 text-sm font-semibold tabular-nums">
                      {formatCurrency(inspectedCountry.estimatedRevenueUsd, currency)}
                    </div>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Realized Paid
                    </div>
                    <div className="mt-0.5 text-sm font-semibold tabular-nums">
                      {formatCurrency(inspectedCountry.realizedPayoutsUsd, currency)}
                    </div>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Pending Liability
                    </div>
                    <div className="mt-0.5 text-sm font-semibold tabular-nums">
                      {formatCurrency(inspectedCountry.pendingLiabilityUsd, currency)}
                    </div>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">
                      Rejected / Failed
                    </div>
                    <div className="mt-0.5 text-sm font-semibold tabular-nums">
                      {inspectedCountry.rejectedPayoutsCount} (
                      {formatCurrency(inspectedCountry.rejectedPayoutsUsd, currency)})
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="rounded-md bg-muted/40 px-3 py-2">
                    <span className="text-muted-foreground">Funded Conv.</span>
                    <div className="font-semibold tabular-nums">
                      {inspectedCountry.fundedConversionPct}% (
                      {inspectedCountry.fundedTradersCount}/{inspectedCountry.tradersCount})
                    </div>
                  </div>
                  <div className="rounded-md bg-muted/40 px-3 py-2">
                    <span className="text-muted-foreground">Breach Rate</span>
                    <div className="font-semibold tabular-nums">
                      {inspectedCountry.breachRatePct}% ({inspectedCountry.breachesCount}{" "}
                      total)
                    </div>
                  </div>
                  <div className="rounded-md bg-muted/40 px-3 py-2">
                    <span className="text-muted-foreground">Payout / Fee Ratio</span>
                    <div
                      className={cn(
                        "font-semibold tabular-nums",
                        inspectedCountry.payoutToRevenueRatioPct >=
                          ops.policy.criticalRatioPct
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-foreground",
                      )}
                    >
                      {inspectedCountry.payoutToRevenueRatioPct}%
                    </div>
                  </div>
                </div>

                <Separator />

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Top Payout Earners ({inspectedCountry.topEarners.length})
                  </h4>
                  {inspectedCountry.topEarners.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No paid or pending payouts recorded for this jurisdiction in the
                      selected date window.
                    </p>
                  ) : (
                    <div className="divide-y rounded-md border">
                      {inspectedCountry.topEarners.map((earner) => (
                        <div
                          key={earner.traderId}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div>
                            <button
                              type="button"
                              className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                              onClick={() => {
                                setInspectCode(null);
                                navigate("trader-detail", { id: earner.traderId });
                              }}
                            >
                              {earner.traderName}
                            </button>
                            <div className="text-[10px] text-muted-foreground">
                              {earner.email || earner.traderId} · {earner.breachesCount}{" "}
                              breach{earner.breachesCount === 1 ? "" : "es"}
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="font-semibold">
                              {formatCurrency(earner.totalExposureUsd, currency)}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {earner.shareOfCountryPayoutsPct}% of region
                              {earner.pendingUsd > 0
                                ? ` · ${formatCurrency(earner.pendingUsd, currency)} pend.`
                                : ""}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {inspectedCountry.guardrailNote ? (
                  <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
                    <div className="font-medium">
                      Guardrail Note ({inspectedCountry.guardrailActor ?? "Operator"})
                    </div>
                    <p className="mt-0.5 text-muted-foreground">
                      {inspectedCountry.guardrailNote}
                    </p>
                  </div>
                ) : null}
              </div>

              <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1.5"
                  onClick={() => navigate("kyc-risk")}
                >
                  Open KYC Blacklist <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setInspectCode(null)}
                  >
                    Close
                  </Button>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    disabled={!canConfigure}
                    onClick={() => {
                      const target = inspectedCountry;
                      setInspectCode(null);
                      openGuardrailDialog(target);
                    }}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Configure Guardrail
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Country Guardrail Configuration */}
      <Dialog
        open={guardrailTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setGuardrailCode(null);
            setGuardrailError(null);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          {guardrailTarget ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  Configure Guardrail — {guardrailTarget.countryName} (
                  {guardrailTarget.countryCode})
                </DialogTitle>
                <DialogDescription>
                  Diagnosis: {classificationLabel(guardrailTarget.classification)} ·
                  Recommended: {guardrailLabel(guardrailTarget.recommendedAction)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="ruc-guardrail-select">Risk Guardrail</Label>
                  <Select
                    value={guardrailAction}
                    onValueChange={(v) =>
                      setGuardrailAction(v as CountryGuardrailAction)
                    }
                  >
                    <SelectTrigger id="ruc-guardrail-select" className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="normal">Normal (Standard Rules)</SelectItem>
                      <SelectItem value="enhanced_kyc">
                        Enhanced KYC / Manual Proof of Address
                      </SelectItem>
                      <SelectItem value="payout_cap_abook">
                        Allocation Cap &amp; A-Book Routing
                      </SelectItem>
                      <SelectItem value="geo_blocked">
                        Geo-Block Jurisdiction (Sync KYC Blacklist)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {guardrailAction === "geo_blocked" ? (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">
                      Adds <strong>{guardrailTarget.countryName}</strong> directly to the
                      tenant KYC Restricted Jurisdictions store (`kyc-blacklist-store`).
                    </p>
                  ) : null}
                </div>

                {guardrailAction === "payout_cap_abook" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="ruc-max-cap">
                      Max Funded Allocation Cap (USD, optional)
                    </Label>
                    <Input
                      id="ruc-max-cap"
                      type="number"
                      min={0}
                      step={5000}
                      value={guardrailCapInput}
                      onChange={(e) => setGuardrailCapInput(e.target.value)}
                      placeholder="e.g. 100000"
                    />
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="ruc-guardrail-note">
                    Compliance Rationale (min 8 characters)
                  </Label>
                  <Textarea
                    id="ruc-guardrail-note"
                    value={guardrailNote}
                    onChange={(e) => {
                      setGuardrailNote(e.target.value);
                      if (guardrailError) setGuardrailError(null);
                    }}
                    placeholder="Document payout/fee trend, whale vs. abuse findings, or AML escalation…"
                    rows={3}
                  />
                  {guardrailError ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {guardrailError}
                    </p>
                  ) : null}
                </div>
              </div>

              <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
                <div>
                  {guardrailTarget.activeGuardrail !== "normal" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="gap-1.5"
                      onClick={() => handleResetGuardrail(guardrailTarget)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset to Normal
                    </Button>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setGuardrailCode(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant={
                      guardrailAction === "geo_blocked" ? "destructive" : "default"
                    }
                    onClick={handleSaveGuardrail}
                  >
                    Save Guardrail
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Threshold Policy */}
      <Dialog
        open={policyOpen}
        onOpenChange={(open) => {
          setPolicyOpen(open);
          if (!open) setPolicyError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Regional Threshold Policy</DialogTitle>
            <DialogDescription>
              Tune sample-size guards, watchlist/critical payout ratios, and liability
              inclusion.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ruc-min-traders">Min Traders Sample</Label>
                <Input
                  id="ruc-min-traders"
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  disabled={!canConfigure}
                  value={policyDraft.minTradersForAction}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      minTradersForAction: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ruc-whale-pct">Whale Skew (%)</Label>
                <Input
                  id="ruc-whale-pct"
                  type="number"
                  min={25}
                  max={95}
                  step={5}
                  disabled={!canConfigure}
                  value={policyDraft.whaleConcentrationThresholdPct}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      whaleConcentrationThresholdPct: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ruc-watch-pct">Watchlist Ratio (%)</Label>
                <Input
                  id="ruc-watch-pct"
                  type="number"
                  min={30}
                  max={150}
                  step={5}
                  disabled={!canConfigure}
                  value={policyDraft.watchlistRatioPct}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      watchlistRatioPct: Number(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ruc-crit-pct">Critical Ratio (%)</Label>
                <Input
                  id="ruc-crit-pct"
                  type="number"
                  min={40}
                  max={500}
                  step={5}
                  disabled={!canConfigure}
                  value={policyDraft.criticalRatioPct}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      criticalRatioPct: Number(e.target.value),
                    }))
                  }
                />
              </div>
            </div>

            <Separator />

            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs font-medium">
                  Include Pending / Approved Liability
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Factor unpaid approved/processing payouts into regional loss ratios.
                </p>
              </div>
              <Switch
                disabled={!canConfigure}
                checked={policyDraft.includePendingLiability}
                onCheckedChange={(checked) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    includePendingLiability: checked,
                  }))
                }
              />
            </div>

            {policyError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{policyError}</p>
            ) : null}
          </div>

          <DialogFooter className="flex-wrap justify-between gap-2 sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={!canConfigure}
              onClick={handleResetPolicy}
            >
              Reset Defaults
            </Button>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPolicyOpen(false)}
              >
                Close
              </Button>
              <Button size="sm" disabled={!canConfigure} onClick={handleSavePolicy}>
                Save Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
