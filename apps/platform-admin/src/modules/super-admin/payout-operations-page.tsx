"use client";

/**
 * Cross-Tenant Payout Operations Console — Terra Operations Control Plane.
 * Supports deep links (params.tenant, params.status), built-in DataTable selection
 * with per-currency bulk summary, primary CTA + DropdownMenu row actions,
 * process/complete/fail/retry transitions, reactive detail sheet, and RBAC + 2FA.
 */

import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { DestructiveActionDialog } from "@/components/platform/destructive-action-dialog";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent } from "@/components/ui/card";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  usePayouts,
  holdPayout,
  processPayout,
  completePayout,
  failPayout,
  runPayoutOperation,
  type PlatformPayout,
  type PayoutFailureReason,
  type PayoutOperationAction,
  type PlatformPayoutStatus,
} from "@/lib/platform/payout-store";
import { filterPayoutOperations } from "@/lib/platform/payout-filters";
import { useTenants } from "@/lib/platform/tenant-store";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Lock,
  MoreHorizontal,
  PauseCircle,
  Play,
  PlayCircle,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Wallet,
  X,
  XCircle,
} from "lucide-react";

const IN_FLIGHT: PlatformPayoutStatus[] = ["pending", "approved", "processing", "on-hold"];
const HIGH_VALUE_APPROVAL_THRESHOLD = 5000;

const STATUS_TONES: Record<PlatformPayoutStatus, "success" | "info" | "warning" | "danger" | "muted"> = {
  pending: "warning",
  approved: "info",
  processing: "info",
  paid: "success",
  rejected: "muted",
  failed: "danger",
  cancelled: "muted",
  "on-hold": "warning",
};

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

type ConsoleAction = PayoutOperationAction | "process" | "complete" | "fail";

