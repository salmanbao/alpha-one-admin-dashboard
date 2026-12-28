"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  DollarSign,
  Download,
  ExternalLink,
  Lock,
  PauseCircle,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency, payoutStatusTone } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  holdPayout,
  usePayouts,
  type PlatformPayout,
} from "@/lib/platform/payout-store";
import { cn } from "@/lib/utils";

interface TenantSplitPayout extends PlatformPayout {
  isOutlier: boolean;
}

interface TenantSplitStat {
  tenantId: string;
  tenantName: string;
  count: number;
  currencyTotals: Array<[string, number]>;
  primaryAmount: number;
  avgSplit: number;
  minSplit: number;
  maxSplit: number;
  iqr: number;
  lowerFence: number | null;
  upperFence: number | null;
  iqrReady: boolean;
  outliers: number;
  payouts: TenantSplitPayout[];
}

function formatNativeTotals(totals: Array<[string, number]>): string {
  if (totals.length === 0) return "—";
  return totals.map(([cur, amt]) => formatCurrency(amt, cur)).join(" · ");
}

const HOLDABLE_STATUSES = new Set(["pending", "approved", "processing"]);

export function PayoutProfitSplitPage() {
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

  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [outliersOnly, setOutliersOnly] = useState(false);
  const [holdTarget, setHoldTarget] = useState<PlatformPayout | null>(null);

  const paid = useMemo(() => payouts.filter((p) => p.status === "paid"), [payouts]);

  const tenantStats = useMemo((): TenantSplitStat[] => {
    const map = new Map<string, PlatformPayout[]>();
    for (const p of paid) {
      const list = map.get(p.tenantId) ?? [];
      list.push(p);
      map.set(p.tenantId, list);
    }

    return [...map.entries()]
      .map(([tenantId, list]): TenantSplitStat => {
        const tenantName = list[0]?.tenantName ?? tenantNameMap.get(tenantId) ?? tenantId;
        const splits = list.map((p) => p.profitSplit);
        const sorted = [...splits].sort((a, b) => a - b);
        const avgSplit = splits.reduce((s, v) => s + v, 0) / splits.length;
        const minSplit = sorted[0];
        const maxSplit = sorted[sorted.length - 1];
        const q1 = sorted[Math.floor(sorted.length * 0.25)];
        const q3 = sorted[Math.floor(sorted.length * 0.75)];
        const iqr = q3 - q1;
        const iqrReady = splits.length >= 3 && iqr > 0;
        const lowerFence = iqrReady ? q1 - 1.5 * iqr : null;
        const upperFence = iqrReady ? q3 + 1.5 * iqr : null;

        const currencyMap = new Map<string, number>();
        for (const p of list) {
          currencyMap.set(p.currency, (currencyMap.get(p.currency) ?? 0) + p.amount);
        }
        const currencyTotals = [...currencyMap.entries()].sort((a, b) => b[1] - a[1]);

        const taggedPayouts: TenantSplitPayout[] = list
          .map((p) => ({
            ...p,
            isOutlier:
              iqrReady &&
              lowerFence !== null &&
              upperFence !== null &&
              (p.profitSplit < lowerFence || p.profitSplit > upperFence),
          }))
          .sort((a, b) => Number(b.isOutlier) - Number(a.isOutlier) || b.profitSplit - a.profitSplit);

        const outliers = taggedPayouts.filter((p) => p.isOutlier).length;

        return {
          tenantId,
          tenantName,
          count: list.length,
          currencyTotals,
          primaryAmount: currencyTotals[0]?.[1] ?? 0,
          avgSplit,
          minSplit,
          maxSplit,
          iqr,
          lowerFence,
          upperFence,
          iqrReady,
          outliers,
          payouts: taggedPayouts,
        };
      })
      .sort((a, b) => b.outliers - a.outliers || b.avgSplit - a.avgSplit);
  }, [paid, tenantNameMap]);

  const filteredStats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenantStats.filter((t) => {
      if (outliersOnly && t.outliers === 0) return false;
      if (q && !`${t.tenantName} ${t.tenantId}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tenantStats, search, outliersOnly]);

  const avgSplitAll =
    tenantStats.length > 0
      ? tenantStats.reduce((s, t) => s + t.avgSplit, 0) / tenantStats.length
      : 0;
  const outlierCount = tenantStats.reduce((s, t) => s + t.outliers, 0);
  const tenantsWithOutliers = tenantStats.filter((t) => t.outliers > 0).length;

  const selectedTenant = useMemo(
    () => (selectedTenantId ? tenantStats.find((t) => t.tenantId === selectedTenantId) ?? null : null),
    [tenantStats, selectedTenantId],
  );

  const handleExport = () => {
    if (filteredStats.length === 0) return;
    exportToCsv(
      filteredStats,
      [
        { key: "tenantName", header: "Tenant", value: (t) => t.tenantName },
        { key: "count", header: "Paid Payouts", value: (t) => t.count },
        {
          key: "nativePaid",
          header: "Paid Volume (Native Currency)",
          value: (t) => formatNativeTotals(t.currencyTotals),
        },
        { key: "avgSplit", header: "Avg Split %", value: (t) => t.avgSplit.toFixed(1) },
        { key: "minSplit", header: "Min Split %", value: (t) => t.minSplit.toFixed(1) },
        { key: "maxSplit", header: "Max Split %", value: (t) => t.maxSplit.toFixed(1) },
        {
          key: "iqrFence",
          header: "IQR Fence",
          value: (t) =>
            t.iqrReady && t.lowerFence !== null && t.upperFence !== null
              ? `${t.lowerFence.toFixed(1)}% - ${t.upperFence.toFixed(1)}%`
              : "Insufficient spread",
        },
        { key: "outliers", header: "Outliers", value: (t) => t.outliers },
      ],
      `profit-split-governance-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.profit_split.exported",
      target: "profit-split-governance",
      severity: "info",
      detail: `Exported profit-split governance report (${filteredStats.length} tenant(s), outliersOnly: ${outliersOnly}).`,
    });
  };

  const columns: Column<TenantSplitStat>[] = useMemo(
    () => [
      {
        key: "tenant",
        header: "Tenant",
        cell: (t) => (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{t.tenantName}</span>
            {t.outliers > 0 ? (
              <Badge
                variant="outline"
                className="border-rose-500/30 bg-rose-500/10 text-[10px] text-rose-700 dark:border-rose-400/30 dark:text-rose-400"
              >
                {t.outliers} outlier{t.outliers === 1 ? "" : "s"}
              </Badge>
            ) : null}
          </div>
        ),
        sortValue: (t) => t.tenantName,
      },
      {
        key: "count",
        header: "Paid Payouts",
        numeric: true,
        cell: (t) => <span className="font-mono text-sm tabular-nums">{t.count}</span>,
        sortValue: (t) => t.count,
      },
      {
        key: "totalAmount",
        header: "Paid Volume (Native)",
        numeric: true,
        sortValue: (t) => t.primaryAmount,
        cell: (t) => (
          <span className="font-mono text-xs font-medium tabular-nums text-foreground">
            {formatNativeTotals(t.currencyTotals)}
          </span>
        ),
      },
      {
        key: "avgSplit",
        header: "Avg Split %",
        numeric: true,
        sortValue: (t) => t.avgSplit,
        cell: (t) => (
          <span
            className={cn(
              "font-mono text-sm tabular-nums",
              Math.abs(t.avgSplit - 80) > 10
                ? "font-semibold text-rose-600 dark:text-rose-400"
                : "text-emerald-600 dark:text-emerald-400",
            )}
          >
            {t.avgSplit.toFixed(1)}%
          </span>
        ),
      },
      {
        key: "range",
        header: "Split Range",
        numeric: true,
        sortValue: (t) => t.maxSplit - t.minSplit,
        cell: (t) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {t.minSplit.toFixed(1)}% – {t.maxSplit.toFixed(1)}%
          </span>
        ),
      },
      {
        key: "outliers",
        header: "Outliers",
        numeric: true,
        sortValue: (t) => t.outliers,
        cell: (t) =>
          t.iqrReady ? (
            <span
              className={cn(
                "font-mono text-sm tabular-nums",
                t.outliers > 0
                  ? "font-semibold text-rose-600 dark:text-rose-400"
                  : "text-emerald-600 dark:text-emerald-400",
              )}
            >
              {t.outliers}
            </span>
          ) : (
            <span className="text-[11px] text-muted-foreground">IQR n/a</span>
          ),
      },
      {
        key: "actions",
        header: "Actions",
        cell: (t) => (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[10px] whitespace-nowrap"
              onClick={() => setSelectedTenantId(t.tenantId)}
            >
              <ExternalLink className="me-1 h-3 w-3" /> Inspect
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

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
                  outlierCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    outlierCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {outlierCount > 0
                  ? `${outlierCount} split outlier${outlierCount === 1 ? "" : "s"} flagged`
                  : "All tenant splits within fence"}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Profit-Split Governance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Analyze paid trader profit-split distributions per tenant in native settlement currencies with guarded IQR outlier fencing.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={filteredStats.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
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
          aria-label="Profit-split governance metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Average Split %
              </span>
              <DollarSign className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {avgSplitAll.toFixed(1)}%
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Mean across {tenantStats.length} active tenant{tenantStats.length === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Tenants Reviewed
              </span>
              <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {tenantStats.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {paid.length} settled payout records
            </p>
          </div>

          <button
            type="button"
            onClick={() => setOutliersOnly((prev) => !prev)}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              outliersOnly ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Split Outliers
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  outlierCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {outlierCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {outliersOnly ? "Showing outlier tenants only" : "Click to filter outlier tenants"}
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Firms Flagged
              </span>
              <AlertTriangle className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {tenantsWithOutliers}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tenants with 1+ IQR-flagged split
            </p>
          </div>
        </section>

        {/* ══ Filter Bar ══ */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search tenant name or ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9"
            />
          </div>
          <Button
            variant={outliersOnly ? "default" : "outline"}
            size="sm"
            onClick={() => setOutliersOnly((prev) => !prev)}
            className="h-9 gap-1.5 px-3 text-xs whitespace-nowrap"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {outliersOnly ? "Outliers Only (On)" : "Outliers Only"}
          </Button>
        </div>

        {/* ══ Table ══ */}
        <Card className="overflow-hidden border-border/80">
          <CardContent className="p-0 overflow-x-auto">
            <DataTable
              columns={columns}
              data={filteredStats}
              rowKey={(t) => t.tenantId}
              onRowClick={(t) => setSelectedTenantId(t.tenantId)}
              pageSize={20}
              emptyTitle="No matching tenants"
              emptyDescription="No paid payout profit-split records match the active filter."
            />
          </CardContent>
        </Card>

        <div className="rounded-lg border border-border/70 bg-muted/40 p-4 text-xs text-muted-foreground">
          <p className="mb-1.5 flex items-center gap-1.5 font-medium text-foreground">
            <AlertTriangle className="h-4 w-4" /> Governance Notes
          </p>
          <ul className="list-disc list-inside space-y-1">
            <li>Paid volume is aggregated strictly per native settlement currency — GBP, EUR, and USD are never summed together.</li>
            <li>IQR outlier detection requires at least 3 paid payouts and a non-zero interquartile range (<code>IQR &gt; 0</code>) so uniform cohorts do not produce false flags.</li>
            <li>Click any tenant row to inspect its IQR fence, outlier payout badges, and compliance actions.</li>
          </ul>
        </div>
      </PageContent>

      {/* Tenant Breakdown Sheet */}
      <Sheet
        open={selectedTenant !== null}
        onOpenChange={(open) => !open && setSelectedTenantId(null)}
      >
        <SheetContent size="lg">
          {selectedTenant && (
            <>
              <SheetHeader>
                <SheetTitle>{selectedTenant.tenantName} — Profit Split</SheetTitle>
                <SheetDescription>
                  Avg {selectedTenant.avgSplit.toFixed(1)}% · Range {selectedTenant.minSplit.toFixed(1)}% –{" "}
                  {selectedTenant.maxSplit.toFixed(1)}% · {formatNativeTotals(selectedTenant.currencyTotals)}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-md border border-border/80 bg-muted/30 p-3">
                    <p className="text-muted-foreground">IQR Fence</p>
                    <p className="mt-1 font-mono font-semibold tabular-nums">
                      {selectedTenant.iqrReady &&
                      selectedTenant.lowerFence !== null &&
                      selectedTenant.upperFence !== null
                        ? `${selectedTenant.lowerFence.toFixed(1)}% – ${selectedTenant.upperFence.toFixed(1)}%`
                        : "Insufficient spread (n < 3 or IQR = 0)"}
                    </p>
                  </div>
                  <div className="rounded-md border border-border/80 bg-muted/30 p-3">
                    <p className="text-muted-foreground">Flagged Outliers</p>
                    <p
                      className={cn(
                        "mt-1 font-mono font-semibold tabular-nums",
                        selectedTenant.outliers > 0
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-600 dark:text-emerald-400",
                      )}
                    >
                      {selectedTenant.outliers} of {selectedTenant.count}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {selectedTenant.payouts.map((p) => (
                    <div
                      key={p.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 rounded-md border p-2.5 text-xs",
                        p.isOutlier
                          ? "border-rose-500/40 bg-rose-500/5 dark:border-rose-400/30 dark:bg-rose-950/20"
                          : "border-border/80",
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-mono font-semibold">{p.reference}</p>
                          <StatusBadge tone={payoutStatusTone(p.status)}>{p.status}</StatusBadge>
                          {p.isOutlier ? (
                            <Badge
                              variant="outline"
                              className="border-rose-500/40 text-[10px] text-rose-700 dark:text-rose-400"
                            >
                              Outlier
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-muted-foreground">
                          {p.traderName} · Split {p.profitSplit}%
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-medium tabular-nums">
                          {formatCurrency(p.amount, p.currency)}
                        </span>
                        {canApprove && HOLDABLE_STATUSES.has(p.status) ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-[10px]"
                            onClick={() => setHoldTarget(p)}
                          >
                            <PauseCircle className="me-1 h-3 w-3" /> Hold
                          </Button>
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-[10px]"
                          onClick={() => {
                            setSelectedTenantId(null);
                            navigate("payout-detail", { payoutId: p.id });
                          }}
                        >
                          <ExternalLink className="me-1 h-3 w-3" /> Inspect
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedTenantId(null)}>
                  Close
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelectedTenantId(null);
                    navigate("tenant-detail", { id: selectedTenant.tenantId });
                  }}
                >
                  <ExternalLink className="me-1.5 h-3.5 w-3.5" />
                  View Tenant Profile
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      <SensitiveActionDialog
        open={holdTarget !== null}
        onOpenChange={(open) => {
          if (!open) setHoldTarget(null);
        }}
        actionKey="payout.compliance_hold"
        title={
          holdTarget
            ? `Place compliance hold on ${holdTarget.reference}`
            : "Place compliance hold"
        }
        consequence={
          holdTarget
            ? `Freezes ${formatCurrency(holdTarget.amount, holdTarget.currency)} for ${holdTarget.traderName} pending profit-split review.`
            : "Freezes the selected payout pending review."
        }
        tenantId={holdTarget?.tenantId}
        requireReason
        onExecute={(reason) => {
          if (!holdTarget) return;
          const res = holdPayout(holdTarget.id, user.name, reason);
          if (res.ok) {
            toast({
              title: `Compliance hold placed — ${holdTarget.reference}`,
              description: `${formatCurrency(holdTarget.amount, holdTarget.currency)} frozen pending profit-split audit.`,
            });
          } else {
            throw new Error(res.error ?? "Unable to place compliance hold.");
          }
        }}
      />
    </Page>
  );
}
