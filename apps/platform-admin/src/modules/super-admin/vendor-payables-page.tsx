"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  ReceiptText,
  Sparkles,
  Wallet,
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
import { Textarea } from "@/components/ui/textarea";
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
  addVendorPayable,
  updateVendorPayableStatus,
  useEnterpriseFleet,
  type VendorPayableEntry,
} from "@/lib/platform/enterprise-fleet-store";
import { reconcileVendorPayable } from "@/lib/platform/enterprise-fleet-logic";

const CATEGORIES: VendorPayableEntry["category"][] = [
  "KYC",
  "Payout Rails",
  "Trading Bridge",
  "Email/Comms",
  "eSign",
  "Cloud Infra",
];

type StatusFilter = "all" | VendorPayableEntry["status"];

export function VendorPayablesPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const { vendorPayables } = useEnterpriseFleet();

  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [leakageOnly, setLeakageOnly] = useState(false);

  // Dispute dialog state
  const [disputeTarget, setDisputeTarget] = useState<VendorPayableEntry | null>(null);
  const [disputeReason, setDisputeReason] = useState("");

  // Approve / Mark Paid gated dialog
  const [apActionTarget, setApActionTarget] = useState<{
    bill: VendorPayableEntry;
    nextStatus: "approved" | "paid";
    label: string;
  } | null>(null);

  // Log Vendor Invoice modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newVendor, setNewVendor] = useState("");
  const [newCategory, setNewCategory] = useState<VendorPayableEntry["category"]>("Cloud Infra");
  const [newInvoiceNumber, setNewInvoiceNumber] = useState("");
  const [newBillingPeriod, setNewBillingPeriod] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [newWholesale, setNewWholesale] = useState("4500");
  const [newRecovery, setNewRecovery] = useState("5200");
  const [newDueDate, setNewDueDate] = useState(() =>
    new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10),
  );

  const rows = useMemo(
    () =>
      vendorPayables.map((bill) => ({
        bill,
        recon: reconcileVendorPayable(bill),
      })),
    [vendorPayables],
  );

  const filteredRows = useMemo(
    () =>
      rows.filter(({ bill, recon }) => {
        if (categoryFilter !== "all" && bill.category !== categoryFilter) return false;
        if (statusFilter !== "all" && bill.status !== statusFilter) return false;
        if (leakageOnly && !recon.leakageFlag) return false;
        return true;
      }),
    [rows, categoryFilter, statusFilter, leakageOnly],
  );

  const summary = useMemo(() => {
    const totalWholesale = vendorPayables.reduce((s, b) => s + b.wholesaleInvoiceUsd, 0);
    const totalRecovery = vendorPayables.reduce((s, b) => s + b.meteredTenantRecoveryUsd, 0);
    const netMargin = totalRecovery - totalWholesale;
    const leakageCount = rows.filter((r) => r.recon.leakageFlag).length;
    return { totalWholesale, totalRecovery, netMargin, leakageCount };
  }, [vendorPayables, rows]);

  const handleSubmitDispute = () => {
    if (!disputeTarget || !canManage) return;
    if (disputeReason.trim().length < 6) {
      toast({
        title: "Dispute reason required",
        description: "Provide at least 6 characters detailing the wholesale discrepancy.",
        variant: "destructive",
      });
      return;
    }
    updateVendorPayableStatus(disputeTarget.id, "disputed", user.name, disputeReason.trim());
    toast({
      title: "Vendor invoice disputed",
      description: `Flagged ${disputeTarget.invoiceNumber} for wholesale usage reconciliation.`,
    });
    setDisputeTarget(null);
    setDisputeReason("");
  };

  const handleCreatePayable = () => {
    if (!canManage) return;
    const wholesaleInvoiceUsd = Number(newWholesale);
    const meteredTenantRecoveryUsd = Number(newRecovery);
    if (!newVendor.trim() || !newInvoiceNumber.trim()) {
      toast({
        title: "Vendor and invoice number required",
        variant: "destructive",
      });
      return;
    }
    if (
      !Number.isFinite(wholesaleInvoiceUsd) ||
      wholesaleInvoiceUsd <= 0 ||
      !Number.isFinite(meteredTenantRecoveryUsd) ||
      meteredTenantRecoveryUsd < 0
    ) {
      toast({
        title: "Invalid amounts",
        description: "Wholesale cost must be positive and recovery cannot be negative.",
        variant: "destructive",
      });
      return;
    }
    const created = addVendorPayable(
      {
        vendor: newVendor.trim(),
        category: newCategory,
        billingPeriod: newBillingPeriod.trim() || new Date().toISOString().slice(0, 7),
        invoiceNumber: newInvoiceNumber.trim(),
        wholesaleInvoiceUsd,
        meteredTenantRecoveryUsd,
        dueDate: newDueDate,
      },
      user.name,
    );
    toast({
      title: "Vendor invoice logged",
      description: `Added ${created.vendor} (${created.invoiceNumber}) for ${formatCurrency(created.wholesaleInvoiceUsd)}.`,
    });
    setCreateOpen(false);
    setNewVendor("");
    setNewInvoiceNumber("");
  };

  const handleExport = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "vendor", header: "Vendor", value: (r) => r.bill.vendor },
        { key: "category", header: "Category", value: (r) => r.bill.category },
        { key: "invoice", header: "Invoice #", value: (r) => r.bill.invoiceNumber },
        { key: "wholesale", header: "Wholesale AP (USD)", value: (r) => r.bill.wholesaleInvoiceUsd },
        {
          key: "recovery",
          header: "Metered Tenant Recovery (USD)",
          value: (r) => r.bill.meteredTenantRecoveryUsd,
        },
        { key: "margin", header: "Net Margin (USD)", value: (r) => r.recon.grossMarginUsd },
        { key: "marginPct", header: "Margin (%)", value: (r) => r.recon.grossMarginPct },
        { key: "leakage", header: "Leakage Alert", value: (r) => (r.recon.leakageFlag ? "YES" : "No") },
        { key: "status", header: "AP Status", value: (r) => r.bill.status },
        { key: "approvedBy", header: "Approved By", value: (r) => r.bill.approvedBy ?? "" },
        { key: "paidBy", header: "Paid By", value: (r) => r.bill.paidBy ?? "" },
        { key: "disputeReason", header: "Dispute Reason", value: (r) => r.bill.disputeReason ?? "" },
      ],
      `wholesale-vendor-payables-cogs-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredRows.length > 0) {
      recordAudit({
        actor: user.name,
        action: "vendor_ap.csv_exported",
        target: "vendor-payables",
        severity: "info",
        detail: `Exported ${filteredRows.length} vendor payable row(s) to CSV.`,
      });
    }
  };

  const columns: Column<(typeof rows)[0]>[] = [
    {
      key: "vendor",
      header: "Vendor & Invoice",
      cell: ({ bill, recon }) => (
        <div className="min-w-0 max-w-xs space-y-1">
          <div className="font-medium text-foreground">{bill.vendor}</div>
          <div className="font-mono text-xs text-muted-foreground">
            {bill.invoiceNumber} · Due {bill.dueDate}
          </div>
          {recon.leakageReason ? (
            <div
              className={cn(
                "whitespace-normal break-words text-xs leading-snug",
                recon.grossMarginUsd < 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-amber-700 dark:text-amber-400",
              )}
            >
              {recon.leakageReason}
            </div>
          ) : null}
          {bill.status === "disputed" && bill.disputeReason ? (
            <div className="whitespace-normal break-words rounded border border-rose-500/30 bg-rose-500/5 px-2 py-1 text-[11px] text-rose-700 dark:text-rose-300">
              Dispute: {bill.disputeReason}
            </div>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.bill.vendor,
    },
    {
      key: "category",
      header: "Category",
      cell: ({ bill }) => <StatusBadge tone="muted">{bill.category}</StatusBadge>,
      sortValue: (r) => r.bill.category,
    },
    {
      key: "wholesale",
      header: "Wholesale Cost",
      numeric: true,
      cell: ({ bill }) => (
        <span className="font-mono text-xs tabular-nums">
          {formatCurrency(bill.wholesaleInvoiceUsd)}
        </span>
      ),
      sortValue: (r) => r.bill.wholesaleInvoiceUsd,
    },
    {
      key: "recovery",
      header: "Metered Recovery",
      numeric: true,
      cell: ({ bill }) => (
        <span className="font-mono text-xs tabular-nums">
          {formatCurrency(bill.meteredTenantRecoveryUsd)}
        </span>
      ),
      sortValue: (r) => r.bill.meteredTenantRecoveryUsd,
    },
    {
      key: "margin",
      header: "Net COGS Margin",
      numeric: true,
      cell: ({ recon }) => (
        <div className="font-mono text-xs tabular-nums">
          <div
            className={cn(
              "font-semibold",
              recon.grossMarginUsd < 0
                ? "text-rose-600 dark:text-rose-400"
                : recon.grossMarginPct < 10
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400",
            )}
          >
            {recon.grossMarginUsd >= 0 ? "+" : ""}
            {formatCurrency(recon.grossMarginUsd)}
          </div>
          <div className="text-[11px] text-muted-foreground">{recon.grossMarginPct}%</div>
        </div>
      ),
      sortValue: (r) => r.recon.grossMarginPct,
    },
    {
      key: "status",
      header: "AP Status & Sign-Off",
      cell: ({ bill }) => (
        <div className="space-y-1">
          <StatusBadge
            tone={
              bill.status === "paid"
                ? "success"
                : bill.status === "approved"
                  ? "info"
                  : bill.status === "disputed"
                    ? "danger"
                    : "warning"
            }
          >
            {bill.status.replace(/_/g, " ")}
          </StatusBadge>
          {bill.approvedBy ? (
            <div className="text-[10.5px] text-muted-foreground">
              Approved: {bill.approvedBy}
            </div>
          ) : null}
          {bill.paidBy ? (
            <div className="text-[10.5px] text-muted-foreground">
              Paid: {bill.paidBy}
              {bill.paidAt ? ` (${bill.paidAt})` : ""}
            </div>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.bill.status,
    },
    {
      key: "actions",
      header: "Actions",
      cell: ({ bill }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {canManage && bill.status === "pending_review" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setDisputeTarget(bill);
                  setDisputeReason("");
                }}
              >
                Dispute
              </Button>
              <Button
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  setApActionTarget({
                    bill,
                    nextStatus: "approved",
                    label: "Approve AP invoice",
                  })
                }
              >
                Approve
              </Button>
            </>
          ) : null}
          {canManage && bill.status === "disputed" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  updateVendorPayableStatus(bill.id, "pending_review", user.name);
                  toast({
                    title: "Dispute resolved — re-opened",
                    description: `${bill.invoiceNumber} moved back to pending review.`,
                  });
                }}
              >
                Resolve &amp; Re-open
              </Button>
              <Button
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  setApActionTarget({
                    bill,
                    nextStatus: "approved",
                    label: "Approve adjusted AP invoice",
                  })
                }
              >
                Approve Adjusted
              </Button>
            </>
          ) : null}
          {canManage && bill.status === "approved" ? (
            <Button
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() =>
                setApActionTarget({
                  bill,
                  nextStatus: "paid",
                  label: "Mark AP bill paid",
                })
              }
            >
              <CheckCircle2 className="me-1 h-3.5 w-3.5" />
              Mark Paid
            </Button>
          ) : null}
          {bill.status === "paid" ? (
            <span className="text-xs text-muted-foreground">Settled {bill.paidAt}</span>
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
                  summary.leakageCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.leakageCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.leakageCount > 0
                  ? `${summary.leakageCount} leakage alert${summary.leakageCount === 1 ? "" : "s"}`
                  : "All vendor bills reconciled"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Wholesale Vendor Payables (AP)
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Reconcile outbound wholesale invoices from Sumsub, bridge hosts, payout rails, and AWS against metered tenant pass-through recovery.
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
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
            {canManage ? (
              <Button
                size="sm"
                onClick={() => setCreateOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" /> Log Vendor Invoice
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Vendor payable metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => {
              setStatusFilter("all");
              setLeakageOnly(false);
            }}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Monthly Wholesale AP</span>
              <ReceiptText className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.totalWholesale)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {vendorPayables.length} vendor invoice{vendorPayables.length === 1 ? "" : "s"}
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Metered Tenant Recovery</span>
              <Wallet className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.totalRecovery)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pass-through + usage overages
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Infrastructure Net Margin</span>
              <FileSpreadsheet
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.netMargin >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.netMargin)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Recovery minus wholesale COGS
            </p>
          </div>

          <button
            type="button"
            onClick={() => setLeakageOnly((v) => !v)}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              leakageOnly ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Unbilled Leakage Alerts</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.leakageCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.leakageCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Negative or &lt;10% margin bills
            </p>
          </button>
        </section>

        <Card className="border-border/80">
          <CardHeader className="space-y-3 pb-2">
            <div>
              <CardTitle className="text-base">
                Outbound Vendor AP Ledger vs. Metered Tenant Consumption
              </CardTitle>
              <CardDescription>
                Approvals and payments of $10,000+ require two-operator Finance sign-off. Disputed bills can be resolved back to review or approved at adjusted terms.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "pending_review", label: "Pending Review" },
                    { id: "disputed", label: "Disputed" },
                    { id: "approved", label: "Approved" },
                    { id: "paid", label: "Paid" },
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
                <Button
                  size="sm"
                  variant={leakageOnly ? "destructive" : "outline"}
                  onClick={() => setLeakageOnly((v) => !v)}
                  className="h-7 px-2.5 text-xs"
                >
                  Leakage Only
                </Button>
              </div>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="h-8 w-44 text-xs">
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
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
              rowKey={(r) => r.bill.id}
              searchableText={(r) =>
                `${r.bill.vendor} ${r.bill.invoiceNumber} ${r.bill.category} ${r.bill.status}`
              }
              searchPlaceholder="Search vendor, invoice #, category…"
              pageSize={10}
              emptyTitle="No matching vendor payables"
              emptyDescription="Try clearing the active status, category, or leakage filter."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Dispute Reason Dialog */}
      <Dialog open={!!disputeTarget} onOpenChange={(o) => !o && setDisputeTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Dispute Vendor Invoice — {disputeTarget?.invoiceNumber}</DialogTitle>
            <DialogDescription>
              Flag {disputeTarget?.vendor} ({disputeTarget ? formatCurrency(disputeTarget.wholesaleInvoiceUsd) : "$0"}) for wholesale usage reconciliation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="ap-dispute-reason" className="text-xs">Dispute Reason (required)</Label>
            <Textarea
              id="ap-dispute-reason"
              rows={3}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="e.g. Overbilled 420 duplicate KYC checks vs metered tenant consumption log."
              className="text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisputeTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleSubmitDispute}>Flag Disputed</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Log Vendor Invoice Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Wholesale Vendor Invoice</DialogTitle>
            <DialogDescription>
              Record an incoming vendor payable against metered tenant pass-through recovery.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ap-vendor" className="text-xs">Vendor</Label>
                <Input
                  id="ap-vendor"
                  value={newVendor}
                  placeholder="e.g. Sumsub"
                  onChange={(e) => setNewVendor(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Category</Label>
                <Select
                  value={newCategory}
                  onValueChange={(v) => setNewCategory(v as VendorPayableEntry["category"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ap-inv" className="text-xs">Invoice #</Label>
                <Input
                  id="ap-inv"
                  value={newInvoiceNumber}
                  placeholder="e.g. INV-2026-884"
                  onChange={(e) => setNewInvoiceNumber(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ap-period" className="text-xs">Billing Period</Label>
                <Input
                  id="ap-period"
                  value={newBillingPeriod}
                  placeholder="2026-12"
                  onChange={(e) => setNewBillingPeriod(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ap-wholesale" className="text-xs">Wholesale Cost (USD)</Label>
                <Input
                  id="ap-wholesale"
                  type="number"
                  min={1}
                  value={newWholesale}
                  onChange={(e) => setNewWholesale(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ap-recovery" className="text-xs">Tenant Recovery (USD)</Label>
                <Input
                  id="ap-recovery"
                  type="number"
                  min={0}
                  value={newRecovery}
                  onChange={(e) => setNewRecovery(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ap-due" className="text-xs">Due Date</Label>
              <Input
                id="ap-due"
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="h-9 font-mono text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleCreatePayable}>Log Invoice</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Approve / Mark Paid gated behind SensitiveActionDialog (twoOperator >= $10k) */}
      <SensitiveActionDialog
        open={apActionTarget !== null}
        onOpenChange={(o) => !o && setApActionTarget(null)}
        actionKey={apActionTarget?.nextStatus === "paid" ? "vendor_ap.paid" : "vendor_ap.approve"}
        twoOperator={
          apActionTarget !== null && apActionTarget.bill.wholesaleInvoiceUsd >= 10_000
        }
        requireReason
        title={
          apActionTarget
            ? `${apActionTarget.label} — ${apActionTarget.bill.vendor} (${apActionTarget.bill.invoiceNumber})`
            : "Update vendor payable"
        }
        consequence={
          apActionTarget
            ? `${apActionTarget.nextStatus === "paid" ? "Marks settled" : "Queues for disbursement"} ${formatCurrency(apActionTarget.bill.wholesaleInvoiceUsd)} to ${apActionTarget.bill.vendor}.${
                apActionTarget.bill.wholesaleInvoiceUsd >= 10_000
                  ? " Bills of $10,000+ require peer Finance sign-off."
                  : ""
              }`
            : ""
        }
        approvalPayload={
          apActionTarget
            ? { apId: apActionTarget.bill.id, status: apActionTarget.nextStatus }
            : undefined
        }
        onExecute={() => {
          if (!apActionTarget) return;
          updateVendorPayableStatus(
            apActionTarget.bill.id,
            apActionTarget.nextStatus,
            user.name,
          );
          toast({
            title:
              apActionTarget.nextStatus === "paid" ? "AP bill marked paid" : "AP invoice approved",
            description: `${apActionTarget.bill.vendor} (${apActionTarget.bill.invoiceNumber}) updated to ${apActionTarget.nextStatus}.`,
          });
          setApActionTarget(null);
        }}
      />
    </Page>
  );
}