function ageDays(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

function sumByCurrency(rows: ReadonlyArray<Pick<PlatformPayout, "currency" | "amount">>): Record<string, number> {
  const byCurrency: Record<string, number> = {};
  for (const r of rows) {
    byCurrency[r.currency] = (byCurrency[r.currency] ?? 0) + r.amount;
  }
  return byCurrency;
}

function formatByCurrency(map: Record<string, number>): string {
  const entries = Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return "—";
  return entries.map(([cur, amt]) => formatCurrency(amt, cur)).join(" · ");
}

const ACTION_META: Record<
  PayoutOperationAction | "process" | "complete",
  {
    label: string;
    successTitle: (p: PlatformPayout) => string;
    variant: "reject-payout" | "custom";
    consequence: (p: PlatformPayout) => string;
    reasonLabel?: string;
  }
> = {
  approve: {
    label: "Approve",
    successTitle: (p) => `Payout ${p.reference} approved`,
    variant: "custom",
    consequence: (p) =>
      `${formatCurrency(p.amount, p.currency)} for ${p.traderName} moves to approved and becomes eligible for execution. Transition and audit log entries are recorded.`,
  },
  hold: {
    label: "Hold",
    successTitle: (p) => `Payout ${p.reference} placed on hold`,
    variant: "custom",
    consequence: (p) =>
      `Payout ${p.reference} (${formatCurrency(p.amount, p.currency)}) is frozen in place until released.`,
  },
  reject: {
    label: "Reject",
    successTitle: (p) => `Payout ${p.reference} rejected`,
    variant: "reject-payout",
    consequence: (p) =>
      `Payout ${p.reference} (${formatCurrency(p.amount, p.currency)}) is rejected as an approval decision. The trader must re-request.`,
  },
  release: {
    label: "Release",
    successTitle: (p) => `Payout ${p.reference} released`,
    variant: "custom",
    consequence: (p) =>
      `Payout ${p.reference} returns to the queue it was held from and becomes executable again.`,
  },
  retry: {
    label: "Retry",
    successTitle: (p) => `Payout ${p.reference} re-queued for retry`,
    variant: "custom",
    consequence: (p) =>
      `Failed payout ${p.reference} (${formatCurrency(p.amount, p.currency)}) returns to pending for re-approval and rail re-dispatch.`,
  },
  cancel: {
    label: "Cancel",
    successTitle: (p) => `Payout ${p.reference} cancelled`,
    variant: "custom",
    consequence: (p) =>
      `Payout ${p.reference} (${formatCurrency(p.amount, p.currency)}) is cancelled permanently. This is preserved distinctly from rail failures.`,
  },
  "compliance-hold": {
    label: "Compliance Hold",
    successTitle: (p) => `Compliance hold placed for ${p.reference}`,
    variant: "custom",
    consequence: (p) =>
      `Payout ${p.reference} (${formatCurrency(p.amount, p.currency)}) is placed under payout-scoped compliance hold pending verification.`,
  },
  process: {
    label: "Start Processing",
    successTitle: (p) => `Payout ${p.reference} processing`,
    variant: "custom",
    consequence: (p) =>
      `Dispatches ${formatCurrency(p.amount, p.currency)} for ${p.traderName} to the ${p.method} rail (approved to processing).`,
    reasonLabel: "Execution note / batch ref (required)",
  },
  complete: {
    label: "Mark Paid",
    successTitle: (p) => `Payout ${p.reference} marked paid`,
    variant: "custom",
    consequence: (p) =>
      `Confirms settlement of ${formatCurrency(p.amount, p.currency)} to ${p.traderName} and writes a negative disbursement ledger entry.`,
    reasonLabel: "Settlement receipt / evidence reference (required)",
  },
};

function isHighRiskAction(action: ConsoleAction, p: PlatformPayout): boolean {
  if (action === "reject" || action === "cancel" || action === "fail") return true;
  if (action === "approve" && p.amount >= HIGH_VALUE_APPROVAL_THRESHOLD) return true;
  return false;
}

export function PayoutOperationsPage({ params }: { params?: Record<string, string> } = {}) {
  const { navigate, router, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canApprove = !isReadOnly && can(["*", "payout.approve", "payout.*"], user);

  const payouts = usePayouts();
  const tenants = useTenants();

  const deepTenant = params?.tenant ?? router.params.tenant ?? "all";
  const deepStatus = params?.status ?? router.params.status ?? "all";
  const deepCurrency = params?.currency ?? router.params.currency ?? "all";

  const [tenantFilter, setTenantFilter] = useState(deepTenant);
  const [statusFilter, setStatusFilter] = useState(deepStatus);
  const [currencyFilter, setCurrencyFilter] = useState(deepCurrency);
  const [methodFilter, setMethodFilter] = useState("all");
  const [ageFilter, setAgeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [complianceFilter, setComplianceFilter] = useState("all");

  useEffect(() => {
    if (params?.tenant || router.params.tenant) {
      setTenantFilter(params?.tenant ?? router.params.tenant ?? "all");
    }
    if (params?.status || router.params.status) {
      setStatusFilter(params?.status ?? router.params.status ?? "all");
    }
    if (params?.currency || router.params.currency) {
      setCurrencyFilter(params?.currency ?? router.params.currency ?? "all");
    }
  }, [
    params?.tenant,
    params?.status,
    params?.currency,
    router.params.tenant,
    router.params.status,
    router.params.currency,
  ]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkHoldOpen, setBulkHoldOpen] = useState(false);

  const [detailId, setDetailId] = useState<string | null>(null);
  const detail = useMemo(
    () => (detailId ? payouts.find((p) => p.id === detailId) ?? null : null),
    [detailId, payouts],
  );

  // Routine typed-reason action dialog
  const [dialog, setDialog] = useState<{
    action: PayoutOperationAction | "process" | "complete";
    payout: PlatformPayout;
  } | null>(null);

  // 2FA high-risk action dialog
  const [sensitiveDialog, setSensitiveDialog] = useState<{
    action: ConsoleAction;
    payout: PlatformPayout;
    failureReason?: PayoutFailureReason;
  } | null>(null);

  // Compact picker before 2FA fail dialog
  const [failPickerTarget, setFailPickerTarget] = useState<PlatformPayout | null>(null);
  const [pickedFailureReason, setPickedFailureReason] =
    useState<PayoutFailureReason>("rail-declined");

  const currencies = useMemo(
    () => Array.from(new Set(payouts.map((p) => p.currency))).sort(),
    [payouts],
  );

  const filtered = useMemo(() => {
    const base = filterPayoutOperations(payouts, {
      tenantFilter,
      statusFilter,
      methodFilter,
      ageFilter,
      complianceFilter,
      search,
    });
    if (currencyFilter === "all") return base;
    return base.filter((p) => p.currency === currencyFilter);
  }, [
    payouts,
    tenantFilter,
    statusFilter,
    currencyFilter,
    methodFilter,
    ageFilter,
    complianceFilter,
    search,
  ]);

  const visibleIdSet = useMemo(() => new Set(filtered.map((p) => p.id)), [filtered]);

  // Keep visible selection synchronized so hidden rows are never mutated on bulk actions.
  const effectiveSelectedIds = useMemo(() => {
    const next = new Set<string>();
    for (const id of selected) {
      if (visibleIdSet.has(id)) next.add(id);
    }
    return next;
  }, [selected, visibleIdSet]);

  const selectedRows = useMemo(
    () => filtered.filter((p) => effectiveSelectedIds.has(p.id)),
    [filtered, effectiveSelectedIds],
  );

  const selectedByCurrency = useMemo(() => sumByCurrency(selectedRows), [selectedRows]);

  const liability = useMemo(() => {
    const inFlightRows = filtered.filter((p) => IN_FLIGHT.includes(p.status));
    return {
      byCurrency: sumByCurrency(inFlightRows),
      rows: inFlightRows.length,
    };
  }, [filtered]);

  const failedTotal = useMemo(
    () => filtered.filter((p) => p.status === "failed").length,
    [filtered],
  );

  const hasActiveFilters =
    tenantFilter !== "all" ||
    statusFilter !== "all" ||
    currencyFilter !== "all" ||
    methodFilter !== "all" ||
    ageFilter !== "all" ||
    complianceFilter !== "all" ||
    search.trim().length > 0;

  const actor = user.name;

  function triggerAction(action: ConsoleAction, p: PlatformPayout) {
    if (!canApprove) return;
    if (action === "fail") {
      setPickedFailureReason("rail-declined");
      setFailPickerTarget(p);
      return;
    }
    if (isHighRiskAction(action, p)) {
      setSensitiveDialog({ action, payout: p });
      return;
    }
    setDialog({ action, payout: p });
  }

  function executeMutation(
    action: ConsoleAction,
    p: PlatformPayout,
    reason: string,
    failureReason?: PayoutFailureReason,
  ): { ok: boolean; error?: string } {
    if (action === "process") return processPayout(p.id, actor, reason);
    if (action === "complete") return completePayout(p.id, actor, reason);
    if (action === "fail") {
      return failPayout(p.id, actor, failureReason ?? "rail-declined", reason);
    }
    return runPayoutOperation(action, p.id, actor, reason);
  }

  function runRoutineAction(
    action: PayoutOperationAction | "process" | "complete",
    p: PlatformPayout,
    reason: string,
  ) {
    const res = executeMutation(action, p, reason);
    if (res.ok) {
      toast({
        title: ACTION_META[action].successTitle(p),
        description: `${formatCurrency(p.amount, p.currency)} · ${p.traderName} — audited with reason.`,
      });
    } else {
      toast({
        title: "Action blocked",
        description: res.error ?? "The payout is not in a state that allows this action.",
        variant: "destructive",
      });
    }
    setDialog(null);
  }

  function bulkHold(reason: string) {
    if (selectedRows.length === 0) return;
    let held = 0;
    let blocked = 0;
    for (const p of selectedRows) {
      const res = holdPayout(p.id, actor, reason);
      if (res.ok) held += 1;
      else blocked += 1;
    }
    if (held === 0) {
      throw new Error("No selected payout was in a holdable state.");
    }
    toast({
      title: `Bulk hold: ${held} held${blocked ? `, ${blocked} skipped` : ""}`,
      description: "Each hold wrote a transition history row, ledger row, and audit entry.",
    });
    setSelected(new Set());
    setBulkHoldOpen(false);
  }

  function exportRows() {
    const rows = selectedRows.length > 0 ? selectedRows : filtered;
    exportToCsv(
      rows,
      [
        { key: "reference", header: "Reference", value: (p) => p.reference },
        { key: "tenant", header: "Tenant", value: (p) => p.tenantName ?? p.tenantId },
        { key: "trader", header: "Trader", value: (p) => p.traderName },
        { key: "amount", header: "Amount", value: (p) => p.amount },
        { key: "currency", header: "Currency", value: (p) => p.currency },
        { key: "method", header: "Method", value: (p) => p.method },
        { key: "status", header: "Status", value: (p) => p.status },
        { key: "profitSplit", header: "Profit split %", value: (p) => p.profitSplit },
        { key: "createdAt", header: "Requested", value: (p) => p.createdAt },
        { key: "age", header: "Age (days)", value: (p) => ageDays(p.createdAt) },
      ],
      `payouts-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (rows.length === 0) return;
    recordAudit({
      actor,
      action: "payouts.csv_exported",
      target: "payout-operations",
      severity: "info",
      detail: `Exported ${rows.length} payout row(s) to CSV.`,
    });
  }

  const columns: Column<PlatformPayout>[] = [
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
      key: "method",
      header: "Method",
      cell: (p) => (
        <Badge variant="secondary" className="text-[10px]">
          {p.method}
        </Badge>
      ),
      sortValue: (p) => p.method,
    },
    {
      key: "status",
      header: "Status",
      cell: (p) => (
        <div className="flex flex-col gap-1">
          <StatusBadge tone={STATUS_TONES[p.status]}>{p.status}</StatusBadge>
          {p.status === "failed" && p.failureReason ? (
            <span className="text-[10px] text-rose-700 dark:text-rose-400">
              {FAILURE_LABELS[p.failureReason] ?? p.failureReason}
            </span>
          ) : null}
          {p.status === "on-hold" && p.holdReason ? (
            <span className="line-clamp-1 max-w-[180px] text-[10px] text-muted-foreground">
              {p.holdReason}
            </span>
          ) : null}
        </div>
      ),
      sortValue: (p) => p.status,
    },
    {
      key: "age",
      header: "Age",
      numeric: true,
      cell: (p) => {
        const d = ageDays(p.createdAt);
        const inFlight = IN_FLIGHT.includes(p.status);
        return (
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              inFlight && d >= 7 && "font-semibold text-rose-600 dark:text-rose-400",
            )}
          >
            {d}d
          </span>
        );
      },
      sortValue: (p) => ageDays(p.createdAt),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (p) => {
        if (!canApprove) {
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={() => setDetailId(p.id)}
              >
                Inspect
              </Button>
            </div>
          );
        }

        const primaryButton = (() => {
          if (p.status === "pending") {
            return (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[10px]"
                onClick={() => triggerAction("approve", p)}
              >
                <CheckCircle className="h-3 w-3" /> Approve
              </Button>
            );
          }
          if (p.status === "approved") {
            return (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[10px]"
                onClick={() => triggerAction("process", p)}
              >
                <Play className="h-3 w-3" /> Process
              </Button>
            );
          }
          if (p.status === "processing") {
            return (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[10px]"
                onClick={() => triggerAction("complete", p)}
              >
                <CheckCircle2 className="h-3 w-3" /> Mark Paid
              </Button>
            );
          }
          if (p.status === "on-hold") {
            return (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[10px]"
                onClick={() => triggerAction("release", p)}
              >
                <PlayCircle className="h-3 w-3" /> Release
              </Button>
            );
          }
          if (p.status === "failed") {
            return (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[10px]"
                onClick={() => triggerAction("retry", p)}
              >
                <RotateCcw className="h-3 w-3" /> Retry
              </Button>
            );
          }
          return null;
        })();

        return (
          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {primaryButton}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 w-7 p-0"
                  aria-label={`More actions for ${p.reference}`}
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => setDetailId(p.id)}>
                  <ExternalLink className="me-2 h-3.5 w-3.5" /> Quick inspect
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => navigate("payout-detail", { payoutId: p.id })}
                >
                  <Wallet className="me-2 h-3.5 w-3.5" /> Full detail page
                </DropdownMenuItem>

                {["pending", "approved", "processing"].includes(p.status) ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => triggerAction("compliance-hold", p)}>
                      <AlertTriangle className="me-2 h-3.5 w-3.5" /> Compliance hold
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => triggerAction("hold", p)}>
                      <PauseCircle className="me-2 h-3.5 w-3.5" /> Hold payout
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-rose-700 focus:text-rose-700 dark:text-rose-400 dark:focus:text-rose-400"
                      onClick={() => triggerAction("fail", p)}
                    >
                      <XCircle className="me-2 h-3.5 w-3.5" /> Mark failed
                    </DropdownMenuItem>
                  </>
                ) : null}

                {["pending", "approved"].includes(p.status) ? (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => triggerAction("reject", p)}
                  >
                    <XCircle className="me-2 h-3.5 w-3.5" /> Reject payout
                  </DropdownMenuItem>
                ) : null}

                {["pending", "approved", "on-hold"].includes(p.status) ? (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => triggerAction("cancel", p)}
                  >
                    <XCircle className="me-2 h-3.5 w-3.5" /> Cancel payout
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  const resetFilters = () => {
    setTenantFilter("all");
    setStatusFilter("all");
    setCurrencyFilter("all");
    setMethodFilter("all");
    setAgeFilter("all");
    setComplianceFilter("all");
    setSearch("");
  };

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
                  failedTotal > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : liability.rows > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    failedTotal > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : liability.rows > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {failedTotal > 0
                  ? `${failedTotal} failed payout${failedTotal === 1 ? "" : "s"} need attention`
                  : `${liability.rows} in-flight payout${liability.rows === 1 ? "" : "s"}`}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Operations Console
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Cross-tenant payout queue with native-currency liability tracking, full lifecycle execution, and 2FA-protected interventions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={exportRows}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("payout-exceptions")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <AlertTriangle className="h-3.5 w-3.5" /> Exceptions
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
          aria-label="Payout operations metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">In-Flight Liability</span>
              <Banknote className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="mt-3 space-y-0.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-foreground">
              {Object.entries(liability.byCurrency).length === 0 ? (
                <span>—</span>
              ) : (
                Object.entries(liability.byCurrency)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([cur, amt]) => <div key={cur}>{formatCurrency(amt, cur)}</div>)
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Per native currency (no FX conversion)
            </p>
          </div>

          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === "pending" ? "all" : "pending"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "pending" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">In-Flight Rows</span>
              <Wallet className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {liability.rows}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pending, approved, processing &amp; on-hold
            </p>
          </button>

          <button
            type="button"
            onClick={resetFilters}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              !hasActiveFilters ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Rows in View</span>
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {filtered.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Of {payouts.length} total payouts
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === "failed" ? "all" : "failed"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "failed" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Failed</span>
              <XCircle
                className={cn(
                  "h-4 w-4 shrink-0",
                  failedTotal > 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {failedTotal}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Rail failures eligible for retry
            </p>
          </button>
        </section>

        {/* ══ ZONE 3: Unified Filter Toolbar ══ */}
        <Card className="border-border/80">
          <CardContent className="flex flex-wrap items-center gap-2.5 p-3.5">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search reference, trader, tenant…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 ps-8 pe-8 text-xs"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                  className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <Select value={tenantFilter} onValueChange={setTenantFilter}>
              <SelectTrigger className="h-8 w-[140px] text-xs" aria-label="Filter by tenant">
                <SelectValue placeholder="Tenant" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All tenants</SelectItem>
                {tenants
                  .filter((t) => t.id !== "platform")
                  .map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-8 w-[120px] text-xs" aria-label="Filter by status">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {(
                  [
                    "pending",
                    "approved",
                    "processing",
                    "paid",
                    "rejected",
                    "failed",
                    "cancelled",
                    "on-hold",
                  ] as PlatformPayoutStatus[]
                ).map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={currencyFilter} onValueChange={setCurrencyFilter}>
              <SelectTrigger className="h-8 w-[115px] text-xs" aria-label="Filter by currency">
                <SelectValue placeholder="Currency" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All currencies</SelectItem>
                {currencies.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={methodFilter} onValueChange={setMethodFilter}>
              <SelectTrigger className="h-8 w-[120px] text-xs" aria-label="Filter by method">
                <SelectValue placeholder="Method" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All methods</SelectItem>
                {["bank-transfer", "crypto", "paypal", "skrill"].map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={ageFilter} onValueChange={setAgeFilter}>
              <SelectTrigger className="h-8 w-[100px] text-xs" aria-label="Filter by age">
                <SelectValue placeholder="Age" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any age</SelectItem>
                <SelectItem value="0-24h">0–24h</SelectItem>
                <SelectItem value="24-72h">24–72h</SelectItem>
                <SelectItem value="72h-7d">72h–7d</SelectItem>
                <SelectItem value="7d+">7d+</SelectItem>
              </SelectContent>
            </Select>
            <Select value={complianceFilter} onValueChange={setComplianceFilter}>
              <SelectTrigger className="h-8 w-[148px] text-xs" aria-label="Compliance queue filter">
                <div className="flex items-center gap-1.5 truncate">
                  <Shield className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <SelectValue placeholder="Compliance" />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All compliance</SelectItem>
                <SelectItem value="on-hold">On Hold</SelectItem>
                <SelectItem value="compliance-hold">Compliance Hold</SelectItem>
                <SelectItem value="review-needed">Review Needed (7d+)</SelectItem>
              </SelectContent>
            </Select>
            {hasActiveFilters ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={resetFilters}
              >
                Reset
              </Button>
            ) : null}
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Payouts DataTable with Built-in Selection ══ */}
        <Card className="border-border/80">
          <CardContent className="min-w-0 p-3.5">
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(p) => p.id}
              pageSize={20}
              onRowClick={(p) => setDetailId(p.id)}
              emptyTitle="No payouts match"
              emptyDescription="Adjust the filters above to broaden your view."
              selection={{
                selectedIds: effectiveSelectedIds,
                onToggle: (id) => {
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  });
                },
                onToggleAll: (pageIds) => {
                  setSelected((prev) => {
                    const allSelected = pageIds.length > 0 && pageIds.every((id) => prev.has(id));
                    const next = new Set(prev);
                    if (allSelected) {
                      for (const id of pageIds) next.delete(id);
                    } else {
                      for (const id of pageIds) next.add(id);
                    }
                    return next;
                  });
                },
                bulkBar: (
                  <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                    <span className="text-xs font-medium tabular-nums">
                      {selectedRows.length} selected ·{" "}
                      <span className="font-mono">{formatByCurrency(selectedByCurrency)}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={exportRows}>
                        <Download className="me-1 h-3 w-3" /> Export selected
                      </Button>
                      {canApprove ? (
                        <Button
                          size="sm"
                          variant="default"
                          className="h-7 text-xs"
                          onClick={() => setBulkHoldOpen(true)}
                        >
                          <PauseCircle className="me-1 h-3 w-3" /> Hold selected
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() => setSelected(new Set())}
                      >
                        Clear
                      </Button>
                    </div>
                  </div>
                ),
              }}
            />
          </CardContent>
        </Card>

        <div className="rounded-lg border border-border/80 bg-muted/30 p-4 text-xs text-muted-foreground">
          <p className="mb-1 font-medium text-foreground">Operational safeguards</p>
          <ul className="list-inside list-disc space-y-1">
            <li>
              High-value approvals (≥ {formatCurrency(HIGH_VALUE_APPROVAL_THRESHOLD, "USD")}), rejections, cancellations, failures, and bulk holds require 2FA verification.
            </li>
            <li>Every mutation writes a transition history row, a payout ledger record, and a Platform Audit Log entry.</li>
            <li>Liability and bulk-selection totals are always reported per native currency without synthetic FX conversion.</li>
          </ul>
        </div>
      </PageContent>

      {/* Reactive Detail Sheet */}
      <Sheet open={detail !== null} onOpenChange={(o) => !o && setDetailId(null)}>
        <SheetContent size="xl">
          {detail ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle className="font-mono">{detail.reference}</SheetTitle>
                  <StatusBadge tone={STATUS_TONES[detail.status]}>{detail.status}</StatusBadge>
                  <DrawerCopyButton
                    value={detail.reference}
                    label="Copy Ref"
                    toastTitle="Payout reference copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px]"
                  />
                </div>
                <SheetDescription>
                  {detail.tenantName ?? detail.tenantId} · {detail.traderName}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Amount</p>
                    <p className="font-mono text-lg font-bold tabular-nums">
                      {formatCurrency(detail.amount, detail.currency)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Status</p>
                    <div className="mt-1">
                      <StatusBadge tone={STATUS_TONES[detail.status]}>{detail.status}</StatusBadge>
                    </div>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Method</p>
                    <p className="font-medium capitalize">{detail.method}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Profit split</p>
                    <p className="font-mono font-medium tabular-nums">{detail.profitSplit}%</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Requested</p>
                    <p className="font-mono text-xs tabular-nums">
                      {new Date(detail.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">Age</p>
                    <p className="font-mono font-medium tabular-nums">{ageDays(detail.createdAt)} days</p>
                  </div>
                </div>

                {detail.failureReason ? (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3">
                    <p className="text-xs font-medium text-rose-700 dark:text-rose-400">
                      Failure reason
                    </p>
                    <p>{FAILURE_LABELS[detail.failureReason] ?? detail.failureReason}</p>
                  </div>
                ) : null}
                {detail.holdReason ? (
                  <div className="rounded-lg border bg-muted/50 p-3">
                    <p className="text-xs font-medium">Hold reason</p>
                    <p>{detail.holdReason}</p>
                  </div>
                ) : null}
                {detail.evidence ? (
                  <div className="rounded-lg border bg-muted/50 p-3">
                    <p className="text-xs font-medium">Settlement evidence</p>
                    <p className="font-mono text-xs">
                      {detail.evidence.type}: {detail.evidence.reference}
                    </p>
                  </div>
                ) : null}

                <div>
                  <p className="mb-2 text-xs font-medium">Status history</p>
                  {detail.history && detail.history.length > 0 ? (
                    <ol className="space-y-2">
                      {detail.history.map((h, i) => (
                        <li key={i} className="rounded-lg border p-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-mono">
                            {h.from}
                            <ArrowRight className="h-3 w-3 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                            {h.to}
                          </span>{" "}
                          · {h.actor} · {new Date(h.at).toLocaleString()}
                          <p className="mt-1 text-muted-foreground">{h.reason}</p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No recorded transitions yet. Any action taken below starts the audit trail.
                    </p>
                  )}
                </div>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setDetailId(null)}>
                    Close
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const id = detail.id;
                      setDetailId(null);
                      navigate("payout-detail", { payoutId: id });
                    }}
                  >
                    <ExternalLink className="me-1 h-3.5 w-3.5" /> Full detail
                  </Button>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {canApprove && detail.status === "pending" ? (
                    <>
                      <Button size="sm" onClick={() => triggerAction("approve", detail)}>
                        <CheckCircle className="me-1 h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => triggerAction("compliance-hold", detail)}>
                        <AlertTriangle className="me-1 h-3.5 w-3.5" /> Compliance Hold
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => triggerAction("hold", detail)}>
                        <PauseCircle className="me-1 h-3.5 w-3.5" /> Hold
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => triggerAction("reject", detail)}>
                        <XCircle className="me-1 h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  ) : null}
                  {canApprove && detail.status === "approved" ? (
                    <>
                      <Button size="sm" onClick={() => triggerAction("process", detail)}>
                        <Play className="me-1 h-3.5 w-3.5" /> Start Processing
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => triggerAction("hold", detail)}>
                        <PauseCircle className="me-1 h-3.5 w-3.5" /> Hold
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => triggerAction("fail", detail)}>
                        <XCircle className="me-1 h-3.5 w-3.5" /> Mark Failed
                      </Button>
                    </>
                  ) : null}
                  {canApprove && detail.status === "processing" ? (
                    <>
                      <Button size="sm" onClick={() => triggerAction("complete", detail)}>
                        <CheckCircle2 className="me-1 h-3.5 w-3.5" /> Mark Paid
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => triggerAction("fail", detail)}>
                        <XCircle className="me-1 h-3.5 w-3.5" /> Mark Failed
                      </Button>
                    </>
                  ) : null}
                  {canApprove && detail.status === "on-hold" ? (
                    <Button size="sm" variant="outline" onClick={() => triggerAction("release", detail)}>
                      <PlayCircle className="me-1 h-3.5 w-3.5" /> Release
                    </Button>
                  ) : null}
                  {canApprove && detail.status === "failed" ? (
                    <Button size="sm" variant="outline" onClick={() => triggerAction("retry", detail)}>
                      <RotateCcw className="me-1 h-3.5 w-3.5" /> Retry
                    </Button>
                  ) : null}
                  {canApprove && ["pending", "approved", "on-hold"].includes(detail.status) ? (
                    <Button size="sm" variant="ghost" onClick={() => triggerAction("cancel", detail)}>
                      Cancel payout
                    </Button>
                  ) : null}
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Failure Reason Picker Dialog (precedes 2FA SensitiveActionDialog) */}
      <Dialog
        open={failPickerTarget !== null}
        onOpenChange={(o) => {
          if (!o) setFailPickerTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Select failure reason code</DialogTitle>
            <DialogDescription>
              {failPickerTarget
                ? `Choose the rail failure code for ${failPickerTarget.reference} before continuing to 2FA.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Failure reason code</Label>
            <Select
              value={pickedFailureReason}
              onValueChange={(v) => setPickedFailureReason(v as PayoutFailureReason)}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(FAILURE_LABELS) as PayoutFailureReason[]).map((code) => (
                  <SelectItem key={code} value={code}>
                    {FAILURE_LABELS[code]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFailPickerTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!failPickerTarget) return;
                const target = failPickerTarget;
                setFailPickerTarget(null);
                setSensitiveDialog({
                  action: "fail",
                  payout: target,
                  failureReason: pickedFailureReason,
                });
              }}
            >
              Continue to 2FA
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2FA Bulk Hold Dialog */}
      <SensitiveActionDialog
        open={bulkHoldOpen}
        onOpenChange={setBulkHoldOpen}
        actionKey="payout.bulk_hold"
        title={`Place ${selectedRows.length} selected payout(s) on hold?`}
        consequence={`Freezes every holdable payout in your visible selection (${formatByCurrency(selectedByCurrency)}) until explicitly released.`}
        blastRadius={[
          `${selectedRows.length} visible row(s) selected`,
          `Totals by currency: ${formatByCurrency(selectedByCurrency)}`,
          "Writes transition history, ledger, and audit log rows per payout.",
        ]}
        requireReason
        onExecute={(reason) => {
          bulkHold(reason);
        }}
      />

      {/* 2FA High-Risk Single Payout Action Dialog */}
      <SensitiveActionDialog
        open={sensitiveDialog !== null}
        onOpenChange={(o) => {
          if (!o) setSensitiveDialog(null);
        }}
        actionKey={`payout.${sensitiveDialog?.action ?? "action"}`}
        title={
          sensitiveDialog
            ? `${
                sensitiveDialog.action === "fail"
                  ? "Mark Failed"
                  : ACTION_META[sensitiveDialog.action].label
              } payout ${sensitiveDialog.payout.reference}?`
            : "Protected payout action"
        }
        consequence={
          sensitiveDialog
            ? sensitiveDialog.action === "fail"
              ? `Marks ${formatCurrency(sensitiveDialog.payout.amount, sensitiveDialog.payout.currency)} as failed (${FAILURE_LABELS[sensitiveDialog.failureReason ?? "rail-declined"]}) and routes it to Payout Exceptions.`
              : ACTION_META[sensitiveDialog.action].consequence(sensitiveDialog.payout)
            : ""
        }
        blastRadius={
          sensitiveDialog
            ? [
                `Tenant: ${sensitiveDialog.payout.tenantName ?? sensitiveDialog.payout.tenantId}`,
                `Trader: ${sensitiveDialog.payout.traderName} · ${formatCurrency(sensitiveDialog.payout.amount, sensitiveDialog.payout.currency)}`,
                sensitiveDialog.action === "approve"
                  ? `High-value approval threshold (≥ ${formatCurrency(HIGH_VALUE_APPROVAL_THRESHOLD, "USD")}) triggers 2FA.`
                  : "Audited state transition written to history, ledger, and audit log.",
              ]
            : undefined
        }
        tenantId={sensitiveDialog?.payout.tenantId}
        requireReason
        onExecute={(reason) => {
          if (!sensitiveDialog) return;
          const res = executeMutation(
            sensitiveDialog.action,
            sensitiveDialog.payout,
            reason,
            sensitiveDialog.failureReason,
          );
          if (!res.ok) {
            throw new Error(res.error ?? "Action blocked from current payout status.");
          }
          toast({
            title:
              sensitiveDialog.action === "fail"
                ? `Payout ${sensitiveDialog.payout.reference} marked failed`
                : ACTION_META[sensitiveDialog.action].successTitle(sensitiveDialog.payout),
            description: `${formatCurrency(sensitiveDialog.payout.amount, sensitiveDialog.payout.currency)} · ${sensitiveDialog.payout.traderName}`,
          });
          setSensitiveDialog(null);
        }}
      />

      {/* Routine Typed-Reason Dialog */}
      <DestructiveActionDialog
        dialogId={`payout-${dialog?.action ?? "none"}`}
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        variant={dialog ? ACTION_META[dialog.action].variant : "custom"}
        title={
          dialog
            ? `${ACTION_META[dialog.action].label} payout ${dialog.payout.reference}?`
            : ""
        }
        consequence={dialog ? ACTION_META[dialog.action].consequence(dialog.payout) : ""}
        context={
          dialog ? (
            <span className="block text-xs">
              Tenant: <strong>{dialog.payout.tenantName ?? dialog.payout.tenantId}</strong> · Trader:{" "}
              {dialog.payout.traderName} · {formatCurrency(dialog.payout.amount, dialog.payout.currency)} ·{" "}
              {dialog.payout.method}
            </span>
          ) : null
        }
        reasonLabel={
          dialog?.action
            ? ACTION_META[dialog.action].reasonLabel ??
              "Reason (required — written to the audit trail)"
            : "Reason (required)"
        }
        onConfirm={(reason) => {
          if (dialog) runRoutineAction(dialog.action, dialog.payout, reason);
        }}
      />
    </Page>
  );
}
