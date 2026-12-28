"use client";

/**
 * Cross-Tenant Queue Overview — Terra Operations Control Plane.
 *
 * Binds live `usePayouts()`, `getAllSupportTickets()`, `useTenants()`, and
 * `useCrossTenantQueueOps()`. Uses per-queue SLA thresholds aligned with
 * `fleet-governance.ts` (Risk = 12h; KYC / Payouts / Support = 24h).
 */

import { useEffect, useMemo, useState } from "react";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePayouts, type PlatformPayout } from "@/lib/platform/payout-store";
import { getAllSupportTickets } from "@/lib/platform/support-store";
import {
  acknowledgeQueueSla,
  escalateTenantQueue,
  requeueStuckQueueItems,
  toggleTenantQueuePause,
  useCrossTenantQueueOps,
} from "@/lib/platform/cross-tenant-queue-store";
import { computeLiveQueueRollup } from "@/lib/platform/fleet-governance";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import {
  Sheet,
  SheetBody,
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
  getTenantBreaches,
  type KycRecord,
  type SupportTicket,
} from "@/lib/platform/mock-data";

type RuleBreach = ReturnType<typeof getTenantBreaches>[number];
import type { TenantContext } from "@/lib/platform/types";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Download,
  Headphones,
  Inbox,
  Lock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  Siren,
  Sparkles,
  Wallet,
} from "lucide-react";
import { computeOldestQueueAgeHours, formatAgeHours } from "@/lib/platform/dashboard-flow-helpers";
import { cn } from "@/lib/utils";

const QUEUE_THRESHOLDS = {
  kycOverThreshold: 5,
  payoutsOverThreshold: 2,
  riskOverThreshold: 3,
  totalOverThreshold: 5,
};

const QUEUE_SLA_HOURS = {
  kyc: 24,
  risk: 12,
  payouts: 24,
  support: 24,
} as const;

type QueueFilter = "all" | "kyc" | "risk" | "payouts" | "support";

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
  breachedQueues: Array<"kyc" | "risk" | "payouts" | "support">;
  kycOldest: number;
  riskOldest: number;
  payoutOldest: number;
  supportOldest: number;
  kycItems: KycRecord[];
  riskItems: RuleBreach[];
  payoutItems: PlatformPayout[];
  supportItems: SupportTicket[];
}

