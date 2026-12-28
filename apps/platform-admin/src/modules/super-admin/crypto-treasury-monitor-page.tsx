"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowLeftRight,
  ArrowRightLeft,
  Coins,
  Download,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Vault,
  Wallet,
} from "lucide-react";
import {
  getArchetypeOpsVersion,
  readArchetypeOpsState,
  subscribeArchetypeOps,
} from "@pfaas/platform-core";
import { Page, PageContent } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { recordAudit } from "@/lib/platform/console-store";
import {
  executeTreasurySweep,
  useCryptoTreasury,
  type CustodyVaultRow,
} from "@/lib/platform/crypto-treasury-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePayouts } from "@/lib/platform/payout-store";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type EnrichedVaultRow = CustodyVaultRow & {
  liveQueuedUsd: number;
  liveQueuedCount: number;
  effectivePendingUsd: number;
  coverageRatio: number | null;
  kytActiveWallets: number;
  kytFlaggedWallets: number;
};

type VaultStatusFilter = "all" | CustodyVaultRow["status"];

const STATUS_TONE: Record<CustodyVaultRow["status"], "success" | "warning" | "info"> = {
  balanced: "success",
  low_hot_float: "warning",
  overfunded: "info",
};

const STATUS_LABEL: Record<CustodyVaultRow["status"], string> = {
  balanced: "Balanced",
  low_hot_float: "Low Hot Float",
  overfunded: "Overfunded",
};

const TWO_OPERATOR_THRESHOLD_USD = 250_000;

