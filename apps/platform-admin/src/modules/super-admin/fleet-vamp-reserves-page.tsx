"use client";

import { useMemo, useState } from "react";
import {
  AlertOctagon,
  CreditCard,
  Download,
  Lock,
  ShieldAlert,
  Sparkles,
  Vault,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  adjustTenantRollingReserve,
  toggleVampCardThrottle,
  useEnterpriseFleet,
  type TenantVampRecord,
} from "@/lib/platform/enterprise-fleet-store";
import { evaluateTenantVampHealth } from "@/lib/platform/enterprise-fleet-logic";

type VampStatusFilter = "all" | "healthy" | "throttle_warning" | "vamp_breach" | "throttled";

export function FleetVampReservesPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const { vampRecords } = useEnterpriseFleet();

  const [processorFilter, setProcessorFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<VampStatusFilter>("all");

  const [reserveTarget, setReserveTarget] = useState<TenantVampRecord | null>(null);
  const [deltaUsd, setDeltaUsd] = useState("15000");
  const [nextRatePct, setNextRatePct] = useState("10");

  const [throttleTarget, setThrottleTarget] = useState<TenantVampRecord | null>(null);
  const [pendingLargeRelease, setPendingLargeRelease] = useState<{
    rec: TenantVampRecord;
    amount: number;
    ratePct: number;
  } | null>(null);

  const evaluated = useMemo(
    () =>
      vampRecords.map((rec) => ({
        rec,
        health: evaluateTenantVampHealth(rec),
      })),
    [vampRecords],
  );

  const processors = useMemo(
    () => Array.from(new Set(vampRecords.map((r) => r.processor))).sort(),
    [vampRecords],
  );

  const filteredRows = useMemo(
    () =>
      evaluated.filter(({ rec, health }) => {
        if (processorFilter !== "all" && rec.processor !== processorFilter) return false;
        if (statusFilter === "throttled" && !rec.cardCheckoutThrottled) return false;
        if (
          statusFilter !== "all" &&
          statusFilter !== "throttled" &&
          health.status !== statusFilter
        ) {
          return false;
        }
        return true;
      }),
    [evaluated, processorFilter, statusFilter],
  );

  const summary = useMemo(() => {
    const totalReserveHeld = vampRecords.reduce((s, r) => s + r.reserveHeldUsd, 0);
    const throttledCount = vampRecords.filter((r) => r.cardCheckoutThrottled).length;
    const warningOrBreach = evaluated.filter((x) => x.health.status !== "healthy").length;
    const peakVamp = evaluated.reduce((m, x) => Math.max(m, x.health.vampCombinedRatioPct), 0);
    return { totalReserveHeld, throttledCount, warningOrBreach, peakVamp };
  }, [vampRecords, evaluated]);

  const openReserveModal = (rec: TenantVampRecord, recommendedPct: number) => {
    setReserveTarget(rec);
    setDeltaUsd("15000");
    setNextRatePct(String(recommendedPct));
  };

  const handleReserveSubmit = (direction: "hold" | "release") => {
    if (!reserveTarget || !canManage) return;
    const amt = Math.abs(Number(deltaUsd));
    if (!Number.isFinite(amt) || amt <= 0) {
      toast({
        title: "Invalid tranche amount",
        description: "Enter a positive USD amount.",
        variant: "destructive",
      });
      return;
    }
    if (direction === "release" && amt > reserveTarget.reserveHeldUsd) {
      toast({
        title: "Exceeds held reserve balance",
        description: `Maximum releasable balance is ${formatCurrency(reserveTarget.reserveHeldUsd)}.`,
        variant: "destructive",
      });
      return;
    }
    const parsedRate = Number(nextRatePct);
    const rate = Number.isFinite(parsedRate)
      ? Math.max(0, Math.min(50, parsedRate))
      : reserveTarget.reserveRatePct;

    if (direction === "release" && amt >= 25_000) {
      const target = reserveTarget;
      setReserveTarget(null);
      setPendingLargeRelease({ rec: target, amount: amt, ratePct: rate });
      return;
    }

    const signed = direction === "hold" ? amt : -amt;
    const actualDelta = adjustTenantRollingReserve(reserveTarget.id, signed, rate, user.name);
    toast({
      title: actualDelta >= 0 ? "Rolling reserve held" : "Rolling reserve released",
      description: `${formatCurrency(Math.abs(actualDelta))} ${actualDelta >= 0 ? "added to" : "released from"} ${reserveTarget.tenantName} security reserve (${rate}% rate).`,
    });
    setReserveTarget(null);
  };

  const handleExport = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.rec.tenantName },
        { key: "processor", header: "Processor", value: (r) => r.rec.processor },
        { key: "tx", header: "30d Card Tx", value: (r) => r.rec.cardTxCount30d },
        { key: "cb", header: "Chargeback Ratio (%)", value: (r) => r.health.chargebackRatioPct },
        { key: "vamp", header: "Visa VAMP Combined (%)", value: (r) => r.health.vampCombinedRatioPct },
        {
          key: "autoThrottle",
          header: "Auto-Throttle Triggered",
          value: (r) => (r.health.autoThrottleTriggered ? "Yes" : "No"),
        },
        {
          key: "throttled",
          header: "Card Checkout Throttled",
          value: (r) => (r.rec.cardCheckoutThrottled ? "Yes" : "No"),
        },
        { key: "reserve", header: "Rolling Reserve Held (USD)", value: (r) => r.rec.reserveHeldUsd },
        { key: "rate", header: "Reserve Rate (%)", value: (r) => r.rec.reserveRatePct },
      ],
      `fleet-vamp-reserves-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredRows.length > 0) {
      recordAudit({
        actor: user.name,
        action: "vamp.csv_exported",
        target: "fleet-vamp-reserves",
        severity: "info",
        detail: `Exported ${filteredRows.length} VAMP/reserve row(s) to CSV.`,
      });
    }
  };

  const columns: Column<(typeof evaluated)[0]>[] = [
    {
      key: "tenant",
      header: "Tenant & Processor",
      cell: ({ rec }) => (
        <div className="min-w-0">
          <div className="font-medium text-foreground">{rec.tenantName}</div>
          <div className="text-xs text-muted-foreground">MID: {rec.processor}</div>
        </div>
      ),
      sortValue: (x) => x.rec.tenantName,
    },
    {
      key: "volume",
      header: "30d Card Tx / Vol",
      numeric: true,
      cell: ({ rec }) => (
        <div className="font-mono text-xs tabular-nums">
          <div>{rec.cardTxCount30d.toLocaleString()} tx</div>
          <div className="text-muted-foreground">{formatCurrency(rec.monthlyCardVolumeUsd)}</div>
        </div>
      ),
      sortValue: (x) => x.rec.monthlyCardVolumeUsd,
    },
    {
      key: "disputes",
      header: "Disputes / TC40",
      numeric: true,
      cell: ({ rec }) => (
        <span className="font-mono text-xs tabular-nums">
          {rec.disputeCount30d} CB / {rec.tc40FraudAlerts30d} TC40
        </span>
      ),
      sortValue: (x) => x.rec.disputeCount30d + x.rec.tc40FraudAlerts30d,
    },
    {
      key: "vamp",
      header: "VAMP Combined",
      numeric: true,
      cell: ({ health }) => (
        <div className="flex flex-wrap items-center justify-end gap-1">
          <StatusBadge
            tone={
              health.status === "vamp_breach"
                ? "danger"
                : health.status === "throttle_warning"
                  ? "warning"
                  : "success"
            }
          >
            {health.vampCombinedRatioPct.toFixed(2)}%
          </StatusBadge>
          {health.autoThrottleTriggered ? (
            <Badge
              variant="outline"
              className="border-rose-500/40 bg-rose-500/10 text-[9.5px] text-rose-700 dark:text-rose-300"
            >
              Auto-Throttle
            </Badge>
          ) : null}
        </div>
      ),
      sortValue: (x) => x.health.vampCombinedRatioPct,
    },
    {
      key: "reserve",
      header: "Rolling Reserve (90d)",
      numeric: true,
      cell: ({ rec, health }) => (
        <div className="font-mono text-xs tabular-nums">
          <div className="font-semibold">{formatCurrency(rec.reserveHeldUsd)}</div>
          <div className="text-muted-foreground">
            {rec.reserveRatePct}% held · Rec: {health.recommendedReservePct}%
          </div>
        </div>
      ),
      sortValue: (x) => x.rec.reserveHeldUsd,
    },
    {
      key: "checkout",
      header: "Card Checkout",
      cell: ({ rec }) => (
        <StatusBadge tone={rec.cardCheckoutThrottled ? "danger" : "success"}>
          {rec.cardCheckoutThrottled ? "Throttled (Crypto/Wire)" : "Card Rails Open"}
        </StatusBadge>
      ),
      sortValue: (x) => (x.rec.cardCheckoutThrottled ? 1 : 0),
    },
    {
      key: "actions",
      header: "Controls",
      cell: ({ rec, health }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => navigate("tenant-checkout-methods", { tenant: rec.tenantId })}
          >
            <CreditCard className="me-1 h-3 w-3" /> Rails
          </Button>
          {canManage ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => openReserveModal(rec, health.recommendedReservePct)}
              >
                Reserve
              </Button>
              <Button
                size="sm"
                className="h-7 px-2 text-xs"
                variant={rec.cardCheckoutThrottled ? "outline" : "destructive"}
                onClick={() => setThrottleTarget(rec)}
              >
                <Lock className="me-1 h-3 w-3" />
                {rec.cardCheckoutThrottled ? "Unthrottle" : "Throttle"}
              </Button>
            </>
          ) : null}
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
                  summary.peakVamp >= 0.9
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : summary.warningOrBreach > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.peakVamp >= 0.9
                      ? "bg-rose-600 dark:bg-rose-400"
                      : summary.warningOrBreach > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                Peak VAMP {summary.peakVamp.toFixed(2)}% (0.90% ceiling)
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Fleet VAMP/ECP &amp; Rolling Reserves
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Monitor cross-tenant Visa VAMP (0.90% combined ceiling) and Mastercard ECP thresholds, enforce card-checkout throttling, and manage 90-day security reserves.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("tenant-checkout-methods")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <CreditCard className="h-3.5 w-3.5" /> Checkout Methods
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
          aria-label="VAMP and reserve metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "all" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Rolling Reserve Pool</span>
              <Vault className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.totalReserveHeld)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              90-day chargeback collateral
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((p) => (p === "vamp_breach" ? "all" : "vamp_breach"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "vamp_breach" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Peak Tenant VAMP</span>
              <AlertOctagon
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.peakVamp >= 0.9
                    ? "text-rose-600 dark:text-rose-400"
                    : summary.peakVamp >= 0.8
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.peakVamp.toFixed(2)}%
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Visa breach ceiling: 0.90%
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((p) => (p === "throttle_warning" ? "all" : "throttle_warning"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "throttle_warning" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">At-Risk / Breached</span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.warningOrBreach > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.warningOrBreach}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Above 0.80% auto-throttle trigger
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((p) => (p === "throttled" ? "all" : "throttled"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "throttled" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Checkouts Throttled</span>
              <CreditCard
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.throttledCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.throttledCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Rerouted to Crypto / Wire rails
            </p>
          </button>
        </section>

        <Card className="border-border/80">
          <CardHeader className="space-y-3 pb-2">
            <div>
              <CardTitle className="text-base">
                Tenant Chargeback Ratio Leaderboard &amp; Rolling Reserve Ledger
              </CardTitle>
              <CardDescription>
                Releases of $25,000+ and card-rail throttles require two-operator approval via Approval Center. Reserve rates clamp strictly between 0% and 50%.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "vamp_breach", label: "Breach" },
                    { id: "throttle_warning", label: "Warning" },
                    { id: "throttled", label: "Throttled" },
                    { id: "healthy", label: "Healthy" },
                  ] as const
                ).map((tab) => (
                  <Button
                    key={tab.id}
                    size="sm"
                    variant={statusFilter === tab.id ? "default" : "outline"}
                    onClick={() => setStatusFilter(tab.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>

              <Select value={processorFilter} onValueChange={setProcessorFilter}>
                <SelectTrigger className="h-8 w-40 text-xs">
                  <SelectValue placeholder="All processors" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All processors</SelectItem>
                  {processors.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(x) => x.rec.id}
              searchableText={(x) => `${x.rec.tenantName} ${x.rec.processor} ${x.health.status}`}
              searchPlaceholder="Search tenant or processor…"
              pageSize={10}
              emptyTitle="No matching VAMP records"
              emptyDescription="Try clearing the processor or status filter."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Adjust Rolling Reserve Dialog */}
      <Dialog open={!!reserveTarget} onOpenChange={(o) => !o && setReserveTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Adjust Rolling Reserve — {reserveTarget?.tenantName}</DialogTitle>
            <DialogDescription>
              Held balance: {reserveTarget ? formatCurrency(reserveTarget.reserveHeldUsd) : "$0"}. Releases of $25,000+ route through peer Finance approval.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="vr-amt" className="text-xs">Tranche Amount (USD)</Label>
              <Input
                id="vr-amt"
                type="number"
                min={1}
                value={deltaUsd}
                onChange={(e) => setDeltaUsd(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vr-rate" className="text-xs">Reserve Rate (0–50%)</Label>
              <Input
                id="vr-rate"
                type="number"
                min={0}
                max={50}
                step={0.5}
                value={nextRatePct}
                onChange={(e) => setNextRatePct(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setReserveTarget(null)}>Cancel</Button>
            <Button variant="outline" onClick={() => handleReserveSubmit("release")}>
              Release Tranche
            </Button>
            <Button onClick={() => handleReserveSubmit("hold")}>Hold Collateral</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Card Rail Throttle gated behind two-operator SensitiveActionDialog */}
      <SensitiveActionDialog
        open={throttleTarget !== null}
        onOpenChange={(o) => !o && setThrottleTarget(null)}
        actionKey="vamp.card_throttle"
        twoOperator
        requireReason
        tenantId={throttleTarget?.tenantId}
        title={
          throttleTarget
            ? `${throttleTarget.cardCheckoutThrottled ? "Restore" : "Throttle"} card checkout rails — ${throttleTarget.tenantName}`
            : "Update card throttle"
        }
        consequence={
          throttleTarget
            ? throttleTarget.cardCheckoutThrottled
              ? `Restores Visa/Mastercard checkout processing on ${throttleTarget.tenantName}. Requires peer sign-off.`
              : `Reroutes ${throttleTarget.tenantName} card checkout exclusively to Crypto/Wire fallback to protect the master MID.`
            : ""
        }
        approvalPayload={throttleTarget ? { vampId: throttleTarget.id } : undefined}
        onExecute={() => {
          if (!throttleTarget) return;
          toggleVampCardThrottle(throttleTarget.id, user.name);
          toast({
            title: throttleTarget.cardCheckoutThrottled
              ? `Card rails restored for ${throttleTarget.tenantName}`
              : `Card rails throttled for ${throttleTarget.tenantName}`,
          });
          setThrottleTarget(null);
        }}
      />

      {/* Large Reserve Release (>= $25k) gated behind two-operator SensitiveActionDialog */}
      <SensitiveActionDialog
        open={pendingLargeRelease !== null}
        onOpenChange={(o) => !o && setPendingLargeRelease(null)}
        actionKey="vamp.reserve_adjust"
        twoOperator
        requireReason
        tenantId={pendingLargeRelease?.rec.tenantId}
        title={
          pendingLargeRelease
            ? `Release ${formatCurrency(pendingLargeRelease.amount)} reserve — ${pendingLargeRelease.rec.tenantName}`
            : "Release rolling reserve"
        }
        consequence={
          pendingLargeRelease
            ? `Releases ${formatCurrency(pendingLargeRelease.amount)} from ${pendingLargeRelease.rec.tenantName}'s 90-day security reserve and sets reserve rate to ${pendingLargeRelease.ratePct}%.`
            : ""
        }
        approvalPayload={
          pendingLargeRelease
            ? {
                vampId: pendingLargeRelease.rec.id,
                deltaUsd: -pendingLargeRelease.amount,
                ratePct: pendingLargeRelease.ratePct,
              }
            : undefined
        }
        onExecute={() => {
          if (!pendingLargeRelease) return;
          const actual = adjustTenantRollingReserve(
            pendingLargeRelease.rec.id,
            -pendingLargeRelease.amount,
            pendingLargeRelease.ratePct,
            user.name,
          );
          toast({
            title: "Rolling reserve released",
            description: `${formatCurrency(Math.abs(actual))} released for ${pendingLargeRelease.rec.tenantName}.`,
          });
          setPendingLargeRelease(null);
        }}
      />
    </Page>
  );
}