export function CrossTenantQueuesPage() {
  const { user, navigate, router } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canView = can(["*", "platform.queues.read"], user);
  const canManageQueues =
    !isReadOnly &&
    can(["*", "platform.queues.manage", "platform.tenants.manage", "platform.infra.manage"], user);
  const canPayoutOps = can(["*", "payout.read", "payout.*"], user);
  const canSupportAssist = can(["*", "platform.support-assist.read"], user);

  const tenants = useTenants();
  const allPayouts = usePayouts();
  const queueOps = useCrossTenantQueueOps();
  const allTickets = useMemo(() => getAllSupportTickets(), []);

  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(
    () => router.params.tenant ?? null,
  );
  const [slaFilter, setSlaFilter] = useState<"all" | "breached" | "ok">("all");
  const [pauseTarget, setPauseTarget] = useState<{
    tenantId: string;
    tenantName: string;
    nextPaused: boolean;
  } | null>(null);

  const queueParam = router.params.queue;
  const queueFilter: QueueFilter =
    queueParam === "kyc" ||
    queueParam === "risk" ||
    queueParam === "payouts" ||
    queueParam === "support"
      ? queueParam
      : "all";

  // Sync `?tenant=<id>` deep-link changes
  useEffect(() => {
    if (router.params.tenant) {
      setSelectedTenantId(router.params.tenant);
    }
  }, [router.params.tenant]);

  const setQueueFilter = (value: QueueFilter) => {
    const next = { ...router.params };
    if (value !== "all") next.queue = value;
    else delete next.queue;
    navigate("cross-tenant-queues", next, { replace: true });
  };

  const rows = useMemo<QueueRow[]>(() => {
    const nowMs = Date.now();
    return tenants
      .filter((t) => t.id !== "platform")
      .map((t) => {
        const kycItems = getTenantKyc(t.id).filter(
          (k) => k.status === "pending" || k.status === "review",
        );
        const riskItems = getTenantBreaches(t.id).filter((b) => b.status === "open");
        const payoutItems = allPayouts.filter(
          (p) => p.tenantId === t.id && (p.status === "pending" || p.status === "on-hold"),
        );
        const supportItems = allTickets.filter(
          (tk) => tk.tenantId === t.id && tk.status === "open",
        );

        const rollup = computeLiveQueueRollup(
          {
            kycTimestamps: kycItems.map((k) => k.submittedAt),
            riskTimestamps: riskItems.map((b) => b.triggeredAt),
            payoutTimestamps: payoutItems.map((p) => p.createdAt),
            supportTimestamps: supportItems.map((tk) => tk.createdAt),
          },
          nowMs,
        );

        const breachedQueues: Array<"kyc" | "risk" | "payouts" | "support"> = [];
        if (rollup.kyc.slaBreached) breachedQueues.push("kyc");
        if (rollup.risk.slaBreached) breachedQueues.push("risk");
        if (rollup.payouts.slaBreached) breachedQueues.push("payouts");
        if (rollup.support.slaBreached) breachedQueues.push("support");

        const oldestAge = computeOldestQueueAgeHours(
          [
            ...kycItems.map((k) => k.submittedAt),
            ...riskItems.map((b) => b.triggeredAt),
            ...payoutItems.map((p) => p.createdAt),
            ...supportItems.map((tk) => tk.createdAt),
          ],
          nowMs,
        );

        return {
          tenant: t,
          kyc: rollup.kyc.count,
          risk: rollup.risk.count,
          payouts: rollup.payouts.count,
          support: rollup.support.count,
          total: rollup.totalOpen,
          hasAlert:
            rollup.totalOpen > QUEUE_THRESHOLDS.totalOverThreshold ||
            rollup.payouts.count > QUEUE_THRESHOLDS.payoutsOverThreshold ||
            rollup.risk.count > QUEUE_THRESHOLDS.riskOverThreshold,
          oldestAge,
          slaBreached: breachedQueues.length > 0,
          breachedQueues,
          kycOldest: rollup.kyc.oldestHours,
          riskOldest: rollup.risk.oldestHours,
          payoutOldest: rollup.payouts.oldestHours,
          supportOldest: rollup.support.oldestHours,
          kycItems,
          riskItems,
          payoutItems,
          supportItems,
        };
      })
      .sort((a, b) => Number(b.slaBreached) - Number(a.slaBreached) || b.total - a.total);
  }, [tenants, allPayouts, allTickets]);

  const filteredRows = useMemo(
    () =>
      rows.filter((r) => {
        if (queueFilter !== "all" && r[queueFilter] <= 0) return false;
        if (slaFilter === "breached" && !r.slaBreached) return false;
        if (slaFilter === "ok" && r.slaBreached) return false;
        return true;
      }),
    [rows, queueFilter, slaFilter],
  );

  // KPI cards always reflect the active filtered slice
  const totalKyc = filteredRows.reduce((s, r) => s + r.kyc, 0);
  const totalRisk = filteredRows.reduce((s, r) => s + r.risk, 0);
  const totalPayouts = filteredRows.reduce((s, r) => s + r.payouts, 0);
  const totalSupport = filteredRows.reduce((s, r) => s + r.support, 0);
  const alertCount = filteredRows.filter((r) => r.hasAlert).length;
  const breachedCount = filteredRows.filter((r) => r.slaBreached).length;

  const selectedQueueRow = useMemo(
    () => (selectedTenantId ? rows.find((r) => r.tenant.id === selectedTenantId) ?? null : null),
    [rows, selectedTenantId],
  );

  const handleExportCsv = () => {
    recordAudit({
      actor: user.name,
      action: "queues.report_exported",
      target: "cross-tenant-queues",
      severity: "info",
      detail: `Exported cross-tenant queue report (${filteredRows.length} tenants, queue=${queueFilter}, sla=${slaFilter}).`,
    });
    exportToCsv(
      filteredRows,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.tenant.name },
        { key: "plan", header: "Plan", value: (r) => r.tenant.plan },
        { key: "kyc", header: "KYC Pending", value: (r) => r.kyc },
        { key: "risk", header: "Risk Open (12h SLA)", value: (r) => r.risk },
        { key: "payouts", header: "Payouts Pending/Hold", value: (r) => r.payouts },
        { key: "support", header: "Support Open", value: (r) => r.support },
        { key: "total", header: "Total Backlog", value: (r) => r.total },
        { key: "oldestHours", header: "Oldest Age (h)", value: (r) => r.oldestAge ?? 0 },
        { key: "breachedQueues", header: "Breached Queues", value: (r) => r.breachedQueues.join("; ") || "none" },
        { key: "sla", header: "SLA Status", value: (r) => (r.slaBreached ? "Breached" : "OK") },
        {
          key: "paused",
          header: "Queue Paused",
          value: (r) => (queueOps.pausedTenants[r.tenant.id]?.paused ? "Yes" : "No"),
        },
      ],
      `cross-tenant-queues-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleEscalate = (row: QueueRow) => {
    if (!canManageQueues) return;
    escalateTenantQueue(
      row.tenant.id,
      row.tenant.name,
      user.name,
      row.slaBreached
        ? `SLA breached on ${row.breachedQueues.join(", ")} (oldest ${row.oldestAge != null ? formatAgeHours(row.oldestAge) : "n/a"})`
        : `Triage threshold exceeded (${row.total} total open items)`,
    );
    toast({
      title: "Queue escalated",
      description: `Escalated ${row.tenant.name}'s ${row.total} open items to Platform Ops on-call.`,
    });
  };

  const handleAcknowledgeSla = (row: QueueRow) => {
    if (!canManageQueues) return;
    acknowledgeQueueSla(row.tenant.id, row.tenant.name, user.name);
    toast({
      title: "SLA warning acknowledged",
      description: `Recorded SLA acknowledgement for ${row.tenant.name}.`,
    });
  };

  const handleRequeueStuck = (row: QueueRow) => {
    if (!canManageQueues) return;
    const stuckCount = Math.max(
      1,
      row.breachedQueues.reduce((sum, q) => sum + row[q], 0),
    );
    requeueStuckQueueItems(row.tenant.id, row.tenant.name, stuckCount, user.name);
    toast({
      title: "Stuck items requeued",
      description: `Requeued ${stuckCount} overdue item(s) for ${row.tenant.name}.`,
    });
  };

  const openPauseDialog = (row: QueueRow) => {
    const currentlyPaused = Boolean(queueOps.pausedTenants[row.tenant.id]?.paused);
    // Close Sheet first to avoid nested dialogs
    setSelectedTenantId(null);
    setPauseTarget({
      tenantId: row.tenant.id,
      tenantName: row.tenant.name,
      nextPaused: !currentlyPaused,
    });
  };

  const cols: Column<QueueRow>[] = [
    {
      key: "tenant",
      header: "Tenant",
      sortValue: (r) => r.tenant.name,
      cell: (r) => {
        const paused = queueOps.pausedTenants[r.tenant.id]?.paused;
        const escalated = Boolean(queueOps.escalations[r.tenant.id]);
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="font-medium">{r.tenant.name}</span>
            <Badge variant="outline" className="text-[10px] capitalize">
              {r.tenant.plan}
            </Badge>
            {paused ? (
              <Badge variant="outline" className="border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400">
                Paused
              </Badge>
            ) : null}
            {escalated ? (
              <Badge variant="outline" className="border-rose-500/40 text-[10px] text-rose-700 dark:text-rose-400">
                Escalated
              </Badge>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "kyc",
      header: "KYC (24h)",
      numeric: true,
      sortValue: (r) => r.kyc,
      cell: (r) => (
        <span
          className={cn(
            "font-mono tabular-nums",
            r.kyc > QUEUE_THRESHOLDS.kycOverThreshold && "font-semibold text-amber-700 dark:text-amber-400",
          )}
        >
          {r.kyc}
        </span>
      ),
    },
    {
      key: "risk",
      header: "Risk (12h)",
      numeric: true,
      sortValue: (r) => r.risk,
      cell: (r) => (
        <span
          className={cn(
            "font-mono tabular-nums",
            r.risk > QUEUE_THRESHOLDS.riskOverThreshold && "font-semibold text-amber-700 dark:text-amber-400",
          )}
        >
          {r.risk}
        </span>
      ),
    },
    {
      key: "payouts",
      header: "Payouts (24h)",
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
      header: "Support (24h)",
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
        <span
          className={cn(
            "font-mono tabular-nums font-medium",
            r.total > QUEUE_THRESHOLDS.totalOverThreshold &&
              "text-rose-600 dark:text-rose-400",
          )}
        >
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
        return (
          <StatusBadge
            tone={r.slaBreached ? "danger" : r.oldestAge > 12 ? "warning" : "default"}
            className="text-xs tabular-nums"
          >
            {formatAgeHours(r.oldestAge)}
          </StatusBadge>
        );
      },
    },
    {
      key: "slaBreached",
      header: "SLA",
      sortValue: (r) => (r.slaBreached ? 1 : 0),
      cell: (r) => {
        if (r.slaBreached) {
          return (
            <StatusBadge tone="danger" className="text-xs">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Breached ({r.breachedQueues.length})
            </StatusBadge>
          );
        }
        return (
          <StatusBadge tone="success" className="text-xs">
            OK
          </StatusBadge>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedTenantId(r.tenant.id);
            }}
          >
            Inspect
          </Button>
          {canManageQueues ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                openPauseDialog(r);
              }}
            >
              {queueOps.pausedTenants[r.tenant.id]?.paused ? "Resume" : "Pause"}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  if (!canView) {
    return (
      <Page className="gap-5">
        <PageContent>
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <Lock className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium">Queue overview access required</p>
              <p className="text-xs text-muted-foreground">
                Your role does not include <code className="font-mono">platform.queues.read</code>.
              </p>
            </CardContent>
          </Card>
        </PageContent>
      </Page>
    );
  }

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
                  breachedCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : alertCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    breachedCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : alertCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {breachedCount > 0
                  ? `${breachedCount} tenant${breachedCount === 1 ? "" : "s"} breaching queue SLA`
                  : alertCount > 0
                    ? `${alertCount} tenant${alertCount === 1 ? "" : "s"} above triage threshold`
                    : "All queues within SLA"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Cross-Tenant Queues
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live KYC, risk (12h SLA), payout (24h SLA), and support backlogs across all prop firms with persisted escalation and two-operator throttling.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
            {canPayoutOps ? (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={() => navigate("payout-operations")}
              >
                Payout Operations
                <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
              </Button>
            ) : canSupportAssist ? (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={() => navigate("support-assist")}
              >
                Support Assist
                <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* Queue & SLA filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "All Queues" },
                { id: "kyc", label: "KYC (24h)" },
                { id: "risk", label: "Risk (12h)" },
                { id: "payouts", label: "Payouts (24h)" },
                { id: "support", label: "Support (24h)" },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.id}
                size="sm"
                className="h-8 text-xs"
                variant={queueFilter === tab.id ? "default" : "outline"}
                onClick={() => setQueueFilter(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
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

        {/* ══ ZONE 2: 4-Column Executive KPI Strip (filter-synced) ══ */}
        <section
          aria-label="Queue backlog totals"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setQueueFilter(queueFilter === "kyc" ? "all" : "kyc")}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              queueFilter === "kyc" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">KYC pending</span>
              <Inbox className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalKyc}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">SLA target: 24h</p>
          </button>

          <button
            type="button"
            onClick={() => setQueueFilter(queueFilter === "risk" ? "all" : "risk")}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              queueFilter === "risk" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Risk open</span>
              <ShieldAlert className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                totalRisk > 0 ? "text-amber-700 dark:text-amber-400" : "text-foreground",
              )}
            >
              {totalRisk}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Strict SLA target: 12h</p>
          </button>

          <button
            type="button"
            onClick={() => setQueueFilter(queueFilter === "payouts" ? "all" : "payouts")}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              queueFilter === "payouts" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Payouts pending/hold</span>
              <Wallet className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                totalPayouts > 0 ? "text-rose-700 dark:text-rose-400" : "text-foreground",
              )}
            >
              {totalPayouts}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">SLA target: 24h (live store)</p>
          </button>

          <button
            type="button"
            onClick={() => setQueueFilter(queueFilter === "support" ? "all" : "support")}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              queueFilter === "support" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Support open</span>
              <Headphones className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalSupport}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">SLA target: 24h</p>
          </button>
        </section>

        <Card>
          <CardContent className="pt-4">
            <DataTable
              columns={cols}
              data={filteredRows}
              rowKey={(r) => r.tenant.id}
              pageSize={10}
              searchableText={(r) =>
                `${r.tenant.name} ${r.tenant.plan} ${r.breachedQueues.join(" ")}`
              }
              searchPlaceholder="Search tenants by name, plan, or breached queue…"
              onRowClick={(row) => setSelectedTenantId(row.tenant.id)}
              emptyTitle="No queues match these filters"
              emptyDescription="Adjust the queue type or SLA filter to inspect tenant backlogs."
            />
          </CardContent>
        </Card>

        {rows.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-4 py-12">
              <AlertTriangle
                className="mx-auto h-10 w-10 text-rose-500/60"
                aria-hidden="true"
              />
              <p className="text-center text-sm text-muted-foreground">
                No tenants yet. Provision a firm from the Tenants workspace to monitor queues.
              </p>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Aging &amp; SLA Summary</CardTitle>
            <CardDescription className="text-xs">
              Oldest pending item age per tenant; SLA breaches enforce Risk &gt;12h and KYC / Payouts / Support &gt;24h.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {filteredRows.map((r) => {
                if (r.oldestAge == null) return null;
                return (
                  <button
                    type="button"
                    key={r.tenant.id}
                    onClick={() => setSelectedTenantId(r.tenant.id)}
                    className="rounded-lg border p-3 text-start text-xs transition hover:border-primary/40 hover:bg-muted/40"
                  >
                    <span className="block truncate font-medium text-foreground">
                      {r.tenant.name}
                    </span>
                    <div className="mt-1.5 flex items-center justify-between gap-1.5">
                      <span className="font-mono tabular-nums text-muted-foreground">
                        Oldest {formatAgeHours(r.oldestAge)}
                      </span>
                      <span
                        className={cn(
                          "font-medium",
                          r.slaBreached
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-700 dark:text-emerald-400",
                        )}
                      >
                        {r.slaBreached ? `Breached (${r.breachedQueues.join("/")})` : "OK"}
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
            above triage threshold (&gt;{QUEUE_THRESHOLDS.totalOverThreshold} total items, &gt;
            {QUEUE_THRESHOLDS.payoutsOverThreshold} payouts, or &gt;{QUEUE_THRESHOLDS.riskOverThreshold} risk breaches).
          </span>
          <span className="font-mono tabular-nums">SLA: Risk 12h · KYC / Payouts / Support 24h</span>
        </div>
      </PageContent>

      {/* Item-Level Queue Inspector Sheet */}
      <Sheet
        open={selectedQueueRow !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTenantId(null);
        }}
      >
        <SheetContent size="xl">
          {selectedQueueRow ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedQueueRow.tenant.name} — Queue Inspector</SheetTitle>
                <SheetDescription className="capitalize">
                  {selectedQueueRow.tenant.plan} plan · {selectedQueueRow.total} open item(s) ·{" "}
                  {selectedQueueRow.slaBreached ? "SLA Breached" : "Within SLA"}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                {/* Operational status pills */}
                <div className="flex flex-wrap gap-1.5">
                  {queueOps.pausedTenants[selectedQueueRow.tenant.id]?.paused ? (
                    <StatusBadge tone="warning">
                      Paused by {queueOps.pausedTenants[selectedQueueRow.tenant.id].by}
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="success">Queues active</StatusBadge>
                  )}
                  {queueOps.escalations[selectedQueueRow.tenant.id] ? (
                    <StatusBadge tone="danger">
                      Escalated by {queueOps.escalations[selectedQueueRow.tenant.id].by}
                    </StatusBadge>
                  ) : null}
                  {queueOps.acknowledgedSla[selectedQueueRow.tenant.id] ? (
                    <StatusBadge tone="info">
                      SLA acked by {queueOps.acknowledgedSla[selectedQueueRow.tenant.id].by}
                    </StatusBadge>
                  ) : null}
                  {(queueOps.requeueCounts[selectedQueueRow.tenant.id] ?? 0) > 0 ? (
                    <Badge variant="outline" className="tabular-nums text-[10px]">
                      {queueOps.requeueCounts[selectedQueueRow.tenant.id]} requeued
                    </Badge>
                  ) : null}
                </div>

                {/* Per-queue counts with aligned SLA targets */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">KYC Pending (SLA {QUEUE_SLA_HOURS.kyc}h)</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                      {selectedQueueRow.kyc}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Oldest {selectedQueueRow.kyc > 0 ? formatAgeHours(selectedQueueRow.kycOldest) : "—"}
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Risk Breaches (SLA {QUEUE_SLA_HOURS.risk}h)</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                      {selectedQueueRow.risk}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Oldest {selectedQueueRow.risk > 0 ? formatAgeHours(selectedQueueRow.riskOldest) : "—"}
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Payouts (SLA {QUEUE_SLA_HOURS.payouts}h)</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                      {selectedQueueRow.payouts}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Oldest {selectedQueueRow.payouts > 0 ? formatAgeHours(selectedQueueRow.payoutOldest) : "—"}
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Support (SLA {QUEUE_SLA_HOURS.support}h)</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                      {selectedQueueRow.support}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Oldest {selectedQueueRow.support > 0 ? formatAgeHours(selectedQueueRow.supportOldest) : "—"}
                    </p>
                  </div>
                </div>

                {/* Live Payout Queue Preview */}
                {selectedQueueRow.payoutItems.length > 0 ? (
                  <div className="space-y-1.5 rounded-lg border p-3">
                    <p className="font-medium text-foreground">
                      Pending / On-Hold Payouts ({selectedQueueRow.payoutItems.length})
                    </p>
                    {selectedQueueRow.payoutItems.slice(0, 4).map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-2 border-t pt-1.5 first:border-t-0 first:pt-0">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{p.traderName}</p>
                          <p className="font-mono text-[10px] text-muted-foreground">{p.reference}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums">{formatCurrency(p.amount)}</span>
                          <StatusBadge tone={p.status === "on-hold" ? "danger" : "warning"}>
                            {p.status}
                          </StatusBadge>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* Open Risk Breaches Preview */}
                {selectedQueueRow.riskItems.length > 0 ? (
                  <div className="space-y-1.5 rounded-lg border p-3">
                    <p className="font-medium text-foreground">
                      Open Risk Breaches ({selectedQueueRow.riskItems.length})
                    </p>
                    {selectedQueueRow.riskItems.slice(0, 4).map((b) => (
                      <div key={b.id} className="flex items-center justify-between gap-2 border-t pt-1.5 first:border-t-0 first:pt-0">
                        <span className="truncate font-medium">{b.rule}</span>
                        <StatusBadge tone="danger">{b.severity}</StatusBadge>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* Support Tickets Preview */}
                {selectedQueueRow.supportItems.length > 0 ? (
                  <div className="space-y-1.5 rounded-lg border p-3">
                    <p className="font-medium text-foreground">
                      Open Support Tickets ({selectedQueueRow.supportItems.length})
                    </p>
                    {selectedQueueRow.supportItems.slice(0, 4).map((tk) => (
                      <div key={tk.id} className="flex items-center justify-between gap-2 border-t pt-1.5 first:border-t-0 first:pt-0">
                        <span className="truncate">{tk.subject}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {tk.priority}
                        </Badge>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* Operational Actions */}
                {canManageQueues ? (
                  <div className="space-y-2 pt-1">
                    <Button
                      size="sm"
                      variant="destructive"
                      className="w-full justify-start"
                      onClick={() => handleEscalate(selectedQueueRow)}
                    >
                      <Siren className="me-2 h-4 w-4" aria-hidden="true" />
                      Escalate Queue Backlog to On-Call
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-start"
                      onClick={() => handleAcknowledgeSla(selectedQueueRow)}
                    >
                      <CheckCircle2 className="me-2 h-4 w-4" aria-hidden="true" />
                      Acknowledge SLA Warning
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-start"
                      onClick={() => handleRequeueStuck(selectedQueueRow)}
                    >
                      <RefreshCw className="me-2 h-4 w-4" aria-hidden="true" />
                      Requeue Stuck Items
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-start"
                      onClick={() => openPauseDialog(selectedQueueRow)}
                    >
                      {queueOps.pausedTenants[selectedQueueRow.tenant.id]?.paused ? (
                        <>
                          <PlayCircle className="me-2 h-4 w-4" aria-hidden="true" />
                          Resume Tenant Queues (2-Operator)
                        </>
                      ) : (
                        <>
                          <PauseCircle className="me-2 h-4 w-4" aria-hidden="true" />
                          Pause / Throttle Queues (2-Operator)
                        </>
                      )}
                    </Button>
                  </div>
                ) : null}

                {/* Deep links */}
                <div className="grid grid-cols-1 gap-2 border-t pt-3 sm:grid-cols-2">
                  {canPayoutOps ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="justify-start"
                      onClick={() => {
                        const id = selectedQueueRow.tenant.id;
                        setSelectedTenantId(null);
                        navigate("payout-operations", { tenant: id });
                      }}
                    >
                      <Wallet className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Payout Ops
                    </Button>
                  ) : null}
                  {canSupportAssist ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="justify-start"
                      onClick={() => {
                        setSelectedTenantId(null);
                        navigate("support-assist");
                      }}
                    >
                      <Headphones className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Support Assist
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="outline"
                    className="justify-start"
                    onClick={() => {
                      const id = selectedQueueRow.tenant.id;
                      setSelectedTenantId(null);
                      navigate("tenant-risk", { tenant: id });
                    }}
                  >
                    <ShieldAlert className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Tenant Risk
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="justify-start"
                    onClick={() => {
                      setSelectedTenantId(null);
                      navigate("incident-center");
                    }}
                  >
                    <AlertTriangle className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Incident Center
                  </Button>
                </div>
              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedTenantId(null)}>
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const id = selectedQueueRow.tenant.id;
                    setSelectedTenantId(null);
                    navigate("tenant-detail", { id });
                  }}
                >
                  Open Tenant Detail
                  <ArrowUpRight className="ms-1 h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Two-Operator Queue Pause / Resume Confirmation */}
      <SensitiveActionDialog
        open={pauseTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPauseTarget(null);
        }}
        actionKey="queue.pause_toggle"
        twoOperator
        requireReason
        tenantId={pauseTarget?.tenantId}
        title={
          pauseTarget
            ? `${pauseTarget.nextPaused ? "Pause & throttle" : "Resume"} queues for ${pauseTarget.tenantName}`
            : "Update tenant queue state"
        }
        consequence={
          pauseTarget?.nextPaused
            ? "Halts automated background queue processing for this tenant until a second operator approves resumption."
            : "Restores normal automated background queue processing for this tenant."
        }
        approvalPayload={
          pauseTarget
            ? {
                tenantId: pauseTarget.tenantId,
                tenantName: pauseTarget.tenantName,
                paused: pauseTarget.nextPaused,
              }
            : undefined
        }
        beforeState={
          pauseTarget
            ? {
                tenant: pauseTarget.tenantName,
                queuesPaused: !pauseTarget.nextPaused,
              }
            : undefined
        }
        afterState={
          pauseTarget
            ? {
                tenant: pauseTarget.tenantName,
                queuesPaused: pauseTarget.nextPaused,
              }
            : undefined
        }
        onExecute={(reason) => {
          if (!pauseTarget) return;
          toggleTenantQueuePause(
            pauseTarget.tenantId,
            pauseTarget.tenantName,
            pauseTarget.nextPaused,
            user.name,
            reason,
          );
          setPauseTarget(null);
        }}
      />
    </Page>
  );
}