export function CryptoTreasuryMonitorPage() {
  const { user, navigate } = usePlatform();
  const { vaults, sweeps } = useCryptoTreasury();
  const payouts = usePayouts();

  const archetypeOpsVersion = useSyncExternalStore(
    subscribeArchetypeOps,
    getArchetypeOpsVersion,
    () => 0,
  );

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const [statusFilter, setStatusFilter] = useState<VaultStatusFilter>("all");
  const [selectedVaultId, setSelectedVaultId] = useState<string | null>(null);
  const [sweepDirection, setSweepDirection] = useState<"cold_to_hot" | "hot_to_cold">("cold_to_hot");
  const [sweepAmountDraft, setSweepAmountDraft] = useState("150000");
  const [sweepReason, setSweepReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const cryptoWallets = useMemo(() => {
    void archetypeOpsVersion;
    return readArchetypeOpsState().cryptoWallets;
  }, [archetypeOpsVersion]);

  const liveCryptoQueue = useMemo(() => {
    const active = payouts.filter(
      (p) =>
        p.method === "crypto" &&
        ["pending", "approved", "processing", "on-hold"].includes(p.status),
    );
    const totalUsd = active.reduce((sum, p) => sum + p.amount, 0);
    return { count: active.length, totalUsd };
  }, [payouts]);

  const enrichedVaults = useMemo<EnrichedVaultRow[]>(() => {
    const basePendingSum = vaults.reduce((s, v) => s + v.pendingPayoutsUsd, 0);
    return vaults.map((v) => {
      const share = basePendingSum > 0 ? v.pendingPayoutsUsd / basePendingSum : 1 / Math.max(1, vaults.length);
      const liveQueuedUsd = Math.round(liveCryptoQueue.totalUsd * share);
      const liveQueuedCount = Math.round(liveCryptoQueue.count * share);
      const effectivePendingUsd = v.pendingPayoutsUsd + liveQueuedUsd;
      const coverageRatio =
        effectivePendingUsd > 0 ? v.hotBalanceUsd / effectivePendingUsd : null;
      const chainWallets = cryptoWallets.filter((w) => w.chain === v.chain);
      const kytActiveWallets = chainWallets.filter((w) => w.status === "active").length;
      const kytFlaggedWallets = chainWallets.filter((w) => w.status !== "active").length;
      return {
        ...v,
        liveQueuedUsd,
        liveQueuedCount,
        effectivePendingUsd,
        coverageRatio,
        kytActiveWallets,
        kytFlaggedWallets,
      };
    });
  }, [vaults, cryptoWallets, liveCryptoQueue]);

  const filteredVaults = useMemo(() => {
    if (statusFilter === "all") return enrichedVaults;
    return enrichedVaults.filter((v) => v.status === statusFilter);
  }, [enrichedVaults, statusFilter]);

  const selectedVault = useMemo(
    () => (selectedVaultId ? enrichedVaults.find((v) => v.id === selectedVaultId) ?? null : null),
    [enrichedVaults, selectedVaultId],
  );

  const metrics = useMemo(() => {
    const totalHot = enrichedVaults.reduce((s, v) => s + v.hotBalanceUsd, 0);
    const totalCold = enrichedVaults.reduce((s, v) => s + v.coldReserveUsd, 0);
    const totalPending = enrichedVaults.reduce((s, v) => s + v.effectivePendingUsd, 0);
    const lowAlerts = enrichedVaults.filter((v) => v.status === "low_hot_float").length;
    const overfunded = enrichedVaults.filter((v) => v.status === "overfunded").length;
    const balanced = enrichedVaults.filter((v) => v.status === "balanced").length;
    return { totalHot, totalCold, totalPending, lowAlerts, overfunded, balanced };
  }, [enrichedVaults]);

  const parsedSweepAmount = Math.round(Number(sweepAmountDraft) || 0);
  const availableSourceBalance = selectedVault
    ? sweepDirection === "cold_to_hot"
      ? selectedVault.coldReserveUsd
      : selectedVault.hotBalanceUsd
    : 0;
  const amountValid = parsedSweepAmount > 0 && parsedSweepAmount <= availableSourceBalance;
  const requiresTwoOperator = parsedSweepAmount > TWO_OPERATOR_THRESHOLD_USD;

  const previewHot = selectedVault
    ? sweepDirection === "cold_to_hot"
      ? selectedVault.hotBalanceUsd + parsedSweepAmount
      : selectedVault.hotBalanceUsd - parsedSweepAmount
    : 0;
  const previewCold = selectedVault
    ? sweepDirection === "cold_to_hot"
      ? selectedVault.coldReserveUsd - parsedSweepAmount
      : selectedVault.coldReserveUsd + parsedSweepAmount
    : 0;
  const previewCoverage =
    selectedVault && selectedVault.effectivePendingUsd > 0
      ? previewHot / selectedVault.effectivePendingUsd
      : null;

  const openRebalanceSheet = (vault: EnrichedVaultRow) => {
    setSelectedVaultId(vault.id);
    setSweepDirection(vault.status === "overfunded" ? "hot_to_cold" : "cold_to_hot");
    setSweepAmountDraft(vault.status === "low_hot_float" ? "150000" : "100000");
    setSweepReason("");
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredVaults,
      [
        { key: "asset", header: "Asset", value: (v) => v.asset },
        { key: "chain", header: "Chain", value: (v) => v.chain },
        { key: "provider", header: "Custody Provider", value: (v) => v.provider },
        { key: "hotBalanceUsd", header: "Hot Balance (USD)", value: (v) => v.hotBalanceUsd },
        { key: "coldReserveUsd", header: "Cold Reserve (USD)", value: (v) => v.coldReserveUsd },
        { key: "pendingPayoutsUsd", header: "Queued Payouts (USD)", value: (v) => v.effectivePendingUsd },
        { key: "coverageRatio", header: "Coverage Ratio", value: (v) => (v.coverageRatio !== null ? v.coverageRatio.toFixed(2) : "N/A") },
        { key: "kytActive", header: "Active KYT Wallets", value: (v) => v.kytActiveWallets },
        { key: "status", header: "Status", value: (v) => v.status },
      ],
      `crypto-treasury-vaults-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredVaults.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "treasury.vault_report_exported",
      target: "crypto-treasury-monitor",
      severity: "info",
      detail: `Exported ${filteredVaults.length} MPC custody vault row(s) to CSV.`,
    });
  };

  const columns: Column<EnrichedVaultRow>[] = useMemo(
    () => [
      {
        key: "vault",
        header: "Vault & Provider",
        sortValue: (v) => `${v.asset}-${v.chain}`,
        cell: (v) => (
          <div className="min-w-0">
            <div className="font-medium text-foreground">
              {v.asset} · {v.chain}
            </div>
            <div className="text-xs text-muted-foreground">{v.provider}</div>
          </div>
        ),
      },
      {
        key: "kyt",
        header: "KYT Whitelist",
        sortValue: (v) => v.kytActiveWallets,
        cell: (v) => (
          <div className="flex flex-wrap items-center gap-1">
            <Badge variant="outline" className="font-mono text-[10px]">
              {v.kytActiveWallets} active
            </Badge>
            {v.kytFlaggedWallets > 0 ? (
              <Badge
                variant="outline"
                className="border-amber-600/30 bg-amber-500/10 font-mono text-[10px] text-amber-800 dark:border-amber-400/30 dark:text-amber-300"
              >
                {v.kytFlaggedWallets} flagged
              </Badge>
            ) : null}
          </div>
        ),
      },
      {
        key: "hotBalanceUsd",
        header: "Hot Balance",
        numeric: true,
        sortValue: (v) => v.hotBalanceUsd,
        cell: (v) => (
          <span className="font-mono tabular-nums text-foreground">
            {formatCurrency(v.hotBalanceUsd)}
          </span>
        ),
      },
      {
        key: "coldReserveUsd",
        header: "Cold Reserve",
        numeric: true,
        sortValue: (v) => v.coldReserveUsd,
        cell: (v) => (
          <span className="font-mono tabular-nums text-muted-foreground">
            {formatCurrency(v.coldReserveUsd)}
          </span>
        ),
      },
      {
        key: "effectivePendingUsd",
        header: "Queued Payouts",
        numeric: true,
        sortValue: (v) => v.effectivePendingUsd,
        cell: (v) => (
          <div className="text-end">
            <div className="font-mono tabular-nums text-foreground">
              {formatCurrency(v.effectivePendingUsd)}
            </div>
            {v.liveQueuedUsd > 0 ? (
              <div className="text-[10px] text-muted-foreground tabular-nums">
                incl. {formatCurrency(v.liveQueuedUsd)} live
              </div>
            ) : null}
          </div>
        ),
      },
      {
        key: "coverageRatio",
        header: "Coverage",
        numeric: true,
        sortValue: (v) => v.coverageRatio ?? 999,
        cell: (v) => (
          <span
            className={cn(
              "font-mono tabular-nums font-medium",
              v.coverageRatio !== null && v.coverageRatio < 1
                ? "text-amber-700 dark:text-amber-400"
                : "text-emerald-700 dark:text-emerald-400",
            )}
          >
            {v.coverageRatio !== null ? `${v.coverageRatio.toFixed(2)}x` : "—"}
          </span>
        ),
      },
      {
        key: "status",
        header: "Status",
        sortValue: (v) => v.status,
        cell: (v) => (
          <StatusBadge tone={STATUS_TONE[v.status]}>{STATUS_LABEL[v.status]}</StatusBadge>
        ),
      },
      {
        key: "actions",
        header: "Actions",
        cell: (v) => (
          <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs whitespace-nowrap"
              disabled={!canManage}
              onClick={() => openRebalanceSheet(v)}
            >
              <ArrowLeftRight className="me-1 h-3 w-3" />
              Rebalance
            </Button>
          </div>
        ),
      },
    ],
    [canManage],
  );

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  metrics.lowAlerts > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    metrics.lowAlerts > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {metrics.lowAlerts > 0
                  ? `${metrics.lowAlerts} rail(s) below 1.0x hot coverage`
                  : "All MPC rails above target coverage"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Crypto Treasury &amp; MPC Custody
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Monitor stablecoin hot/cold vaults across Fireblocks &amp; BitGo, live crypto payout queue depth, and KYT-whitelisted wallets. Sweeps above $250k require two-operator approval.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("crypto-kyt-governance")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              KYT Governance
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("payout-operations")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Wallet className="h-3.5 w-3.5" />
              Payout Ops
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* 4-Column Executive KPI Strip */}
        <section
          aria-label="Crypto treasury metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Hot Payout Liquidity</span>
              <Coins className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(metrics.totalHot)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Across {vaults.length} MPC settlement vaults
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Cold Reserve Vaults</span>
              <Vault className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(metrics.totalCold)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {cryptoWallets.filter((w) => w.status === "active").length} active KYT whitelisted wallets
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate("payout-operations")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Queued Crypto Payouts</span>
              <ArrowRightLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(metrics.totalPending)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {liveCryptoQueue.count} live in-flight ({formatCurrency(liveCryptoQueue.totalUsd)})
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === "low_hot_float" ? "all" : "low_hot_float")
            }
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              statusFilter === "low_hot_float"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Low Hot Float Alerts</span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  metrics.lowAlerts > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.lowAlerts}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {metrics.lowAlerts > 0 ? "Rebalance recommended" : "All rails covered"}
            </p>
          </button>
        </section>

        {/* Liquidity & Queue Charts */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Hot Payout Liquidity by Chain Rail</CardTitle>
              <CardDescription>Instant settlement depth across active MPC payout vaults</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={enrichedVaults.map((v) => ({
                  rail: `${v.asset}-${v.chain}`,
                  hotUsd: v.hotBalanceUsd,
                }))}
                xKey="rail"
                yKey="hotUsd"
                color="var(--brand-primary)"
                height={210}
                formatValue={(v) => `$${Math.round(v / 1000)}k`}
              />
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Queued Payout Pressure by Rail</CardTitle>
              <CardDescription>Combined vault queue and live in-flight crypto withdrawals</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={enrichedVaults.map((v) => ({
                  rail: `${v.asset}-${v.chain}`,
                  queuedUsd: v.effectivePendingUsd,
                }))}
                xKey="rail"
                yKey="queuedUsd"
                color="var(--chart-2)"
                height={210}
                formatValue={(v) => `$${Math.round(v / 1000)}k`}
              />
            </CardContent>
          </Card>
        </div>

        {/* MPC Vault Inventory Table */}
        <Card className="border-border/80">
          <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-base">MPC Vault Inventory</CardTitle>
              <CardDescription>
                Joined with live crypto payouts and KYT-whitelisted wallet state.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: `All (${enrichedVaults.length})` },
                  { key: "low_hot_float", label: `Low Float (${metrics.lowAlerts})` },
                  { key: "balanced", label: `Balanced (${metrics.balanced})` },
                  { key: "overfunded", label: `Overfunded (${metrics.overfunded})` },
                ] as const
              ).map((pill) => (
                <Button
                  key={pill.key}
                  size="sm"
                  variant={statusFilter === pill.key ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs whitespace-nowrap"
                  onClick={() => setStatusFilter(pill.key)}
                >
                  {pill.label}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              columns={columns}
              data={filteredVaults}
              rowKey={(v) => v.id}
              onRowClick={(v) => {
                if (canManage) openRebalanceSheet(v);
              }}
              pageSize={10}
              searchableText={(v) => `${v.asset} ${v.chain} ${v.provider} ${v.status}`}
              emptyTitle="No custody vaults match this filter"
              emptyDescription="Clear the status filter to inspect all MPC vaults."
            />
          </CardContent>
        </Card>

        {/* Recent Sweeps Feed */}
        <Card className="border-border/80">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Recent Custody Sweeps</CardTitle>
            <CardDescription>
              Persisted rebalance log across Fireblocks MPC and BitGo Custody vaults.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sweeps.length === 0 ? (
              <p className="text-sm text-muted-foreground">No treasury sweeps recorded yet.</p>
            ) : (
              <div className="divide-y divide-border/70">
                {sweeps.slice(0, 8).map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted/50 text-foreground">
                        <ArrowLeftRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                          <span>
                            {s.asset} ({s.chain})
                          </span>
                          <Badge variant="outline" className="text-[10px] font-normal">
                            {s.direction === "cold_to_hot" ? "Cold to Hot" : "Hot to Cold"}
                          </Badge>
                          <span className="text-xs font-normal text-muted-foreground">
                            {s.provider}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {s.reason} · by {s.actor}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-row items-center gap-3 sm:flex-col sm:items-end sm:gap-0.5">
                      <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                        {formatCurrency(s.amountUsd)}
                      </span>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {new Date(s.atIso).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </PageContent>

      {/* Rebalance Sheet */}
      <Sheet
        open={selectedVault !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedVaultId(null);
        }}
      >
        <SheetContent size="lg">
          {selectedVault ? (
            <>
              <SheetHeader>
                <SheetTitle>
                  Rebalance {selectedVault.asset} · {selectedVault.chain}
                </SheetTitle>
                <SheetDescription>
                  Route funds between cold reserve and hot payout pool via {selectedVault.provider}.
                  Sweeps over $250,000 require two-operator approval.
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4">
                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
                  <div>
                    <p className="text-muted-foreground">Hot Balance</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(selectedVault.hotBalanceUsd)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Cold Reserve</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(selectedVault.coldReserveUsd)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Queued Payouts</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(selectedVault.effectivePendingUsd)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Current Coverage</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {selectedVault.coverageRatio !== null
                        ? `${selectedVault.coverageRatio.toFixed(2)}x`
                        : "—"}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sweep-direction">Transfer Direction</Label>
                  <Select
                    value={sweepDirection}
                    onValueChange={(v) =>
                      setSweepDirection(v as "cold_to_hot" | "hot_to_cold")
                    }
                  >
                    <SelectTrigger id="sweep-direction">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cold_to_hot">Cold Reserve to Hot Pool</SelectItem>
                      <SelectItem value="hot_to_cold">Hot Pool to Cold Reserve</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="sweep-amount">Amount (USD)</Label>
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      Available: {formatCurrency(availableSourceBalance)}
                    </span>
                  </div>
                  <Input
                    id="sweep-amount"
                    type="number"
                    min={1}
                    step={1000}
                    value={sweepAmountDraft}
                    onChange={(e) => setSweepAmountDraft(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[50_000, 150_000, 300_000].map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 px-2 text-[11px] font-mono tabular-nums"
                        onClick={() => setSweepAmountDraft(String(preset))}
                      >
                        ${preset / 1000}k
                      </Button>
                    ))}
                  </div>
                  {parsedSweepAmount > availableSourceBalance ? (
                    <p className="text-xs text-destructive">
                      Insufficient {sweepDirection === "cold_to_hot" ? "cold reserve" : "hot wallet"} balance for this sweep.
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sweep-reason">Operational Reason</Label>
                  <Textarea
                    id="sweep-reason"
                    rows={3}
                    placeholder="e.g. Replenish hot payout float ahead of Friday settlement batch"
                    value={sweepReason}
                    onChange={(e) => setSweepReason(e.target.value)}
                  />
                </div>

                <div className="rounded-lg border border-border/80 bg-card p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Projected Hot Balance</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCurrency(Math.max(0, previewHot))}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Projected Cold Reserve</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCurrency(Math.max(0, previewCold))}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-1.5">
                    <span className="text-muted-foreground">Projected Coverage Ratio</span>
                    <span
                      className={cn(
                        "font-mono font-semibold tabular-nums",
                        previewCoverage !== null && previewCoverage < 1
                          ? "text-amber-700 dark:text-amber-400"
                          : "text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      {previewCoverage !== null ? `${previewCoverage.toFixed(2)}x` : "—"}
                    </span>
                  </div>
                </div>

                {requiresTwoOperator ? (
                  <div className="rounded-md border border-amber-600/30 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:border-amber-400/30 dark:text-amber-300">
                    Exceeds $250,000 guardrail — this sweep will route to Approval Center for second-operator sign-off after 2FA.
                  </div>
                ) : null}
              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedVaultId(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!canManage || !amountValid}
                  onClick={() => setConfirmOpen(true)}
                >
                  {requiresTwoOperator ? "Request Approval" : "Authorize Sweep"}
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Sensitive Action Confirmation */}
      <SensitiveActionDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        actionKey="treasury.sweep"
        title={
          selectedVault
            ? `Sweep ${formatCurrency(parsedSweepAmount)} ${selectedVault.asset} (${selectedVault.chain})`
            : "Authorize Treasury Sweep"
        }
        consequence={
          selectedVault
            ? `Moves ${formatCurrency(parsedSweepAmount)} ${sweepDirection === "cold_to_hot" ? "from Cold Reserve to Hot Pool" : "from Hot Pool to Cold Reserve"} via ${selectedVault.provider}.`
            : "Moves funds between custody tiers."
        }
        blastRadius={
          selectedVault
            ? [
                `Custody provider: ${selectedVault.provider}`,
                `Projected coverage ratio: ${previewCoverage !== null ? `${previewCoverage.toFixed(2)}x` : "N/A"}`,
                requiresTwoOperator
                  ? "Amount exceeds $250,000 — requires second-operator approval in Approval Center."
                  : "Executes immediately after 2FA verification and records an immutable audit event.",
              ]
            : undefined
        }
        twoOperator={requiresTwoOperator}
        requireReason
        approvalPayload={
          selectedVault
            ? {
                vaultId: selectedVault.id,
                direction: sweepDirection,
                amountUsd: parsedSweepAmount,
                reason: sweepReason.trim() || "Manual MPC vault rebalance",
              }
            : undefined
        }
        beforeState={
          selectedVault
            ? {
                hotBalanceUsd: selectedVault.hotBalanceUsd,
                coldReserveUsd: selectedVault.coldReserveUsd,
                status: selectedVault.status,
              }
            : undefined
        }
        afterState={
          selectedVault
            ? {
                hotBalanceUsd: previewHot,
                coldReserveUsd: previewCold,
                direction: sweepDirection,
              }
            : undefined
        }
        onApprovalInitiated={() => {
          toast({
            title: "Sweep routed to Approval Center",
            description: `${formatCurrency(parsedSweepAmount)} ${selectedVault?.asset ?? ""} rebalance awaits peer sign-off.`,
          });
          setSelectedVaultId(null);
        }}
        onExecute={(reasonFromDialog) => {
          if (!selectedVault) return;
          const res = executeTreasurySweep({
            vaultId: selectedVault.id,
            direction: sweepDirection,
            amountUsd: parsedSweepAmount,
            reason: sweepReason.trim() || reasonFromDialog,
            actor: user.name,
          });
          if (!res.ok) {
            throw new Error(res.error ?? "Failed to execute treasury sweep.");
          }
          toast({
            title: "MPC vault rebalance executed",
            description: `Swept ${formatCurrency(parsedSweepAmount)} (${sweepDirection === "cold_to_hot" ? "Cold to Hot" : "Hot to Cold"}) via ${selectedVault.provider}.`,
          });
          setSelectedVaultId(null);
        }}
      />
    </Page>
  );
}
