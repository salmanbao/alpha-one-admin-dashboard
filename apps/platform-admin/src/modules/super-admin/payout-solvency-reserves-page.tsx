"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Flame,
  Landmark,
  Lock,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Vault,
  Wallet,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  evaluateFirmSolvency,
  runSolvencyStressScenario,
  type EvaluatedFirmSolvency,
  type FirmSolvencyRecord,
  type SolvencyTier,
} from "@/lib/platform/prop-ops-logic";
import { recordSolvencyTopUp, usePropOpsStore } from "@/lib/platform/prop-ops-store";

interface SolvencyRow {
  rec: FirmSolvencyRecord;
  evalRes: EvaluatedFirmSolvency;
}

export function PayoutSolvencyReservesPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*", "payout.*"], user);

  const { solvencyRecords } = usePropOpsStore();

  const [tierFilter, setTierFilter] = useState<"all" | SolvencyTier>("all");

  // Stress-test controls
  const [passMultiplier, setPassMultiplier] = useState<string>("1.8");
  const [feeDropPct, setFeeDropPct] = useState<string>("25");
  const [unrealizedCrystPct, setUnrealizedCrystPct] = useState<string>("50");

  // Verify / Top-Up reserve modal
  const [verifyTarget, setVerifyTarget] = useState<FirmSolvencyRecord | null>(null);
  const [cashDelta, setCashDelta] = useState<string>("250000");
  const [stableDelta, setStableDelta] = useState<string>("100000");
  const [lcrFloor, setLcrFloor] = useState<string>("1.5");
  const [verifyNote, setVerifyNote] = useState<string>("");

  // Two-operator covenant cap action
  const [covenantTarget, setCovenantTarget] = useState<{
    rec: FirmSolvencyRecord;
    halted: boolean;
  } | null>(null);

  const evaluatedRows = useMemo<SolvencyRow[]>(
    () =>
      solvencyRecords.map((rec) => ({
        rec,
        evalRes: evaluateFirmSolvency(rec),
      })),
    [solvencyRecords],
  );

  const filteredRows = useMemo(() => {
    if (tierFilter === "all") return evaluatedRows;
    return evaluatedRows.filter((r) => r.evalRes.solvencyTier === tierFilter);
  }, [evaluatedRows, tierFilter]);

  const summary = useMemo(() => {
    const totalLiquid = evaluatedRows.reduce((s, r) => s + r.evalRes.totalLiquidBackingUsd, 0);
    const totalLiability = evaluatedRows.reduce(
      (s, r) => s + r.evalRes.totalNearTermLiabilityUsd,
      0,
    );
    const fleetLcr =
      totalLiability > 0 ? Math.round((totalLiquid / totalLiability) * 100) / 100 : 9.99;
    const breachedCount = evaluatedRows.filter(
      (r) => r.evalRes.solvencyTier === "critical_covenant",
    ).length;
    const feeDependentCount = evaluatedRows.filter((r) => r.evalRes.feeDependencyRisk).length;
    return { totalLiquid, totalLiability, fleetLcr, breachedCount, feeDependentCount };
  }, [evaluatedRows]);

  const stressRows = useMemo(() => {
    const mult = Number(passMultiplier);
    const drop = Number(feeDropPct);
    const cryst = Number(unrealizedCrystPct);
    return runSolvencyStressScenario(solvencyRecords, {
      passRateMultiplier: Number.isFinite(mult) ? mult : 1.8,
      feeDropPct: Number.isFinite(drop) ? drop : 25,
      unrealizedProfitCrystallizePct: Number.isFinite(cryst) ? cryst : 50,
    });
  }, [solvencyRecords, passMultiplier, feeDropPct, unrealizedCrystPct]);

  const stressedBreaches = stressRows.filter((r) => r.breachesCovenant).length;

  const openVerifyModal = (rec: FirmSolvencyRecord) => {
    setVerifyTarget(rec);
    setCashDelta("250000");
    setStableDelta("100000");
    setLcrFloor(String(rec.minLcrCovenant));
    setVerifyNote("");
  };

  const handleSaveVerification = () => {
    if (!verifyTarget || !canManage) return;
    const cDelta = Number(cashDelta);
    const sDelta = Number(stableDelta);
    const floor = Number(lcrFloor);
    if (!Number.isFinite(cDelta) || !Number.isFinite(sDelta) || !Number.isFinite(floor) || floor < 1) {
      toast({
        title: "Invalid reserve inputs",
        description: "Enter numeric liquidity deltas and an LCR covenant floor ≥ 1.0x.",
        variant: "destructive",
      });
      return;
    }
    recordSolvencyTopUp(
      verifyTarget.id,
      Math.round(cDelta),
      Math.round(sDelta),
      Number(floor.toFixed(2)),
      user.name,
      verifyNote.trim() || undefined,
    );
    toast({
      title: `Reserves verified — ${verifyTarget.tenantName}`,
      description: `Updated verified liquid treasury backing and ${floor.toFixed(2)}x LCR covenant.`,
    });
    setVerifyTarget(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenant", header: "Prop Firm", value: (r) => r.rec.tenantName },
        { key: "liquid", header: "Verified Liquid Backing USD", value: (r) => r.evalRes.totalLiquidBackingUsd },
        { key: "liability", header: "30d Payout Liability USD", value: (r) => r.evalRes.totalNearTermLiabilityUsd },
        { key: "lcr", header: "Liquid Coverage Ratio", value: (r) => r.evalRes.liquidCoverageRatio },
        { key: "covenant", header: "Min LCR Covenant", value: (r) => r.rec.minLcrCovenant },
        { key: "feeRatio", header: "Fee-to-Payout Ratio", value: (r) => r.evalRes.feeToPayoutRatio },
        { key: "shortfall", header: "Covenant Shortfall USD", value: (r) => r.evalRes.shortfallToCovenantUsd },
        { key: "tier", header: "Solvency Tier", value: (r) => r.evalRes.solvencyTier },
      ],
      `payout-solvency-reserves-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<SolvencyRow>[] = [
    {
      key: "tenant",
      header: "Prop Firm",
      sortValue: (r) => r.rec.tenantName,
      cell: ({ rec, evalRes }) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-foreground">{rec.tenantName}</span>
            {rec.covenantHaltActive ? (
              <StatusBadge tone="danger">Covenant Cap Active</StatusBadge>
            ) : null}
            {evalRes.feeDependencyRisk ? (
              <Badge
                variant="outline"
                className="border-rose-500/40 bg-rose-500/10 text-[9.5px] text-rose-700 dark:text-rose-300"
              >
                Fee-Dependency Alert
              </Badge>
            ) : null}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Verified by {rec.verifiedBy}
          </p>
        </div>
      ),
    },
    {
      key: "backing",
      header: "Liquid Backing (Cash + USDC)",
      numeric: true,
      sortValue: (r) => r.evalRes.totalLiquidBackingUsd,
      cell: ({ rec, evalRes }) => (
        <div className="font-mono text-xs tabular-nums">
          <div className="font-semibold text-foreground">
            {formatCurrency(evalRes.totalLiquidBackingUsd)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Bank {formatCurrency(rec.liquidCashUsd)} · Float {formatCurrency(rec.stablecoinFloatUsd)}
          </div>
        </div>
      ),
    },
    {
      key: "liability",
      header: "Near-Term Payout Liability",
      numeric: true,
      sortValue: (r) => r.evalRes.totalNearTermLiabilityUsd,
      cell: ({ rec, evalRes }) => (
        <div className="font-mono text-xs tabular-nums">
          <div className="font-semibold text-foreground">
            {formatCurrency(evalRes.totalNearTermLiabilityUsd)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Pending {formatCurrency(rec.pendingPayoutLiabilityUsd)} · Unrealized{" "}
            {formatCurrency(rec.unrealizedFundedProfitUsd)}
          </div>
        </div>
      ),
    },
    {
      key: "lcr",
      header: "Liquid Coverage (LCR)",
      sortValue: (r) => r.evalRes.liquidCoverageRatio,
      cell: ({ rec, evalRes }) => (
        <div className="w-32 space-y-1">
          <div className="flex justify-between font-mono text-xs tabular-nums">
            <span
              className={cn(
                "font-semibold",
                evalRes.liquidCoverageRatio < rec.minLcrCovenant
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {evalRes.liquidCoverageRatio.toFixed(2)}x
            </span>
            <span className="text-[11px] text-muted-foreground">min {rec.minLcrCovenant.toFixed(2)}x</span>
          </div>
          <Progress
            value={Math.min(100, Math.round((evalRes.liquidCoverageRatio / Math.max(rec.minLcrCovenant, 1)) * 75))}
            className="h-1.5"
          />
        </div>
      ),
    },
    {
      key: "feeRatio",
      header: "Fee-to-Payout Ratio",
      numeric: true,
      sortValue: (r) => r.evalRes.feeToPayoutRatio,
      cell: ({ evalRes }) => (
        <div className="font-mono text-xs tabular-nums">
          <div
            className={cn(
              "font-semibold",
              evalRes.feeToPayoutRatio < 1.0
                ? "text-rose-700 dark:text-rose-400"
                : "text-foreground",
            )}
          >
            {evalRes.feeToPayoutRatio.toFixed(2)}x
          </div>
          <div className="text-[10.5px] text-muted-foreground">
            {evalRes.reserveRunwayMonths >= 24
              ? "Cash-flow positive"
              : `${evalRes.reserveRunwayMonths} mo runway`}
          </div>
        </div>
      ),
    },
    {
      key: "tier",
      header: "Covenant Posture",
      sortValue: (r) => r.evalRes.solvencyTier,
      cell: ({ evalRes }) => (
        <StatusBadge
          tone={
            evalRes.solvencyTier === "critical_covenant"
              ? "danger"
              : evalRes.solvencyTier === "watch"
                ? "warning"
                : "success"
          }
        >
          {evalRes.solvencyTier.replace(/_/g, " ")}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: ({ rec }) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {canManage ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  openVerifyModal(rec);
                }}
              >
                Verify / Top-Up
              </Button>
              <Button
                size="sm"
                variant={rec.covenantHaltActive ? "outline" : "destructive"}
                className="h-7 px-2.5 text-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setCovenantTarget({ rec, halted: !rec.covenantHaltActive });
                }}
              >
                {rec.covenantHaltActive ? (
                  <>
                    <PlayCircle className="me-1 h-3 w-3" /> Lift Cap
                  </>
                ) : (
                  <>
                    <PauseCircle className="me-1 h-3 w-3" /> Covenant Cap
                  </>
                )}
              </Button>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">Read-only</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  summary.breachedCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.breachedCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.breachedCount > 0
                  ? `${summary.breachedCount} firm${summary.breachedCount === 1 ? "" : "s"} below minimum LCR covenant`
                  : `Fleet LCR ${summary.fleetLcr.toFixed(2)}x verified liquid coverage`}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Solvency &amp; Reserve Coverage Monitor
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Verify real bank &amp; stablecoin liquidity against funded trader payout obligations, detect unsustainable fee-to-payout deficits, and run macro pass-rate stress scenarios.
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
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("payout-operations")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Wallet className="h-3.5 w-3.5" /> Payout Ops
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("crypto-treasury-monitor")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Vault className="h-3.5 w-3.5" /> MPC Treasury
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Solvency metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Verified Liquid Treasury
              </span>
              <Landmark className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.totalLiquid)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Segregated cash + MPC stablecoin float
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Fleet Liquid Coverage (LCR)
              </span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.fleetLcr.toFixed(2)}x
            </p>
            <p className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
              vs {formatCurrency(summary.totalLiability)} 30d liability
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setTierFilter((p) => (p === "critical_covenant" ? "all" : "critical_covenant"))
            }
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Covenant Breaches
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.breachedCount > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.breachedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Below LCR floor · click to filter
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Fee-Dependency Risks
              </span>
              <Flame
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.feeDependentCount > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.feeDependentCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Fee/payout &lt;1.05x with low reserve buffer
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Per-Firm Solvency Table ══ */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Prop Firm Reserve Proof &amp; Solvency Covenants
              </CardTitle>
              <CardDescription>
                Enforcing a Solvency Covenant Intake Cap freezes new funded allocations until verified liquidity is topped up (requires two-operator approval).
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: "All Firms" },
                  { id: "critical_covenant", label: "Critical Covenant" },
                  { id: "watch", label: "Watchlist" },
                  { id: "healthy", label: "Healthy" },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  size="sm"
                  variant={tierFilter === tab.id ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setTierFilter(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(r) => r.rec.id}
              searchableText={(r) => `${r.rec.tenantName} ${r.evalRes.solvencyTier}`}
              searchPlaceholder="Search prop firm or covenant tier…"
              pageSize={10}
              emptyTitle="No firms match this solvency tier"
              emptyDescription="Reset the filter to view all prop firm reserve postures."
            />
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Interactive Macro Stress-Test Workbench ══ */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Liquidity Stress-Test Simulator (Pass-Rate Surge &amp; Fee Contraction)
                </CardTitle>
                <CardDescription>
                  Simulate a sharp rise in trader pass rates alongside a slowdown in new challenge sales to identify insolvency shortfalls before payout queues back up.
                </CardDescription>
              </div>
              <StatusBadge tone={stressedBreaches > 0 ? "danger" : "success"}>
                {stressedBreaches > 0
                  ? `${stressedBreaches} firm${stressedBreaches === 1 ? "" : "s"} fail stress test`
                  : "All firms resilient"}
              </StatusBadge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="st-pass" className="text-xs">
                  Payout / Pass-Rate Surge Multiplier (1x–5x)
                </Label>
                <Input
                  id="st-pass"
                  type="number"
                  min={1}
                  max={5}
                  step={0.1}
                  value={passMultiplier}
                  onChange={(e) => setPassMultiplier(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="st-fee" className="text-xs">
                  New Challenge Fee Contraction (%)
                </Label>
                <Input
                  id="st-fee"
                  type="number"
                  min={0}
                  max={80}
                  step={5}
                  value={feeDropPct}
                  onChange={(e) => setFeeDropPct(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="st-cryst" className="text-xs">
                  Unrealized Profit Crystallization (%)
                </Label>
                <Input
                  id="st-cryst"
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={unrealizedCrystPct}
                  onChange={(e) => setUnrealizedCrystPct(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-border/80">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Prop Firm</TableHead>
                    <TableHead className="text-end">Baseline LCR</TableHead>
                    <TableHead className="text-end">Stressed 30d Liability</TableHead>
                    <TableHead className="text-end">Stressed LCR</TableHead>
                    <TableHead className="text-end">Required Top-Up</TableHead>
                    <TableHead className="text-end">Result</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stressRows.map((row) => (
                    <TableRow key={row.tenantId}>
                      <TableCell className="font-medium text-foreground">{row.tenantName}</TableCell>
                      <TableCell className="text-end font-mono text-xs tabular-nums">
                        {row.baselineLcr.toFixed(2)}x
                      </TableCell>
                      <TableCell className="text-end font-mono text-xs tabular-nums">
                        {formatCurrency(row.stressedLiabilityUsd)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-end font-mono text-xs font-semibold tabular-nums",
                          row.breachesCovenant
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-emerald-700 dark:text-emerald-400",
                        )}
                      >
                        {row.stressedLcr.toFixed(2)}x
                      </TableCell>
                      <TableCell className="text-end font-mono text-xs tabular-nums">
                        {row.stressedShortfallUsd > 0 ? (
                          <span className="font-semibold text-rose-700 dark:text-rose-400">
                            +{formatCurrency(row.stressedShortfallUsd)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">$0</span>
                        )}
                      </TableCell>
                      <TableCell className="text-end">
                        <StatusBadge tone={row.breachesCovenant ? "danger" : "success"}>
                          {row.breachesCovenant ? "Covenant Breach" : "Pass"}
                        </StatusBadge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </PageContent>

      {/* Verify Liquidity / Top-Up Dialog */}
      <Dialog open={Boolean(verifyTarget)} onOpenChange={(o) => !o && setVerifyTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif">
              Verify Treasury Backing — {verifyTarget?.tenantName}
            </DialogTitle>
            <DialogDescription>
              Record verified bank wire top-ups, stablecoin float adjustments, or update the minimum LCR solvency covenant.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="sv-cash">Bank Cash Delta (USD)</Label>
                <Input
                  id="sv-cash"
                  type="number"
                  value={cashDelta}
                  onChange={(e) => setCashDelta(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sv-stable">Stablecoin Float Delta (USD)</Label>
                <Input
                  id="sv-stable"
                  type="number"
                  value={stableDelta}
                  onChange={(e) => setStableDelta(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sv-floor">Minimum LCR Covenant Floor (x)</Label>
              <Input
                id="sv-floor"
                type="number"
                min={1}
                max={4}
                step={0.05}
                value={lcrFloor}
                onChange={(e) => setLcrFloor(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sv-note">Proof-of-Reserve Reference / Wire ID</Label>
              <Input
                id="sv-note"
                value={verifyNote}
                onChange={(e) => setVerifyNote(e.target.value)}
                placeholder="e.g. Mercury Wire #88412 / Fireblocks Proof"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifyTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveVerification}>
              <CheckCircle2 className="me-1.5 h-3.5 w-3.5" /> Record Verification
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Two-Operator Solvency Covenant Intake Cap */}
      <SensitiveActionDialog
        open={covenantTarget !== null}
        onOpenChange={(o) => !o && setCovenantTarget(null)}
        actionKey="prop_ops.solvency_covenant_halt"
        twoOperator
        requireReason
        tenantId={covenantTarget?.rec.tenantId}
        title={
          covenantTarget?.halted
            ? `Activate Solvency Covenant Cap — ${covenantTarget.rec.tenantName}`
            : `Lift Solvency Covenant Cap — ${covenantTarget?.rec.tenantName ?? ""}`
        }
        consequence={
          covenantTarget?.halted
            ? "Caps new funded account issuance and requires verified liquid reserve replenishment before full challenge velocity resumes."
            : "Restores normal funded account issuance after verified treasury reserves meet the minimum LCR floor."
        }
        blastRadius={[
          `Tenant: ${covenantTarget?.rec.tenantName ?? ""}`,
          `Minimum LCR Covenant: ${covenantTarget?.rec.minLcrCovenant.toFixed(2) ?? "1.50"}x`,
          "Requires second operator approval in Approval Center",
        ]}
        approvalPayload={
          covenantTarget
            ? { recordId: covenantTarget.rec.id, halted: covenantTarget.halted }
            : undefined
        }
        beforeState={
          covenantTarget
            ? { covenantHaltActive: covenantTarget.rec.covenantHaltActive }
            : undefined
        }
        afterState={
          covenantTarget ? { covenantHaltActive: covenantTarget.halted } : undefined
        }
        onExecute={() => {
          // Executed via applyPropOpsApproval upon second-operator approval.
        }}
        onApprovalInitiated={(req) => {
          toast({
            title: "Solvency covenant action submitted",
            description: `Approval request ${req.id} awaits peer Treasury sign-off.`,
          });
          setCovenantTarget(null);
        }}
      />
    </Page>
  );
}
