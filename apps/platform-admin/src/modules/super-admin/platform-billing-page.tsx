"use client";

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { DunningDisputeDrawer } from "@/components/platform/dunning-dispute-drawer";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatCurrency, StatusBadge } from "@/components/platform/status";
import {
  cancelInvoice,
  createInvoice,
  recordPayment,
  useInvoices,
  type Invoice,
} from "@/lib/platform/invoice-store";
import {
  escalateDunning,
  reinstateTenant,
  sendReminder,
  suspendTenant,
  useDunningRecords,
  type DunningRecord,
} from "@/lib/platform/dunning-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  FileText,
  Layers,
  Lock,
  PauseCircle,
  Play,
  Plus,
  Scale,
  Send,
  Sparkles,
  TrendingUp,
  Wallet,
  XCircle,
} from "lucide-react";

type PendingDunningConfirm =
  | { type: "remind"; dunningId?: string; tenantId: string; tenantName: string; invoiceNumber: string }
  | { type: "escalate"; record: DunningRecord }
  | { type: "reinstate"; record: DunningRecord };

type BillingStatusFilter = "all" | "paid" | "pending" | "past due" | "disputed" | "cancelled";

export function PlatformBillingPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);
  const canOpenPayouts = can(["payout.read", "payout.*"], user);
  const canSuspendForBilling =
    !isReadOnly &&
    can(["*", "platform.billing.manage", "platform.billing.*", "platform.tenants.manage"], user);

  const dunningRecords = useDunningRecords();
  const invoices = useInvoices();
  const tenants = useTenants().filter((t) => t.id !== "platform");

  const [pendingConfirm, setPendingConfirm] = useState<PendingDunningConfirm | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<DunningRecord | null>(null);
  const [disputeInvoiceId, setDisputeInvoiceId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<BillingStatusFilter>("all");

  // Create invoice modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTenantId, setNewTenantId] = useState(tenants[0]?.id ?? "");
  const [newDescription, setNewDescription] = useState("Platform subscription & overage");
  const [newAmount, setNewAmount] = useState("1900");
  const [newDueDate, setNewDueDate] = useState(() =>
    new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
  );
  const [newStatus, setNewStatus] = useState<"draft" | "sent">("sent");

  // Record payment modal state
  const [paymentTarget, setPaymentTarget] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");

  // Cancel invoice confirm state
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);

  const records = useMemo(
    () =>
      invoices.map((inv) => {
        const dunningMatch =
          dunningRecords.find(
            (dr) => dr.invoiceId === inv.id || dr.invoiceNumber === inv.invoiceNumber,
          ) ?? dunningRecords.find((dr) => dr.tenantId === inv.tenantId);
        const dunningPaused = Boolean(dunningMatch?.dunningPaused || inv.dispute?.dunningPaused);
        return {
          id: inv.invoiceNumber,
          invoiceId: inv.id,
          tenantName: inv.tenantName,
          tenantId: inv.tenantId,
          plan: inv.lines[0]?.description ?? "",
          amount: inv.total,
          currency: inv.currency,
          status: inv.status,
          due: inv.dueDate,
          generated: inv.issueDate,
          method: inv.status === "paid" ? "Card / Wire" : "—",
          overdueDays:
            inv.status === "past due"
              ? Math.max(0, Math.floor((Date.now() - new Date(inv.dueDate).getTime()) / 86400000))
              : 0,
          dunningPaused,
          dunningMatch,
          raw: inv,
        };
      }),
    [invoices, dunningRecords],
  );

  // Reconciled 1:1 with visible "past due" ledger rows.
  const pastDue = useMemo(() => records.filter((r) => r.status === "past due"), [records]);
  const totalRevenue = useMemo(
    () => records.filter((r) => r.status === "paid").reduce((s, r) => s + r.amount, 0),
    [records],
  );
  const pendingCount = useMemo(
    () => records.filter((r) => r.status === "draft" || r.status === "sent").length,
    [records],
  );
  const cancelledCount = useMemo(
    () => records.filter((r) => r.status === "cancelled").length,
    [records],
  );
  const pausedCount = useMemo(
    () => records.filter((r) => r.dunningPaused && r.status !== "paid" && r.status !== "cancelled").length,
    [records],
  );

  const filteredRecords = useMemo(
    () =>
      records.filter((r) => {
        if (statusFilter === "all") return true;
        if (statusFilter === "pending") return r.status === "draft" || r.status === "sent";
        return r.status === statusFilter;
      }),
    [records, statusFilter],
  );

  const openCreateInvoice = () => {
    setNewTenantId(tenants[0]?.id ?? "");
    setNewDescription("Platform subscription & overage");
    setNewAmount("1900");
    setNewDueDate(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
    setNewStatus("sent");
    setCreateOpen(true);
  };

  const handleCreateInvoice = () => {
    if (!canManage || !newTenantId) return;
    const subtotal = Number(newAmount);
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      toast({
        title: "Invalid amount",
        description: "Enter a positive USD amount.",
        variant: "destructive",
      });
      return;
    }
    const tax = Math.round(subtotal * 0.18);
    const total = Math.round(subtotal + tax);
    const res = createInvoice(
      newTenantId,
      {
        dueDate: newDueDate,
        status: newStatus,
        lines: [
          {
            id: `l-${Date.now().toString(36)}`,
            description: newDescription.trim() || "Platform subscription",
            quantity: 1,
            unitPrice: subtotal,
            amount: subtotal,
          },
        ],
        subtotal,
        tax,
        total,
      },
      user.name,
    );
    toast({ title: res.title, description: res.description });
    setCreateOpen(false);
  };

  const handleRecordPayment = () => {
    if (!canManage || !paymentTarget) return;
    const amt = Number(paymentAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast({
        title: "Invalid payment amount",
        description: "Enter a positive amount to record.",
        variant: "destructive",
      });
      return;
    }
    const res = recordPayment(paymentTarget.id, amt, user.name);
    toast({ title: res.title, description: res.description });
    setPaymentTarget(null);
  };

  const handleCancelInvoice = () => {
    if (!canManage || !cancelTarget) return;
    const res = cancelInvoice(cancelTarget.id, user.name);
    toast({ title: res.title, description: res.description });
    setCancelTarget(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredRecords,
      [
        { key: "invoice", header: "Invoice #", value: (r) => r.id },
        { key: "tenant", header: "Tenant", value: (r) => r.tenantName },
        { key: "plan", header: "Line Description", value: (r) => r.plan },
        { key: "amount", header: "Total Amount", value: (r) => r.amount },
        { key: "currency", header: "Currency", value: (r) => r.currency },
        { key: "due", header: "Due Date", value: (r) => r.due },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "paused", header: "Dunning Paused", value: (r) => (r.dunningPaused ? "Yes" : "No") },
      ],
      `platform-invoices-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredRecords.length > 0) {
      recordAudit({
        actor: user.name,
        action: "billing.invoices_csv_exported",
        target: "platform-billing",
        severity: "info",
        detail: `Exported ${filteredRecords.length} invoice record(s) to CSV.`,
      });
    }
  };

  const dunningActions = (record: DunningRecord, isPaused: boolean) => {
    const isPastDue = record.status === "pastDue";
    const isOverdue = record.status === "overdue";
    const isSuspended = record.status === "suspended";

    return (
      <div className="flex flex-wrap items-center gap-1">
        {(isPastDue || isOverdue) && canManage && (
          <>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 text-xs"
              onClick={() =>
                setPendingConfirm({
                  type: "remind",
                  dunningId: record.id,
                  tenantId: record.tenantId,
                  tenantName: record.tenantName,
                  invoiceNumber: record.invoiceNumber,
                })
              }
            >
              <AlertCircle className="h-3 w-3" /> Remind
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 text-xs"
              disabled={isPaused}
              title={isPaused ? "Dunning is paused pending dispute review" : undefined}
              onClick={() => setPendingConfirm({ type: "escalate", record })}
            >
              <AlertTriangle className="h-3 w-3" /> Escalate
            </Button>
          </>
        )}
        {isOverdue && canSuspendForBilling && (
          <Button
            size="sm"
            variant="destructive"
            className="h-7 gap-1 text-xs"
            disabled={isPaused}
            title={isPaused ? "Cannot suspend while dunning is paused" : undefined}
            onClick={() => setSuspendTarget(record)}
          >
            <Ban className="h-3 w-3" /> Suspend
          </Button>
        )}
        {isSuspended && canManage && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs"
            onClick={() => setPendingConfirm({ type: "reinstate", record })}
          >
            <Play className="h-3 w-3" /> Reinstate
          </Button>
        )}
      </div>
    );
  };

  const downloadStatement = (record: (typeof records)[0]) => {
    const content = [
      `ALPHA-ONE PFAAS — INVOICE STATEMENT`,
      `Invoice: ${record.id}`,
      `Tenant: ${record.tenantName} (${record.tenantId})`,
      `Plan / Line: ${record.plan || "Platform Subscription"}`,
      `Status: ${record.status.toUpperCase()}`,
      `Amount: ${formatCurrency(record.amount, record.currency)}`,
      `Issued: ${new Date(record.generated).toLocaleDateString()}`,
      `Due Date: ${new Date(record.due).toLocaleDateString()}`,
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${record.id}-${record.tenantId}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAudit({
      actor: user.name,
      action: "billing.statement_downloaded",
      target: record.id,
      tenantId: record.tenantId,
      severity: "info",
      detail: `Downloaded statement ${record.id} for ${record.tenantName}`,
    });
    toast({
      title: "Statement downloaded",
      description: `${record.id} for ${record.tenantName} saved.`,
    });
  };

  const handleConfirmDunning = () => {
    if (!pendingConfirm || !canManage) return;
    if (pendingConfirm.type === "remind") {
      if (pendingConfirm.dunningId) {
        const res = sendReminder(pendingConfirm.dunningId, user.name);
        toast({ title: res.title, description: res.description });
      } else {
        recordAudit({
          actor: user.name,
          action: "dunning.reminder_sent",
          target: pendingConfirm.tenantId,
          tenantId: pendingConfirm.tenantId,
          severity: "info",
          detail: `Sent payment reminder for invoice ${pendingConfirm.invoiceNumber} (${pendingConfirm.tenantName}).`,
        });
        toast({
          title: "Payment reminder sent",
          description: `Dispatched reminder to ${pendingConfirm.tenantName} for ${pendingConfirm.invoiceNumber}.`,
        });
      }
    } else if (pendingConfirm.type === "escalate") {
      const res = escalateDunning(pendingConfirm.record.id, user.name);
      toast({
        title: res.title,
        description: res.description,
        variant: res.blocked ? "destructive" : "default",
      });
    } else if (pendingConfirm.type === "reinstate") {
      const res = reinstateTenant(pendingConfirm.record.id, user.name);
      toast({ title: res.title, description: res.description });
    }
    setPendingConfirm(null);
  };

  const columns: Column<(typeof records)[0]>[] = [
    {
      key: "id",
      header: "Invoice",
      cell: (r) => <span className="font-mono text-xs">{r.id}</span>,
      sortValue: (r) => r.id,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => <span className="text-xs font-medium">{r.tenantName}</span>,
      sortValue: (r) => r.tenantName,
    },
    {
      key: "plan",
      header: "Plan / Line",
      cell: (r) => (
        <Badge variant="outline" className="text-[10px] capitalize">
          {r.plan || "Subscription"}
        </Badge>
      ),
      sortValue: (r) => r.plan,
    },
    {
      key: "amount",
      header: "Amount",
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {formatCurrency(r.amount, r.currency)}
        </span>
      ),
      sortValue: (r) => r.amount,
      numeric: true,
    },
    {
      key: "due",
      header: "Due",
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {new Date(r.due).toLocaleDateString()}
        </span>
      ),
      sortValue: (r) => r.due,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <StatusBadge
            tone={
              r.status === "paid"
                ? "success"
                : r.status === "sent" || r.status === "draft"
                  ? "warning"
                  : r.status === "disputed"
                    ? "info"
                    : r.status === "cancelled"
                      ? "muted"
                      : "danger"
            }
          >
            {r.status}
          </StatusBadge>
          {r.dunningPaused && r.status !== "paid" && r.status !== "cancelled" ? (
            <Badge
              variant="outline"
              className="gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
            >
              <PauseCircle className="h-2.5 w-2.5" /> Dunning Paused
            </Badge>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.status,
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              navigate("invoice-detail", { id: r.invoiceId });
            }}
          >
            <FileText className="me-0.5 h-3 w-3" /> View
          </Button>
          {canManage && r.status !== "paid" && r.status !== "cancelled" ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
              onClick={(e) => {
                e.stopPropagation();
                setPaymentTarget(r.raw);
                setPaymentAmount(String(r.amount));
              }}
            >
              <CheckCircle2 className="me-0.5 h-3 w-3" /> Pay
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setDisputeInvoiceId(r.invoiceId);
            }}
          >
            <Scale className="me-0.5 h-3 w-3" /> Dispute
          </Button>
          {canManage && r.status !== "paid" && r.status !== "cancelled" ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive"
              onClick={(e) => {
                e.stopPropagation();
                setCancelTarget(r.raw);
              }}
            >
              <XCircle className="me-0.5 h-3 w-3" /> Cancel
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              downloadStatement(r);
            }}
          >
            <Download className="me-0.5 h-3 w-3" /> Statement
          </Button>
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
                  pastDue.length > 0
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    pastDue.length > 0 ? "bg-rose-600 dark:bg-rose-400" : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {pastDue.length > 0
                  ? `${pastDue.length} past-due invoice${pastDue.length === 1 ? "" : "s"}`
                  : "All invoices current"}
              </span>
              {pausedCount > 0 ? (
                <Badge
                  variant="outline"
                  className="gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
                >
                  <PauseCircle className="h-3 w-3" /> {pausedCount} dunning paused
                </Badge>
              ) : null}
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Billing &amp; Invoices
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Subscription ledger, payment settlement, dispute holds, and dunning collections across every prop firm.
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
              onClick={() => navigate("plans")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Layers className="h-3.5 w-3.5" /> Plans
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("platform-financials")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <TrendingUp className="h-3.5 w-3.5" /> Financials
            </Button>
            {canOpenPayouts ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("payout-operations")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Wallet className="h-3.5 w-3.5" /> Payouts
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("send-billing")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" /> Billing Notice
            </Button>
            {canManage ? (
              <Button
                size="sm"
                onClick={openCreateInvoice}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" /> Create Invoice
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Billing metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Invoices (Ledger)</span>
              <FileText className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {records.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {cancelledCount > 0 ? `${cancelledCount} cancelled` : "Active subscription ledger"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "paid" ? "all" : "paid")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "paid" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Paid Revenue</span>
              <DollarSign className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(totalRevenue)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Collected &amp; settled invoices
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "pending" ? "all" : "pending")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "pending" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pending (Draft / Sent)</span>
              <Clock
                className={cn(
                  "h-4 w-4 shrink-0",
                  pendingCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {pendingCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Awaiting payment clearance
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "past due" ? "all" : "past due")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "past due" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Past Due</span>
              <AlertCircle
                className={cn(
                  "h-4 w-4 shrink-0",
                  pastDue.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {pastDue.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Matches visible past-due table rows
            </p>
          </button>
        </section>

        {pastDue.length > 0 && (
          <Card className="border-rose-500/30 bg-rose-500/5">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                  Overdue payments — action required ({pastDue.length})
                </span>
                <span className="text-xs text-muted-foreground">
                  Send a reminder, open a dispute, or escalate dunning
                </span>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="divide-y rounded-md border bg-card">
                {pastDue.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="font-mono font-medium">{r.id}</span>
                      <span className="text-muted-foreground">·</span>
                      <span className="font-medium text-foreground">{r.tenantName}</span>
                      {r.plan ? <span className="text-muted-foreground">({r.plan})</span> : null}
                      {r.dunningPaused ? (
                        <Badge
                          variant="outline"
                          className="gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
                        >
                          <PauseCircle className="h-2.5 w-2.5" /> Dunning Paused
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold tabular-nums">
                        {formatCurrency(r.amount, r.currency)}
                      </span>
                      <span className="font-mono font-medium tabular-nums text-rose-600 dark:text-rose-400">
                        {r.overdueDays}d overdue
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => setDisputeInvoiceId(r.invoiceId)}
                      >
                        <Scale className="me-1 h-3 w-3" /> Dispute
                      </Button>
                      {r.dunningMatch ? (
                        dunningActions(r.dunningMatch, r.dunningPaused)
                      ) : canManage ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() =>
                            setPendingConfirm({
                              type: "remind",
                              tenantId: r.tenantId,
                              tenantName: r.tenantName,
                              invoiceNumber: r.id,
                            })
                          }
                        >
                          Remind
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">Invoice ledger</span>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "paid", label: "Paid" },
                    { id: "pending", label: "Sent / Draft" },
                    { id: "past due", label: "Past Due" },
                    { id: "disputed", label: "Disputed" },
                    { id: "cancelled", label: "Cancelled" },
                  ] as const
                ).map((opt) => (
                  <Button
                    key={opt.id}
                    size="sm"
                    variant={statusFilter === opt.id ? "default" : "outline"}
                    onClick={() => setStatusFilter(opt.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredRecords}
              rowKey={(r) => r.id}
              onRowClick={(r) => navigate("invoice-detail", { id: r.invoiceId })}
              searchableText={(r) => `${r.id} ${r.tenantName} ${r.status} ${r.plan}`}
              searchPlaceholder="Search invoices…"
              pageSize={10}
              exportCsv={{
                filename: `platform-invoices-${new Date().toISOString().slice(0, 10)}.csv`,
                headers: ["Invoice", "Tenant", "Line", "Amount", "Currency", "Due", "Status", "Dunning Paused"],
                toRow: (r) => [
                  r.id,
                  r.tenantName,
                  r.plan,
                  String(r.amount),
                  r.currency,
                  r.due,
                  r.status,
                  r.dunningPaused ? "Yes" : "No",
                ],
              }}
              emptyTitle="No matching invoices"
              emptyDescription={
                statusFilter === "all"
                  ? "Invoices appear after the first billing cycle or manual creation."
                  : "Try clearing the active status filter."
              }
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Create Invoice Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Tenant Invoice</DialogTitle>
            <DialogDescription>
              Issue a new draft or sent subscription invoice into the shared ledger (18% tax calculated automatically).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Tenant</Label>
              <Select value={newTenantId} onValueChange={setNewTenantId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select tenant" />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.plan})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-desc" className="text-xs">Line Description</Label>
              <Input
                id="inv-desc"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="inv-amt" className="text-xs">Subtotal (USD)</Label>
                <Input
                  id="inv-amt"
                  type="number"
                  min={1}
                  value={newAmount}
                  onChange={(e) => setNewAmount(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-due" className="text-xs">Due Date</Label>
                <Input
                  id="inv-due"
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Initial Status</Label>
              <Select value={newStatus} onValueChange={(v) => setNewStatus(v as "draft" | "sent")}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="sent">Sent (immediately payable)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateInvoice}>Issue Invoice</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record Payment Modal */}
      <Dialog open={paymentTarget !== null} onOpenChange={(o) => !o && setPaymentTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Record Payment — {paymentTarget?.invoiceNumber}</DialogTitle>
            <DialogDescription>
              Marks this invoice paid for {paymentTarget?.tenantName} and writes a settlement audit entry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pay-amt" className="text-xs">Payment Amount ({paymentTarget?.currency ?? "USD"})</Label>
            <Input
              id="pay-amt"
              type="number"
              min={1}
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className="h-9 font-mono tabular-nums"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentTarget(null)}>Cancel</Button>
            <Button onClick={handleRecordPayment}>Record Payment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel Invoice Confirm */}
      <AlertDialog open={cancelTarget !== null} onOpenChange={(o) => !o && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel invoice {cancelTarget?.invoiceNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              Marks {cancelTarget?.invoiceNumber} ({cancelTarget ? formatCurrency(cancelTarget.total, cancelTarget.currency) : ""}) as cancelled for {cancelTarget?.tenantName}. This action is recorded in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Invoice</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleCancelInvoice}
            >
              Cancel Invoice
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dunning Remind / Escalate / Reinstate Confirm */}
      <AlertDialog open={pendingConfirm !== null} onOpenChange={(o) => !o && setPendingConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingConfirm?.type === "remind" && `Send payment reminder to ${pendingConfirm.tenantName}?`}
              {pendingConfirm?.type === "escalate" && `Escalate dunning for ${pendingConfirm.record.tenantName}?`}
              {pendingConfirm?.type === "reinstate" && `Reinstate ${pendingConfirm.record.tenantName}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingConfirm?.type === "remind" &&
                `Dispatches an overdue notice for invoice ${pendingConfirm.invoiceNumber} and records the outreach in the audit log.`}
              {pendingConfirm?.type === "escalate" &&
                `Advances dunning stage for ${pendingConfirm.record.invoiceNumber} from "${pendingConfirm.record.status}" to the next enforcement tier.`}
              {pendingConfirm?.type === "reinstate" &&
                `Clears billing suspension for ${pendingConfirm.record.tenantName} and restores normal subscription status.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDunning}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Billing Suspension gated behind two-operator SensitiveActionDialog */}
      <SensitiveActionDialog
        open={suspendTarget !== null}
        onOpenChange={(o) => !o && setSuspendTarget(null)}
        actionKey="dunning.suspend"
        twoOperator
        requireReason
        tenantId={suspendTarget?.tenantId}
        title={suspendTarget ? `Suspend ${suspendTarget.tenantName} for non-payment` : "Suspend tenant"}
        consequence={
          suspendTarget
            ? `Suspends ${suspendTarget.tenantName} over unpaid invoice ${suspendTarget.invoiceNumber} (${formatCurrency(suspendTarget.amount, "USD")}). Traders lose access until payment clears.`
            : ""
        }
        blastRadius={
          suspendTarget
            ? [
                `Tenant: ${suspendTarget.tenantName}`,
                `Unpaid invoice: ${suspendTarget.invoiceNumber} (${formatCurrency(suspendTarget.amount, "USD")})`,
                "Requires peer Finance sign-off (two-operator approval).",
              ]
            : []
        }
        approvalPayload={suspendTarget ? { recordId: suspendTarget.id } : undefined}
        onExecute={(reason) => {
          if (!suspendTarget) return;
          const res = suspendTenant(suspendTarget.id, reason, user.name);
          toast({
            title: res.title,
            description: res.description,
            variant: res.blocked ? "destructive" : "default",
          });
          setSuspendTarget(null);
        }}
      />

      <DunningDisputeDrawer
        invoiceId={disputeInvoiceId}
        open={disputeInvoiceId !== null}
        readOnly={!canManage}
        onOpenChange={(open) => {
          if (!open) setDisputeInvoiceId(null);
        }}
      />
    </Page>
  );
}
