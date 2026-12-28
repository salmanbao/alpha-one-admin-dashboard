"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Layers,
  Lock,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  IN_FLIGHT_PAYOUT_STATUSES,
  payoutAgeDays,
} from "@/lib/platform/payout-filters";
import {
  usePayouts,
  type PlatformPayout,
  type PlatformPayoutStatus,
} from "@/lib/platform/payout-store";
import { cn } from "@/lib/utils";

const STAGE_ORDER: PlatformPayoutStatus[] = [
  "pending",
  "approved",
  "processing",
  "on-hold",
  "paid",
  "rejected",
  "failed",
  "cancelled",
];

const COMPLETED_STATUSES: PlatformPayoutStatus[] = [
  "paid",
  "rejected",
  "failed",
  "cancelled",
];

function stageTone(
  status: PlatformPayoutStatus,
): "default" | "success" | "warning" | "danger" | "info" | "muted" {
  switch (status) {
    case "paid":
      return "success";
    case "approved":
    case "processing":
      return "info";
    case "pending":
    case "on-hold":
      return "warning";
    case "rejected":
    case "failed":
      return "danger";
    case "cancelled":
    default:
      return "muted";
  }
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function formatNativeTotals(totals: Array<[string, number]>): string {
  if (totals.length === 0) return "—";
  return totals.map(([cur, amt]) => formatCurrency(amt, cur)).join(" · ");
}

interface StageCompositionRow {
  status: PlatformPayoutStatus;
  count: number;
  pctOfTotal: number;
  medianAgeDays: number;
  currencyTotals: Array<[string, number]>;
  tenants: Set<string>;
  payouts: PlatformPayout[];
}

export function PayoutStageCompositionPage() {
  const { user, navigate } = usePlatform();
  const payouts = usePayouts();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canApprove =
    !isReadOnly && can(["*", "payout.approve", "payout.*", "platform.billing.*"], user);

  const tenantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) map.set(t.id, t.name);
    return map;
  }, [tenants]);

  const activeTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const [tenantFilter, setTenantFilter] = useState("all");
  const [currencyFilter, setCurrencyFilter] = useState("all");
  const [selectedStage, setSelectedStage] = useState<PlatformPayoutStatus | null>(null);

  const currencies = useMemo(() => {
    const set = new Set<string>();
    for (const p of payouts) set.add(p.currency);
    return [...set].sort();
  }, [payouts]);

  const filteredPayouts = useMemo(
    () =>
      payouts.filter((p) => {
        if (tenantFilter !== "all" && p.tenantId !== tenantFilter) return false;
        if (currencyFilter !== "all" && p.currency !== currencyFilter) return false;
        return true;
      }),
    [payouts, tenantFilter, currencyFilter],
  );

  const stageRows = useMemo((): StageCompositionRow[] => {
    const totalCount = filteredPayouts.length;
    const map = new Map<PlatformPayoutStatus, PlatformPayout[]>();
    for (const p of filteredPayouts) {
      const list = map.get(p.status) ?? [];
      list.push(p);
      map.set(p.status, list);
    }

    return [...map.entries()]
      .map(([status, list]): StageCompositionRow => {
        const curMap = new Map<string, number>();
        const tenantSet = new Set<string>();
        const ages: number[] = [];
        for (const p of list) {
          curMap.set(p.currency, (curMap.get(p.currency) ?? 0) + p.amount);
          tenantSet.add(p.tenantId);
          ages.push(payoutAgeDays(p.createdAt));
        }
        return {
          status,
          count: list.length,
          pctOfTotal: totalCount > 0 ? (list.length / totalCount) * 100 : 0,
          medianAgeDays: median(ages),
          currencyTotals: [...curMap.entries()].sort((a, b) => b[1] - a[1]),
          tenants: tenantSet,
          payouts: list,
        };
      })
      .sort((a, b) => STAGE_ORDER.indexOf(a.status) - STAGE_ORDER.indexOf(b.status));
  }, [filteredPayouts]);

  const total = filteredPayouts.length;
  const inFlight = useMemo(
    () =>
      filteredPayouts.filter((p) => IN_FLIGHT_PAYOUT_STATUSES.includes(p.status)).length,
    [filteredPayouts],
  );
  const completed = useMemo(
    () => filteredPayouts.filter((p) => COMPLETED_STATUSES.includes(p.status)).length,
    [filteredPayouts],
  );

  const selectedRow = useMemo(
    () => (selectedStage ? stageRows.find((r) => r.status === selectedStage) ?? null : null),
    [stageRows, selectedStage],
  );

  const columns: Column<StageCompositionRow>[] = useMemo(
    () => [
      {
        key: "status",
        header: "Stage",
        cell: (r) => <StatusBadge tone={stageTone(r.status)}>{r.status}</StatusBadge>,
        sortValue: (r) => STAGE_ORDER.indexOf(r.status),
      },
      {
        key: "count",
        header: "Count",
        numeric: true,
        cell: (r) => <span className="font-mono text-sm font-semibold tabular-nums">{r.count}</span>,
        sortValue: (r) => r.count,
      },
      {
        key: "share",
        header: "% of Total",
        cell: (r) => (
          <div className="flex min-w-[130px] items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${Math.min(100, r.pctOfTotal)}%` }}
              />
            </div>
            <span className="w-11 text-end font-mono text-xs tabular-nums text-muted-foreground">
              {r.pctOfTotal.toFixed(1)}%
            </span>
          </div>
        ),
        sortValue: (r) => r.pctOfTotal,
      },
      {
        key: "medianAge",
        header: "Median Age",
        numeric: true,
        cell: (r) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {r.medianAgeDays.toFixed(1)}d
          </span>
        ),
        sortValue: (r) => r.medianAgeDays,
      },
      {
        key: "nativeVolume",
        header: "Volume (Native)",
        numeric: true,
        cell: (r) => (
          <span className="font-mono text-xs font-medium tabular-nums">
            {formatNativeTotals(r.currencyTotals)}
          </span>
        ),
        sortValue: (r) => r.currencyTotals[0]?.[1] ?? 0,
      },
      {
        key: "tenants",
        header: "Tenants",
        numeric: true,
        cell: (r) => <span className="font-mono text-sm tabular-nums">{r.tenants.size}</span>,
        sortValue: (r) => r.tenants.size,
      },
      {
        key: "actions",
        header: "Actions",
        cell: (r) => (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[10px] whitespace-nowrap"
              onClick={() => setSelectedStage(r.status)}
            >
              <ExternalLink className="me-1 h-3 w-3" /> Inspect
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const handleExport = () => {
    if (stageRows.length === 0) return;
    exportToCsv(
      stageRows,
      [
        { key: "stage", header: "Stage", value: (r) => r.status },
        { key: "count", header: "Count", value: (r) => r.count },
        { key: "pctOfTotal", header: "% of Total", value: (r) => r.pctOfTotal.toFixed(1) },
        { key: "medianAgeDays", header: "Median Age (days)", value: (r) => r.medianAgeDays.toFixed(1) },
        { key: "nativeTotals", header: "Native Volumes", value: (r) => formatNativeTotals(r.currencyTotals) },
        { key: "tenants", header: "Tenants", value: (r) => r.tenants.size },
      ],
      `payout-stage-composition-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.stage_composition.exported",
      target: "stage-composition",
      severity: "info",
      detail: `Exported stage composition breakdown (${stageRows.length} stages, tenant: ${tenantFilter}, currency: ${currencyFilter}).`,
    });
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  inFlight > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    inFlight > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {inFlight} in-flight · {completed} terminal
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Stage Composition
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Lifecycle distribution across intake (pending), adjudication (approved / on-hold), execution (processing), and terminal settlement or failure outcomes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={stageRows.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("payout-operations")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Payout Operations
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

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Payout stage composition metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Payouts</span>
              <Layers className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {total}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {inFlight + completed === total ? "100% reconciled across stages" : "Filtered scope"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">In-Flight</span>
              <Clock
                className={cn(
                  "h-4 w-4 shrink-0",
                  inFlight > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {inFlight}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pending, approved, processing, on-hold
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Terminal Outcomes</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {completed}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Paid, rejected, failed, and cancelled
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Stages</span>
              <TrendingUp className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stageRows.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Of {STAGE_ORDER.length} lifecycle states populated
            </p>
          </div>
        </section>

        {/* ══ Filter Bar ══ */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Select value={tenantFilter} onValueChange={setTenantFilter}>
            <SelectTrigger className="w-full sm:w-[200px]" aria-label="Filter by tenant">
              <SelectValue placeholder="All tenants" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tenants</SelectItem>
              {activeTenants.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={currencyFilter} onValueChange={setCurrencyFilter}>
            <SelectTrigger className="w-full sm:w-[170px]" aria-label="Filter by currency">
              <SelectValue placeholder="All currencies" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All currencies</SelectItem>
              {currencies.map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* ══ Table ══ */}
        <Card className="overflow-hidden border-border/80">
          <CardContent className="p-0 overflow-x-auto">
            <DataTable
              columns={columns}
              data={stageRows}
              rowKey={(r) => r.status}
              onRowClick={(r) => setSelectedStage(r.status)}
              pageSize={20}
              emptyTitle="No payout data"
              emptyDescription="No payouts match the current tenant and currency filters."
            />
          </CardContent>
        </Card>

        <div className="rounded-lg border border-border/70 bg-muted/40 p-4 text-xs text-muted-foreground">
          <p className="mb-1.5 flex items-center gap-1.5 font-medium text-foreground">
            <Clock className="h-4 w-4" /> Stage Definitions
          </p>
          <ul className="list-disc list-inside space-y-1">
            <li><strong>pending:</strong> Initial intake — trader submitted a payout request awaiting firm review.</li>
            <li><strong>approved:</strong> Adjudication — tenant firm approved disbursement for rail dispatch.</li>
            <li><strong>processing:</strong> Execution — payout is currently in-flight on the settlement rail.</li>
            <li><strong>on-hold:</strong> Paused for compliance, KYC, AML, or source-of-funds review.</li>
            <li><strong>paid:</strong> Settlement completed successfully.</li>
            <li><strong>rejected:</strong> Rail or operator declined the payout decision.</li>
            <li><strong>failed:</strong> Rail transfer attempt failed after dispatch (eligible for retry).</li>
            <li><strong>cancelled:</strong> Operator voided the request before execution.</li>
          </ul>
        </div>
      </PageContent>

      {/* Stage Drilldown Sheet */}
      <Sheet
        open={selectedRow !== null}
        onOpenChange={(open) => !open && setSelectedStage(null)}
      >
        <SheetContent size="lg">
          {selectedRow && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2 capitalize">
                  <StatusBadge tone={stageTone(selectedRow.status)}>
                    {selectedRow.status}
                  </StatusBadge>
                  Stage Breakdown
                </SheetTitle>
                <SheetDescription>
                  {selectedRow.count} payout{selectedRow.count === 1 ? "" : "s"} ({selectedRow.pctOfTotal.toFixed(1)}% of scope) · Median age {selectedRow.medianAgeDays.toFixed(1)}d ·{" "}
                  {formatNativeTotals(selectedRow.currencyTotals)}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-3">
                <div className="space-y-2">
                  {selectedRow.payouts.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/80 p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold">{p.reference}</p>
                        <p className="text-muted-foreground">
                          {p.tenantName ?? tenantNameMap.get(p.tenantId) ?? p.tenantId} · {p.traderName} · {payoutAgeDays(p.createdAt)}d
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-medium tabular-nums">
                          {formatCurrency(p.amount, p.currency)}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-[10px]"
                          onClick={() => {
                            setSelectedStage(null);
                            navigate("payout-detail", { payoutId: p.id });
                          }}
                        >
                          <ExternalLink className="me-1 h-3 w-3" />
                          Inspect
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedStage(null)}>
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const statusParam = selectedRow.status;
                    setSelectedStage(null);
                    navigate("payout-operations", { status: statusParam });
                  }}
                >
                  <ExternalLink className="me-1.5 h-3.5 w-3.5" />
                  Open Payout Operations ({selectedRow.status})
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
