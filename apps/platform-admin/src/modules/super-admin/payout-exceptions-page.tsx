"use client";

/**
 * Payout Exception Console — Terra Operations Control Plane.
 * Failed (rail outcome) and stuck in-flight (>= 7d) payouts with clickable
 * reason-code filter pills, accurate retry counts across all payouts,
 * audited CSV export, RBAC gating, readOnly Case Drawer, and 2FA Bulk Retry.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { DestructiveActionDialog } from "@/components/platform/destructive-action-dialog";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { PromptDialog } from "@/components/platform/prompt-dialog";
import { ComplianceHoldCaseDrawer } from "@/components/platform/compliance-hold-case-drawer";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  usePayouts,
  retryPayout,
  holdPayout,
  type PlatformPayout,
  type PayoutFailureReason,
} from "@/lib/platform/payout-store";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Gavel,
  Lock,
  PauseCircle,
  RotateCcw,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";

const FAILURE_LABELS: Record<PayoutFailureReason, string> = {
  "rail-declined": "Rail declined",
  "invalid-beneficiary": "Invalid beneficiary",
  "insufficient-float": "Insufficient float",
  timeout: "Timeout",
  "compliance-hold": "Compliance hold",
  "fraud-suspected": "Fraud suspected",
  duplicate: "Duplicate",
  "cancelled-by-operator": "Cancelled by operator",
  other: "Other",
};

const STUCK_DAYS = 7;

function ageDays(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

function countRetries(p: PlatformPayout): number {
  return (p.history ?? []).filter((h) => h.from === "failed" && h.to === "pending").length;
}

export function PayoutExceptionsPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canApprove = !isReadOnly && can(["*", "payout.approve", "payout.*"], user);

  const payouts = usePayouts();

  const [reasonFilter, setReasonFilter] = useState<PayoutFailureReason | "all">("all");
  const [retryTarget, setRetryTarget] = useState<PlatformPayout | null>(null);
  const [bulkRetryReason, setBulkRetryReason] = useState<PayoutFailureReason | null>(null);
  const [escalateTarget, setEscalateTarget] = useState<PlatformPayout | null>(null);
  const [holdTarget, setHoldTarget] = useState<PlatformPayout | null>(null);
  const [casePayoutId, setCasePayoutId] = useState<string | null>(null);

  const failed = useMemo(() => payouts.filter((p) => p.status === "failed"), [payouts]);

  const filteredFailed = useMemo(() => {
    if (reasonFilter === "all") return failed;
    return failed.filter((p) => (p.failureReason ?? "other") === reasonFilter);
  }, [failed, reasonFilter]);

  const stuck = useMemo(
    () =>
      payouts.filter(
        (p) =>
          ["pending", "approved", "processing", "on-hold"].includes(p.status) &&
          ageDays(p.createdAt) >= STUCK_DAYS,
      ),
    [payouts],
  );

  const byReason = useMemo(() => {
    const map = new Map<
      PayoutFailureReason,
      { count: number; byCurrency: Record<string, number> }
    >();
    for (const p of failed) {
      const key = p.failureReason ?? "other";
      const entry = map.get(key) ?? { count: 0, byCurrency: {} };
      entry.count += 1;
      entry.byCurrency[p.currency] = (entry.byCurrency[p.currency] ?? 0) + p.amount;
      map.set(key, entry);
    }
    return [...map.entries()].sort((a, b) => b[1].count - a[1].count);
  }, [failed]);

  // Count historical failed->pending retries across ALL payouts (not only currently failed).
  const totalRetries = useMemo(
    () => payouts.reduce((s, p) => s + countRetries(p), 0),
    [payouts],
  );

  function retry(p: PlatformPayout, reason: string) {
    const res = retryPayout(p.id, user.name, reason);
    if (res.ok) {
      toast({
        title: `Retry queued for ${p.reference}`,
        description: `${formatCurrency(p.amount, p.currency)} returned to pending — transition, ledger, and audit written.`,
      });
    } else {
      toast({
        title: "Retry blocked",
        description: res.error ?? "Only failed payouts can be retried.",
        variant: "destructive",
      });
    }
    setRetryTarget(null);
  }

  function bulkRetry(reasonCode: PayoutFailureReason, auditReason: string) {
    const targets = failed.filter((p) => (p.failureReason ?? "other") === reasonCode);
    let ok = 0;
    for (const p of targets) {
      if (retryPayout(p.id, user.name, auditReason).ok) ok += 1;
    }
    if (ok === 0) {
      throw new Error("No matching failed payouts could be retried.");
    }
    toast({
      title: `Retried ${ok} of ${targets.length} ${FAILURE_LABELS[reasonCode]} failures`,
      description: "Each retry wrote a failed-to-pending transition, ledger row, and audit entry.",
    });
    if (reasonFilter === reasonCode) setReasonFilter("all");
    setBulkRetryReason(null);
  }

  function escalate(p: PlatformPayout, note: string) {
    recordAudit({
      actor: user.name,
      action: "payout.exception_escalated",
      target: p.reference,
      tenantId: p.tenantId,
      severity: "critical",
      detail:
        `Escalated failed payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} ` +
        `to tenant operators — code: ${p.failureReason ?? "unknown"} — note: ${note}.`,
    });
    toast({
      title: `Escalated ${p.reference}`,
      description: `${p.tenantName ?? p.tenantId} operators notified — audit row written.`,
    });
    setEscalateTarget(null);
  }

  function holdStuck(p: PlatformPayout, reason: string) {
    const res = holdPayout(p.id, user.name, reason);
    if (res.ok) {
      toast({
        title: `Held ${p.reference}`,
        description: `${formatCurrency(p.amount, p.currency)} placed on hold for investigation.`,
      });
    } else {
      toast({
        title: "Hold blocked",
        description: res.error ?? "Cannot place hold from current payout status.",
        variant: "destructive",
      });
    }
    setHoldTarget(null);
  }

  function handleExportCsv() {
    const rows = [
      ...filteredFailed.map((p) => ({ kind: "failed" as const, p })),
      ...stuck.map((p) => ({ kind: "stuck" as const, p })),
    ];
    exportToCsv(
      rows,
      [
        { key: "kind", header: "Exception Type", value: (r) => r.kind },
        { key: "reference", header: "Reference", value: (r) => r.p.reference },
        { key: "tenant", header: "Tenant", value: (r) => r.p.tenantName ?? r.p.tenantId },
        { key: "trader", header: "Trader", value: (r) => r.p.traderName },
        { key: "amount", header: "Amount", value: (r) => r.p.amount },
        { key: "currency", header: "Currency", value: (r) => r.p.currency },
        { key: "status", header: "Status", value: (r) => r.p.status },
        {
          key: "reason",
          header: "Failure Reason",
          value: (r) =>
            r.p.failureReason ? FAILURE_LABELS[r.p.failureReason] ?? r.p.failureReason : "",
        },
        { key: "ageDays", header: "Age (days)", value: (r) => ageDays(r.p.createdAt) },
        { key: "retries", header: "Retries (failed->pending)", value: (r) => countRetries(r.p) },
      ],
      `payout-exceptions-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (rows.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "payout-exceptions.csv_exported",
      target: "payout-exceptions",
      severity: "info",
      detail: `Exported ${filteredFailed.length} failed and ${stuck.length} stuck payout exception(s) to CSV.`,
    });
  }

  const failedCols: Column<PlatformPayout>[] = [
    {
      key: "reference",
      header: "Reference",
      cell: (p) => <span className="font-mono text-xs">{p.reference}</span>,
      sortValue: (p) => p.reference,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (p) => <span className="text-sm font-medium">{p.tenantName ?? p.tenantId}</span>,
      sortValue: (p) => p.tenantName ?? p.tenantId,
    },
    {
      key: "trader",
      header: "Trader",
      cell: (p) => <span className="text-sm">{p.traderName}</span>,
      sortValue: (p) => p.traderName,
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      cell: (p) => (
        <span className="font-mono text-sm font-semibold tabular-nums">
          {formatCurrency(p.amount, p.currency)}
        </span>
      ),
      sortValue: (p) => p.amount,
    },
    {
      key: "reason",
      header: "Reason code",
      cell: (p) => (
        <Badge
          variant="outline"
          className="border-rose-600/30 bg-rose-500/10 text-[10px] text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
        >
          {FAILURE_LABELS[p.failureReason ?? "other"]}
        </Badge>
      ),
      sortValue: (p) => p.failureReason ?? "other",
    },
    {
      key: "age",
      header: "Age",
      numeric: true,
      cell: (p) => <span className="font-mono text-xs tabular-nums">{ageDays(p.createdAt)}d</span>,
      sortValue: (p) => ageDays(p.createdAt),
    },
    {
      key: "retries",
      header: "Retries",
      numeric: true,
      cell: (p) => {
        const n = countRetries(p);
        return (
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              n >= 3 && "font-semibold text-rose-600 dark:text-rose-400",
            )}
          >
            {n}
          </span>
        );
      },
      sortValue: (p) => countRetries(p),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (p) => (
        <div
          className="flex flex-wrap items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {canApprove ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[10px]"
                onClick={() => setRetryTarget(p)}
              >
                <RotateCcw className="me-1 h-3 w-3" /> Retry
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-[10px]"
                onClick={() => setEscalateTarget(p)}
              >
                <BellRing className="me-1 h-3 w-3" /> Escalate
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[10px]"
              onClick={() => navigate("payout-detail", { payoutId: p.id })}
            >
              <ExternalLink className="me-1 h-3 w-3" /> Inspect
            </Button>
          )}
        </div>
      ),
    },
  ];

  const stuckCols: Column<PlatformPayout>[] = [
    {
      key: "reference",
      header: "Reference",
      cell: (p) => <span className="font-mono text-xs">{p.reference}</span>,
      sortValue: (p) => p.reference,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (p) => <span className="text-sm font-medium">{p.tenantName ?? p.tenantId}</span>,
      sortValue: (p) => p.tenantName ?? p.tenantId,
    },
    {
      key: "trader",
      header: "Trader",
      cell: (p) => <span className="text-sm">{p.traderName}</span>,
      sortValue: (p) => p.traderName,
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      cell: (p) => (
        <span className="font-mono text-sm font-semibold tabular-nums">
          {formatCurrency(p.amount, p.currency)}
        </span>
      ),
      sortValue: (p) => p.amount,
    },
    {
      key: "status",
      header: "Status",
      cell: (p) => (
        <StatusBadge tone={p.status === "on-hold" ? "warning" : "info"}>{p.status}</StatusBadge>
      ),
      sortValue: (p) => p.status,
    },
    {
      key: "age",
      header: "Age",
      numeric: true,
      cell: (p) => (
        <span className="font-mono text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">
          {ageDays(p.createdAt)}d
        </span>
      ),
      sortValue: (p) => ageDays(p.createdAt),
    },
    {
      key: "stage",
      header: "Stuck in",
      cell: (p) => (
        <span className="text-xs capitalize text-muted-foreground">{p.status} stage</span>
      ),
      sortValue: (p) => p.status,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (p) => (
        <div
          className="flex flex-wrap items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[10px]"
            onClick={() => setCasePayoutId(p.id)}
          >
            <Gavel className="me-1 h-3 w-3" />{" "}
            {p.status === "on-hold" ? (canApprove ? "Resolve Hold" : "View Case") : "Case Drawer"}
          </Button>
          {canApprove && p.status !== "on-hold" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[10px]"
              onClick={() => setHoldTarget(p)}
            >
              <PauseCircle className="me-1 h-3 w-3" /> Hold
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[10px]"
            onClick={() => navigate("payout-detail", { payoutId: p.id })}
          >
            <ExternalLink className="me-1 h-3 w-3" /> Inspect
          </Button>
        </div>
      ),
    },
  ];

  const bulkTargetCount = bulkRetryReason
    ? failed.filter((p) => (p.failureReason ?? "other") === bulkRetryReason).length
    : 0;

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
                  failed.length > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : stuck.length > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    failed.length > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : stuck.length > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {failed.length > 0
                  ? `${failed.length} failed · ${stuck.length} stuck`
                  : stuck.length > 0
                    ? `${stuck.length} payout${stuck.length === 1 ? "" : "s"} stuck >= ${STUCK_DAYS}d`
                    : "All payment rails clear"}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Exception Console
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Rail failures and stuck in-flight payouts ({STUCK_DAYS}d+ aging) with clickable reason filters, retry history, and 2FA-protected bulk retry.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={filteredFailed.length === 0 && stuck.length === 0}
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
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Payout exception metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Failed Payouts</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  failed.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {failed.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Distinct from operator rejections
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Stuck &gt;= {STUCK_DAYS}d
              </span>
              <Clock
                className={cn(
                  "h-4 w-4 shrink-0",
                  stuck.length > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stuck.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              In-flight rows exceeding SLA threshold
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Reason Codes Seen</span>
              <AlertTriangle className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {byReason.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Active rail failure categories
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Retries</span>
              <RotateCcw className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalRetries}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Failed-to-pending transitions (all payouts)
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Clickable Reason-Code Filter Cards + Bulk Retry ══ */}
        <Card className="border-border/80">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <div>
              <CardTitle className="text-sm font-semibold">Failure reason codes</CardTitle>
              <CardDescription className="text-xs">
                Click a code card to filter the failed queue below. Each code can be retried in bulk with 2FA verification.
              </CardDescription>
            </div>
            {reasonFilter !== "all" ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setReasonFilter("all")}
              >
                <X className="h-3 w-3" /> Clear filter
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {byReason.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No failed payouts — all payment rails are clear.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant={reasonFilter === "all" ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setReasonFilter("all")}
                  >
                    All ({failed.length})
                  </Button>
                  {byReason.map(([reason, data]) => (
                    <Button
                      key={`pill-${reason}`}
                      size="sm"
                      variant={reasonFilter === reason ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() =>
                        setReasonFilter((prev) => (prev === reason ? "all" : reason))
                      }
                    >
                      {FAILURE_LABELS[reason]} ({data.count})
                    </Button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {byReason.map(([reason, data]) => {
                    const isSelected = reasonFilter === reason;
                    return (
                      <div
                        key={reason}
                        className={cn(
                          "rounded-lg border bg-muted/25 p-3 transition-colors",
                          isSelected ? "border-primary ring-1 ring-primary/30" : "border-border/70",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setReasonFilter((prev) => (prev === reason ? "all" : reason))
                          }
                          className="w-full text-start"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium">{FAILURE_LABELS[reason]}</span>
                            <Badge variant="secondary" className="font-mono tabular-nums">
                              {data.count}
                            </Badge>
                          </div>
                          <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                            {Object.entries(data.byCurrency)
                              .sort(([a], [b]) => a.localeCompare(b))
                              .map(([cur, amt]) => formatCurrency(amt, cur))
                              .join(" · ")}
                          </p>
                        </button>
                        {canApprove ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="mt-2.5 h-7 w-full text-[10px]"
                            onClick={() => setBulkRetryReason(reason)}
                          >
                            <RotateCcw className="me-1 h-3 w-3" /> Retry all ({data.count})
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Failed Payouts Table ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Failed payouts ({filteredFailed.length}
              {reasonFilter !== "all" ? ` of ${failed.length}` : ""})
            </CardTitle>
            <CardDescription className="text-xs">
              Reason code, aging, and retry history per row — retry and escalate both write audit entries.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 p-3.5">
            <DataTable
              columns={failedCols}
              data={filteredFailed}
              rowKey={(p) => p.id}
              pageSize={10}
              onRowClick={(p) => navigate("payout-detail", { payoutId: p.id })}
              searchableText={(p) => `${p.reference} ${p.traderName} ${p.tenantName ?? ""}`}
              searchPlaceholder="Search failed payouts…"
              emptyTitle="No failed payouts"
              emptyDescription={
                reasonFilter === "all"
                  ? "Failed payouts appear here automatically when a payment rail returns a rejection code."
                  : "No failed payouts match the selected reason code."
              }
            />
          </CardContent>
        </Card>

        {/* ══ ZONE 5: Stuck In-Flight Table ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Stuck in flight ({stuck.length})</CardTitle>
            <CardDescription className="text-xs">
              Pending, approved, processing, or held rows older than {STUCK_DAYS} days.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 p-3.5">
            <DataTable
              columns={stuckCols}
              data={stuck}
              rowKey={(p) => p.id}
              pageSize={10}
              onRowClick={(p) =>
                p.status === "on-hold"
                  ? setCasePayoutId(p.id)
                  : navigate("payout-detail", { payoutId: p.id })
              }
              searchableText={(p) => `${p.reference} ${p.traderName} ${p.tenantName ?? ""}`}
              searchPlaceholder="Search stuck payouts…"
              emptyTitle="Nothing stuck"
              emptyDescription={`No in-flight payout has exceeded ${STUCK_DAYS} days.`}
            />
          </CardContent>
        </Card>

        <div className="rounded-lg border border-border/80 bg-muted/30 p-4 text-xs text-muted-foreground">
          <p className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Why
            rejected differs from failed
          </p>
          <p>
            <strong>Rejected</strong> is an approval decision made by an operator;{" "}
            <strong>failed</strong> is an outcome returned by a payment rail. Keeping them separate
            preserves accurate on-time SLA and provider reliability denominators.
          </p>
        </div>
      </PageContent>

      {/* Routine Typed-Reason Single Retry Dialog */}
      <DestructiveActionDialog
        dialogId="payout-retry-reason"
        open={retryTarget !== null}
        onOpenChange={(o) => !o && setRetryTarget(null)}
        variant="custom"
        title={`Retry payout ${retryTarget?.reference ?? ""}?`}
        consequence={
          retryTarget
            ? `${formatCurrency(retryTarget.amount, retryTarget.currency)} for ${retryTarget.traderName} returns to the pending queue for a fresh execution attempt. The failed-to-pending transition and your reason are written to history, ledger, and audit log.`
            : ""
        }
        context={
          retryTarget ? (
            <span className="block text-xs">
              Reason code: <strong>{FAILURE_LABELS[retryTarget.failureReason ?? "other"]}</strong> ·
              Prior retries: {countRetries(retryTarget)}
            </span>
          ) : null
        }
        reasonLabel="Retry reason (required)"
        onConfirm={(reason) => {
          if (retryTarget) retry(retryTarget, reason);
        }}
      />

      {/* 2FA-Protected Bulk Retry Dialog */}
      <SensitiveActionDialog
        open={bulkRetryReason !== null}
        onOpenChange={(o) => {
          if (!o) setBulkRetryReason(null);
        }}
        actionKey="payout.bulk_retry"
        title={
          bulkRetryReason
            ? `Bulk retry ${bulkTargetCount} ${FAILURE_LABELS[bulkRetryReason]} failure(s)?`
            : "Bulk retry failed payouts"
        }
        consequence={
          bulkRetryReason
            ? `Returns every failed payout with code ${FAILURE_LABELS[bulkRetryReason]} back to pending for re-approval and rail re-dispatch.`
            : ""
        }
        blastRadius={
          bulkRetryReason
            ? [
                `${bulkTargetCount} failed payout(s) targeted`,
                "Writes failed-to-pending history, ledger entry, and audit log per payout.",
              ]
            : undefined
        }
        requireReason
        onExecute={(reason) => {
          if (bulkRetryReason) bulkRetry(bulkRetryReason, reason);
        }}
      />

      {/* Routine Hold Dialog for Stuck Payouts */}
      <DestructiveActionDialog
        dialogId="payout-stuck-hold"
        open={holdTarget !== null}
        onOpenChange={(o) => !o && setHoldTarget(null)}
        variant="custom"
        title={`Place stuck payout ${holdTarget?.reference ?? ""} on hold?`}
        consequence={
          holdTarget
            ? `Pauses ${formatCurrency(holdTarget.amount, holdTarget.currency)} for ${holdTarget.traderName} until SLA investigation finishes.`
            : ""
        }
        reasonLabel="Hold reason (required)"
        onConfirm={(reason) => {
          if (holdTarget) holdStuck(holdTarget, reason);
        }}
      />

      {/* Escalation Note Dialog */}
      <PromptDialog
        open={escalateTarget !== null}
        onOpenChange={(o) => !o && setEscalateTarget(null)}
        title={escalateTarget ? `Escalate ${escalateTarget.reference}` : "Escalate payout"}
        description={
          escalateTarget
            ? `Send a critical escalation audit notice to operators at ${escalateTarget.tenantName ?? escalateTarget.tenantId}.`
            : undefined
        }
        label="Escalation note"
        placeholder="e.g. Beneficiaries need IBAN re-verification before retry"
        confirmLabel="Send Escalation"
        onConfirm={(note) => {
          if (escalateTarget) escalate(escalateTarget, note);
        }}
      />

      <ComplianceHoldCaseDrawer
        payoutId={casePayoutId}
        open={casePayoutId !== null}
        onOpenChange={(open) => {
          if (!open) setCasePayoutId(null);
        }}
        actorName={user.name}
        readOnly={!canApprove}
      />
    </Page>
  );
}
