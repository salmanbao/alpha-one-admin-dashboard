"use client";

/**
 * Cross-Tenant Queue Overview — research item #18.
 *
 * Shows per-tenant queue counts for KYC / Risk / Payouts / Support so
 * operators can identify operational problems BEFORE the tenant complains.
 *
 * Highlights: aging queues, SLA breaches, growing queues, stuck queues,
 * tenant degradation.
 */

import { useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { useTenants } from "@/lib/platform/tenant-store";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/platform/status";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";
import {
  getTenantKyc,
  getTenantPayouts,
  getTenantBreaches,
  getTenantTickets,
} from "@/lib/platform/mock-data";
import type { TenantContext } from "@/lib/platform/types";
import {
  Building2,
  Inbox,
  ShieldAlert,
  Wallet,
  AlertTriangle,
  ArrowUpRight,
  Download,
  Headphones,
  Siren,
} from "lucide-react";
import { computeOldestQueueAgeHours, formatAgeHours } from "@/lib/platform/dashboard-flow-helpers";
import { cn } from "@/lib/utils";

function parseParams(params: Record<string, string>): { queue?: string } {
  return {
    queue: params.queue,
  };
}

interface QueueRow {
  tenant: TenantContext;
  kyc: number;
  risk: number;
  payouts: number;
  support: number;
  total: number;
  hasAlert: boolean;
  oldestAge: number | null;
  slaBreached: boolean;
}

export function CrossTenantQueuesPage() {
  const { user, navigate, router } = usePlatform();
  const canPayoutOps = can(["payout.read", "payout.*"], user);
  const canSupportAssist = can("platform.support-assist.read", user);
  const tenants = useTenants();
  const [selectedQueueRow, setSelectedQueueRow] = useState<QueueRow | null>(null);

  // Deep-link params — hub queue buttons + attention items pass
  // `?queue=<kyc|payouts|risk|support>` and optional `?tenant=<id>`.
  const { queue: queueParam } = useMemo(
    () => parseParams(router.params),
    [router.params],
  );
  const queueFilter = (["kyc", "risk", "payouts", "support"] as const).includes(
    queueParam as "kyc" | "risk" | "payouts" | "support",
  )
    ? queueParam
    : undefined;

  const [slaFilter, setSlaFilter] = useState<"all" | "breached" | "ok">("all");

  // Sync the filter back to the URL (§51) — clearing it drops the param.
  const setQueueFilter = (value: string | undefined) => {
    const next = { ...router.params };
    if (value && value !== "all") next.queue = value;
    else delete next.queue;
    navigate("cross-tenant-queues", next, { replace: true });
  };

  // Async seam (frontend-first): queue roll-up resolves via the mock layer.
  // Key to tenants.length so new tenants appear after creation.
  const {
    data: rows = [] as QueueRow[],
    loading,
    error,
    retry,
  } = useAsyncMock(
    () =>
      mockAsync(
        () => {
          return (function (): QueueRow[] {
            return tenants
              .filter((t) => t.id !== "platform")
              .map((t) => {
                const kyc = getTenantKyc(t.id).filter(
                  (k) => k.status === "pending" || k.status === "review",
                ).length;
                const risk = getTenantBreaches(t.id).filter(
                  (b) => b.status === "open",
                ).length;
                const payouts = getTenantPayouts(t.id).filter(
                  (p) => p.status === "pending",
                ).length;
                const support = getTenantTickets(t.id).filter(
                  (tk) => tk.status === "open",
                ).length;
                const total = kyc + risk + payouts + support;
                // Derive oldest item age and SLA breach status from timestamps
                const kycItems = getTenantKyc(t.id).filter(
                  (k) => k.status === "pending" || k.status === "review",
                );
                const riskItems = getTenantBreaches(t.id).filter(
                  (b) => b.status === "open",
                );
                const payoutItems = getTenantPayouts(t.id).filter(
                  (p) => p.status === "pending",
                );
                const supportItems = getTenantTickets(t.id).filter(
                  (tk) => tk.status === "open",
                );

                const oldestAge = computeOldestQueueAgeHours([
                  ...kycItems.map((k) => k.submittedAt),
                  ...riskItems.map((b) => b.triggeredAt),
                  ...payoutItems.map((p) => p.createdAt),
                  ...supportItems.map((tk) => tk.createdAt),
                ]);

                const slaWindows = { payouts: 24 }; // 24h payout SLA baseline
                const slaBreached =
                  oldestAge != null && oldestAge > slaWindows.payouts;

                return {
                  tenant: t,
                  kyc,
                  risk,
                  payouts,
                  support,
                  total,
                  hasAlert: total > 5 || payouts > 2 || risk > 3,
                  oldestAge,
                  slaBreached,
                };
              })
              .sort((a, b) => b.total - a.total);
          })();
        },
        { delayMs: 450 },
      ),
    [tenants.length], // re-run when tenant roster changes (P0-1)
  );

  const totalKyc = rows.reduce((s, r) => s + r.kyc, 0);
  const totalRisk = rows.reduce((s, r) => s + r.risk, 0);
  const totalPayouts = rows.reduce((s, r) => s + r.payouts, 0);
  const totalSupport = rows.reduce((s, r) => s + r.support, 0);
  const alertCount = rows.filter((r) => r.hasAlert).length;

  // QUEUE_THRESHOLDS — one source of truth for all four threshold vocabularies (P2-1)
  const QUEUE_THRESHOLDS = {
    kycOverThreshold: 5,
    payoutsOverThreshold: 2,
    riskOverThreshold: 3,
  };

  // Trend analysis data — 30-day historical queue counts per tenant
  // Removed fabricated Math.sin/i*0.3 drift (P0-3). Charts replaced with aging/SLA columns.

  const cols: Column<QueueRow>[] = [
    {
      key: "tenant",
      header: "Tenant",
      sortValue: (r) => r.tenant.name,
      cell: (r) => (
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-muted-foreground" />
          <span className="font-medium">{r.tenant.name}</span>
          <Badge variant="outline" className="text-[10px]">
            {r.tenant.plan}
          </Badge>
        </div>
      ),
    },
    {
      key: "kyc",
      header: "KYC",
      numeric: true,
      sortValue: (r) => r.kyc,
      cell: (r) => (
        <span className={cn(
          "font-mono tabular-nums",
          r.kyc > QUEUE_THRESHOLDS.kycOverThreshold && "text-amber-600",
        )}>
          {r.kyc}
        </span>
      ),
    },
    {
      key: "risk",
      header: "Risk",
      numeric: true,
      sortValue: (r) => r.risk,
      cell: (r) => (
        <span className={cn(
          "font-mono tabular-nums",
          r.risk > QUEUE_THRESHOLDS.riskOverThreshold && "text-amber-600",
        )}>
          {r.risk}
        </span>
      ),
    },
    {
      key: "payouts",
      header: "Payouts",
      numeric: true,
      sortValue: (r) => r.payouts,
      cell: (r) =>
        canPayoutOps ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate("payout-operations", { tenant: r.tenant.id });
            }}
            className={cn(
              "font-mono tabular-nums underline-offset-2 hover:underline",
              r.payouts > QUEUE_THRESHOLDS.payoutsOverThreshold &&
                "font-semibold text-rose-600 dark:text-rose-400",
            )}
            title={`Inspect ${r.tenant.name} payouts`}
          >
            {r.payouts}
          </button>
        ) : (
          <span
            className={cn(
              "font-mono tabular-nums",
              r.payouts > QUEUE_THRESHOLDS.payoutsOverThreshold &&
                "font-semibold text-rose-600 dark:text-rose-400",
            )}
          >
            {r.payouts}
          </span>
        ),
    },
    {
      key: "support",
      header: "Support",
      numeric: true,
      sortValue: (r) => r.support,
      cell: (r) => <span className="font-mono tabular-nums">{r.support}</span>,
    },
    {
      key: "total",
      header: "Total",
      numeric: true,
      sortValue: (r) => r.total,
      cell: (r) => (
        <span className={cn(
          "font-mono tabular-nums font-medium",
          r.total > QUEUE_THRESHOLDS.kycOverThreshold && "text-rose-600 dark:text-rose-400",
        )}>
          {r.total}
        </span>
      ),
    },
    {
      key: "oldestAge",
      header: "Oldest",
      numeric: true,
      sortValue: (r) => r.oldestAge ?? -1,
      cell: (r) => {
        if (r.oldestAge == null) return <span className="text-muted-foreground">—</span>;
        const hrs = r.oldestAge;
        const tone = hrs > 24 ? "warning" : "default";
        return (
          <StatusBadge tone={tone} className="text-xs tabular-nums">
            {formatAgeHours(hrs)}
          </StatusBadge>
        );
      },
    },
    {
      key: "slaBreached",
      header: "SLA",
      cell: (r) => {
        if (r.slaBreached) {
          return (
            <StatusBadge tone="danger" className="text-xs">
              <AlertTriangle className="h-3 w-3" /> Breached
            </StatusBadge>
          );
        }
        return <StatusBadge tone="success" className="text-xs">OK</StatusBadge>;
      },
    },
  ];

  // KPI emphasis based on selected queue filter
  const kpiToneOverrides = useMemo(() => {
    if (!queueFilter) return {};
    return {
      kyc: queueFilter === "kyc" ? "warning" as const : "default" as const,
      risk: queueFilter === "risk" ? "warning" as const : "default" as const,
      payouts: queueFilter === "payouts" ? "negative" as const : "default" as const,
      support: queueFilter === "support" ? "default" as const : "default" as const,
    };
  }, [queueFilter]);

  const handleExportCsv = () => {
    exportToCsv(
      rows,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.tenant.name },
        { key: "plan", header: "Plan", value: (r) => r.tenant.plan },
        { key: "kyc", header: "KYC Pending", value: (r) => r.kyc },
        { key: "risk", header: "Risk Open", value: (r) => r.risk },
        { key: "payouts", header: "Payouts Pending", value: (r) => r.payouts },
        { key: "support", header: "Support Open", value: (r) => r.support },
        { key: "total", header: "Total Backlog", value: (r) => r.total },
        { key: "oldestHours", header: "Oldest Age (h)", value: (r) => r.oldestAge ?? 0 },
        { key: "sla", header: "SLA Status", value: (r) => (r.slaBreached ? "Breached" : "OK") },
      ],
      `cross-tenant-queues-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    toast({
      title: "Queue report exported",
      description: `Exported ${rows.length} tenant queue snapshots to CSV.`,
    });
  };

  const handleEscalateTenantQueue = (row: QueueRow) => {
    recordAudit({
      actor: user.name,
      action: "queues.sla_escalated",
      target: row.tenant.id,
      tenantId: row.tenant.id,
      severity: row.slaBreached ? "critical" : "warning",
      detail: `Escalated queue backlog for ${row.tenant.name} (KYC=${row.kyc}, Risk=${row.risk}, Payouts=${row.payouts}, Support=${row.support}; oldest=${row.oldestAge != null ? formatAgeHours(row.oldestAge) : "n/a"}).`,
    });
    toast({
      title: "Queue backlog escalated",
      description: `Escalated ${row.tenant.name}'s ${row.total} open items to Platform Ops on-call.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Cross-Tenant Queues"
        description="Monitor KYC, risk, payout, and support backlogs across all prop firms. Select any tenant row to inspect SLA aging or escalate."
        icon={Inbox}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv} disabled={rows.length === 0}>
              <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            {canPayoutOps ? (
              <Button size="sm" variant="outline" onClick={() => navigate("payout-operations")}>
                Payout Operations <ArrowUpRight className="ms-1 h-3.5 w-3.5" />
              </Button>
            ) : canSupportAssist ? (
              <Button size="sm" variant="outline" onClick={() => navigate("support-assist")}>
                Support Assist <ArrowUpRight className="ms-1 h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={rows !== undefined}
          loadingLabel="Loading cross-tenant queues…"
        >
        {/* Status chip row — ?queue= filter + SLA filter */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: "all", label: "All Queues" },
              { id: "kyc", label: "KYC" },
              { id: "risk", label: "Risk" },
              { id: "payouts", label: "Payouts" },
              { id: "support", label: "Support" },
            ] as const).map((tab) => {
              const active = tab.id === "all" ? !queueFilter || queueFilter === "all" : queueFilter === tab.id;
              return (
                <Button
                  key={tab.id}
                  size="sm"
                  className="h-8 text-xs"
                  variant={active ? "default" : "outline"}
                  onClick={() => setQueueFilter(tab.id)}
                >
                  {tab.label}
                </Button>
              );
            })}
          </div>
          <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5 text-xs">
            {(
              [
                { id: "all", label: "All SLA" },
                { id: "breached", label: "Breached" },
                { id: "ok", label: "Within SLA" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlaFilter(s.id)}
                className={cn(
                  "rounded px-2.5 py-1 transition-colors",
                  slaFilter === s.id
                    ? "bg-background font-medium text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* KPI row with filter-aware tone emphasis */}
        <div className="grid gap-3 sm:grid-cols-4">
          <MetricCard
            label="KYC pending"
            value={totalKyc}
            icon={Inbox}
            tone={kpiToneOverrides.kyc}
            onClick={() => setQueueFilter(queueFilter === "kyc" ? "all" : "kyc")}
          />
          <MetricCard
            label="Risk open"
            value={totalRisk}
            icon={ShieldAlert}
            tone={kpiToneOverrides.risk}
            onClick={() => setQueueFilter(queueFilter === "risk" ? "all" : "risk")}
          />
          <MetricCard
            label="Payouts pending"
            value={totalPayouts}
            icon={Wallet}
            tone={kpiToneOverrides.payouts}
            onClick={() => setQueueFilter(queueFilter === "payouts" ? "all" : "payouts")}
          />
          <MetricCard
            label="Support open"
            value={totalSupport}
            icon={AlertTriangle}
            tone={kpiToneOverrides.support}
            onClick={() => setQueueFilter(queueFilter === "support" ? "all" : "support")}
          />
        </div>

        <Card>
          <CardContent className="pt-4">
            <DataTable
              columns={cols}
              data={rows.filter((r) => {
                if (queueFilter && queueFilter !== "all") {
                  if (r[queueFilter as "kyc" | "risk" | "payouts" | "support"] <= 0) return false;
                }
                if (slaFilter === "breached" && !r.slaBreached) return false;
                if (slaFilter === "ok" && r.slaBreached) return false;
                return true;
              })}
              rowKey={(r) => r.tenant.id}
              pageSize={10}
              searchableText={(r) => `${r.tenant.name} ${r.tenant.plan}`}
              searchPlaceholder="Search tenants by name or plan…"
              onRowClick={(row) => setSelectedQueueRow(row)}
            />
          </CardContent>
        </Card>

        {rows.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-4 py-12">
              <AlertTriangle
                className="h-12 w-12 text-rose-500/50 mx-auto"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground text-center">
                No tenants yet — provision one from Tenants → Create
              </p>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Aging &amp; SLA Summary</CardTitle>
            <CardDescription className="text-xs">
              Oldest pending item age per tenant; SLA breach markers for items &gt;24h
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {rows.map((r) => {
                const oldest = r.oldestAge;
                if (oldest == null) return null;
                return (
                  <button
                    type="button"
                    key={r.tenant.id}
                    onClick={() => navigate("tenant-detail", { id: r.tenant.id })}
                    className="rounded-lg border p-3 text-start text-xs transition hover:border-primary/40 hover:bg-muted/40"
                  >
                    <span className="block truncate font-medium text-foreground">
                      {r.tenant.name}
                    </span>
                    <div className="mt-1.5 flex items-center justify-between gap-1.5">
                      <span className="font-mono text-muted-foreground tabular-nums">
                        Oldest {formatAgeHours(oldest)}
                      </span>
                      <span
                        className={cn(
                          "font-medium",
                          r.slaBreached
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-700 dark:text-emerald-400",
                        )}
                      >
                        {r.slaBreached ? "Breached" : "OK"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card/60 px-4 py-3 text-xs text-muted-foreground">
          <span>
            <span className="font-medium text-foreground">
              {alertCount} tenant{alertCount === 1 ? "" : "s"}
            </span>{" "}
            above triage threshold (&gt;{QUEUE_THRESHOLDS.kycOverThreshold} total items, &gt;
            {QUEUE_THRESHOLDS.payoutsOverThreshold} payouts, or &gt;{QUEUE_THRESHOLDS.riskOverThreshold} risk breaches).
          </span>
          <span className="font-mono tabular-nums">SLA target: 24h</span>
        </div>
        </PageAsyncBoundary>
      </PageContent>

      {/* Queue Aging Drill-Down Sheet */}
      <Sheet open={Boolean(selectedQueueRow)} onOpenChange={(o) => !o && setSelectedQueueRow(null)}>
        <SheetContent className="sm:max-w-md overflow-y-auto">
          {selectedQueueRow ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedQueueRow.tenant.name} — Queue Aging</SheetTitle>
                <SheetDescription className="capitalize">
                  {selectedQueueRow.tenant.plan} plan · {selectedQueueRow.total} pending item(s) ·{" "}
                  {selectedQueueRow.slaBreached ? "SLA Breached" : "Within SLA"}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">KYC Pending</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">{selectedQueueRow.kyc}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Risk Breaches</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">{selectedQueueRow.risk}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Payouts Pending</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">{selectedQueueRow.payouts}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Support Tickets</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">{selectedQueueRow.support}</p>
                  </div>
                </div>

                <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Oldest Item Age</span>
                    <span className="font-mono font-semibold">
                      {selectedQueueRow.oldestAge != null ? formatAgeHours(selectedQueueRow.oldestAge) : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">SLA Baseline</span>
                    <span className="font-mono">24h payout / triage SLA</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Button
                    size="sm"
                    variant="destructive"
                    className="w-full justify-start"
                    onClick={() => handleEscalateTenantQueue(selectedQueueRow)}
                  >
                    <Siren className="me-2 h-4 w-4" /> Escalate Queue Backlog to On-Call
                  </Button>
                  {canPayoutOps ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-start"
                      onClick={() => {
                        const id = selectedQueueRow.tenant.id;
                        setSelectedQueueRow(null);
                        navigate("payout-operations", { tenant: id });
                      }}
                    >
                      <Wallet className="me-2 h-4 w-4" /> Jump to Payout Operations
                    </Button>
                  ) : null}
                  {canSupportAssist ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-start"
                      onClick={() => {
                        setSelectedQueueRow(null);
                        navigate("support-assist");
                      }}
                    >
                      <Headphones className="me-2 h-4 w-4" /> Open Support Assist
                    </Button>
                  ) : null}
                </div>
              </div>
              <SheetFooter className="mt-6">
                <Button
                  variant="outline"
                  onClick={() => {
                    const id = selectedQueueRow.tenant.id;
                    setSelectedQueueRow(null);
                    navigate("tenant-detail", { id });
                  }}
                >
                  Open Tenant Detail <ArrowUpRight className="ms-1 h-3.5 w-3.5" />
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}