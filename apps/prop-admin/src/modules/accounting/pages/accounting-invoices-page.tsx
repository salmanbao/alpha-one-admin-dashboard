"use client";

/**
 * Accounting — Invoices page.
 *
 * Spec sections §9 KPIs, §17-§19 state-first + explainability,
 * §22-§24 contextual + destructive actions, §27 drawer vs page,
 * §33 help, §54-§55 terminology.
 *
 * Generate, send, track invoices. Mock data is deterministic (no
 * Math.random) — invoices are a constant array, KPIs are derived from
 * that array via reduce/filter.
 */

import { useMemo, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { LabelWithHelp } from "@/components/platform/contextual-help";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DestructiveActionDialog } from "@/components/platform/destructive-action-dialog";
import {
  FileText,
  Plus,
  Download,
  Send,
  CheckCircle2,
  XCircle,
  Eye,
  Clock,
  AlertTriangle,
  Wallet,
  CalendarClock,
  Receipt,
  ExternalLink,
} from "lucide-react";

/* ---------------------------------------------------------------- */
/* Types                                                            */
/* ---------------------------------------------------------------- */

export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue" | "cancelled";

interface LineItem {
  desc: string;
  qty: number;
  unit: number;
  tax: number;
}

export interface Invoice {
  id: string;
  trader: string;
  email: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  tax: number;
  total: number;
  status: InvoiceStatus;
  lineItems: LineItem[];
  notes?: string;
}

/* ---------------------------------------------------------------- */
/* Mock data (deterministic — no Math.random).                       */
/* Dates are anchored to Date.now() so the "Last 30/60/90 days"     */
/* filter always matches real rows (was previously hardcoded to     */
/* Nov 2024 — known-issue backlog item, fixed in Round 4).           */
/* ---------------------------------------------------------------- */

const DAY_MS = 24 * 60 * 60 * 1000;

function isoDaysAgo(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

function buildInvoices(): Invoice[] {
  const y = new Date().getFullYear();
  const num = (n: number) => String(n).padStart(3, "0");
  return [
    {
      id: `INV-${y}-${num(1)}`,
      trader: "Liam Smith",
      email: "liam@example.com",
      issueDate: isoDaysAgo(24),
      dueDate: isoDaysAgo(10),
      amount: 1200,
      tax: 120,
      total: 1320,
      status: "paid",
      lineItems: [
        { desc: "2-Step Challenge", qty: 1, unit: 1000, tax: 100 },
        { desc: "Addon: Reset Token", qty: 2, unit: 100, tax: 20 },
      ],
      notes: "Payment received via bank transfer. Thank you.",
    },
    {
      id: `INV-${y}-${num(2)}`,
      trader: "Olivia Brown",
      email: "olivia@example.com",
      issueDate: isoDaysAgo(22),
      dueDate: isoDaysAgo(8),
      amount: 500,
      tax: 50,
      total: 550,
      status: "sent",
      lineItems: [
        { desc: "1-Step Challenge", qty: 1, unit: 500, tax: 50 },
      ],
    },
    {
      id: `INV-${y}-${num(3)}`,
      trader: "Noah Davis",
      email: "noah@example.com",
      issueDate: isoDaysAgo(36),
      dueDate: isoDaysAgo(22),
      amount: 2400,
      tax: 240,
      total: 2640,
      status: "overdue",
      lineItems: [
        { desc: "2-Step Challenge", qty: 2, unit: 1000, tax: 200 },
        { desc: "Addon: Account Reset", qty: 4, unit: 100, tax: 40 },
      ],
      notes: "Two reminder emails sent. Awaiting trader response.",
    },
    {
      id: `INV-${y}-${num(4)}`,
      trader: "Emma Wilson",
      email: "emma@example.com",
      issueDate: isoDaysAgo(20),
      dueDate: isoDaysAgo(6),
      amount: 1500,
      tax: 150,
      total: 1650,
      status: "paid",
      lineItems: [
        { desc: "2-Step Challenge", qty: 1, unit: 1000, tax: 100 },
        { desc: "Addon: Reset Token", qty: 5, unit: 100, tax: 50 },
      ],
    },
    {
      id: `INV-${y}-${num(5)}`,
      trader: "James Taylor",
      email: "james@example.com",
      issueDate: isoDaysAgo(19),
      dueDate: isoDaysAgo(5),
      amount: 1000,
      tax: 100,
      total: 1100,
      status: "draft",
      lineItems: [
        { desc: "2-Step Challenge", qty: 1, unit: 1000, tax: 100 },
      ],
    },
    {
      id: `INV-${y}-${num(6)}`,
      trader: "Sophia Miller",
      email: "sophia@example.com",
      issueDate: isoDaysAgo(28),
      dueDate: isoDaysAgo(14),
      amount: 3200,
      tax: 320,
      total: 3520,
      status: "paid",
      lineItems: [
        { desc: "2-Step Challenge", qty: 2, unit: 1000, tax: 200 },
        { desc: "Addon: Account Reset", qty: 12, unit: 100, tax: 120 },
      ],
    },
    {
      id: `INV-${y}-${num(7)}`,
      trader: "Mason Anderson",
      email: "mason@example.com",
      issueDate: isoDaysAgo(17),
      dueDate: isoDaysAgo(3),
      amount: 800,
      tax: 80,
      total: 880,
      status: "sent",
      lineItems: [
        { desc: "1-Step Challenge", qty: 1, unit: 500, tax: 50 },
        { desc: "Addon: Reset Token", qty: 3, unit: 100, tax: 30 },
      ],
    },
    {
      id: `INV-${y}-${num(8)}`,
      trader: "Ava Thomas",
      email: "ava@example.com",
      issueDate: isoDaysAgo(91),
      dueDate: isoDaysAgo(77),
      amount: 1800,
      tax: 180,
      total: 1980,
      status: "cancelled",
      lineItems: [
        { desc: "2-Step Challenge", qty: 1, unit: 1000, tax: 100 },
        { desc: "Addon: Account Reset", qty: 8, unit: 100, tax: 80 },
      ],
      notes: "Cancelled at trader request — challenge refunded.",
    },
    {
      id: `INV-${y}-${num(9)}`,
      trader: "Lucas Moore",
      email: "lucas@example.com",
      issueDate: isoDaysAgo(16),
      dueDate: isoDaysAgo(2),
      amount: 1100,
      tax: 110,
      total: 1210,
      status: "overdue",
      lineItems: [
        { desc: "1-Step Challenge", qty: 1, unit: 500, tax: 50 },
        { desc: "Addon: Reset Token", qty: 6, unit: 100, tax: 60 },
      ],
    },
    {
      id: `INV-${y}-${num(10)}`,
      trader: "Isabella Jackson",
      email: "bella@example.com",
      issueDate: isoDaysAgo(15),
      dueDate: isoDaysAgo(1),
      amount: 2200,
      tax: 220,
      total: 2420,
      status: "draft",
      lineItems: [
        { desc: "2-Step Challenge", qty: 1, unit: 1000, tax: 100 },
        { desc: "Addon: Account Reset", qty: 12, unit: 100, tax: 120 },
      ],
    },
  ];
}

const STATUS_TONE: Record<InvoiceStatus, "muted" | "info" | "success" | "danger"> = {
  draft: "muted",
  sent: "info",
  paid: "success",
  overdue: "danger",
  cancelled: "muted",
};

export function invoiceStatusTone(s: InvoiceStatus) {
  return STATUS_TONE[s];
}

/**
 * Look up a single invoice by id (shared with
 * accounting-invoice-detail-page — same pattern as getChangeHistoryEntry).
 *
 * `buildInvoices()` anchors its dates to Date.now(), so this rebuilds the
 * list on each call: ids are year-scoped (INV-YYYY-NNN) and stable, while
 * the issued/due dates always reflect "today" — the same data the list
 * would show when the operator clicked the row.
 */
const INVOICES_SLOT = "accounting-invoices";
const invoicesSchema = z.array(z.any()) as unknown as z.ZodType<Invoice[]>;

export function getInvoice(id: string): Invoice | undefined {
  const persisted = loadDemoState<Invoice[]>(INVOICES_SLOT, invoicesSchema, []);
  const list = persisted.length > 0 ? persisted : buildInvoices();
  return list.find((i) => i.id === id);
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function daysBetween(a: string, b: string): number {
  const d1 = new Date(a).getTime();
  const d2 = new Date(b).getTime();
  if (Number.isNaN(d1) || Number.isNaN(d2)) return 0;
  return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
}

const STATUS_FILTERS: { value: InvoiceStatus | "all"; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "paid", label: "Paid" },
  { value: "overdue", label: "Overdue" },
  { value: "cancelled", label: "Cancelled" },
];

const DATE_RANGES = [
  { value: "all", label: "All time" },
  { value: "30", label: "Last 30 days" },
  { value: "60", label: "Last 60 days" },
  { value: "90", label: "Last 90 days" },
];

/* ---------------------------------------------------------------- */
/* Page                                                             */
/* ---------------------------------------------------------------- */

export function AccountingInvoicesPage() {
  const { runtime, tenant } = usePlatform();
  const term = makeTermResolver(tenant);
  const currency = runtime.tenant?.currency ?? "USD";

  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | "all">("all");
  const [dateRange, setDateRange] = useState<string>("all");
  const { openPanel } = useDetailOverlay();
  const [creating, setCreating] = useState(false);
  const [draftTrader, setDraftTrader] = useState("");
  const [draftEmail, setDraftEmail] = useState("");
  const [draftIssue, setDraftIssue] = useState(new Date().toISOString().slice(0, 10));
  const [draftDue, setDraftDue] = useState(
    new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
  );
  const [draftNotes, setDraftNotes] = useState("");
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);

  const [invoices, setInvoices] = useState<Invoice[]>(() => {
    const saved = loadDemoState<Invoice[]>(INVOICES_SLOT, invoicesSchema, []);
    return saved.length > 0 ? saved : buildInvoices();
  });

  const commitInvoices = (updater: (prev: Invoice[]) => Invoice[]) => {
    setInvoices((prev) => {
      const next = updater(prev);
      saveDemoState(INVOICES_SLOT, next);
      return next;
    });
  };

  // ----- Derived KPIs (deterministic — pure reduce over the array) -----
  const kpis = useMemo(() => {
    const outstanding = invoices
      .filter((i) => i.status === "sent" || i.status === "overdue")
      .reduce((s, i) => s + i.total, 0);
    // "Paid This Month" — only invoices issued in the current calendar month.
    const now = new Date();
    const isThisMonth = (iso: string) => {
      const d = new Date(iso);
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    };
    const paidThisMonth = invoices
      .filter((i) => i.status === "paid" && isThisMonth(i.issueDate))
      .reduce((s, i) => s + i.total, 0);
    const overdue = invoices.filter((i) => i.status === "overdue");
    const avgDaysToPay = (() => {
      const paid = invoices.filter((i) => i.status === "paid");
      if (!paid.length) return 0;
      const total = paid.reduce((s, i) => s + daysBetween(i.issueDate, i.dueDate), 0);
      return Math.round(total / paid.length);
    })();
    return { outstanding, paidThisMonth, overdueCount: overdue.length, avgDaysToPay };
  }, [invoices]);

  // ----- Filtered rows (status + date range + DataTable's own search) -----
  const filtered = useMemo(() => {
    const now = Date.now();
    const rangeMs = dateRange === "all" ? null : Number(dateRange) * 86_400_000;
    return invoices.filter((i) => {
      if (statusFilter !== "all" && i.status !== statusFilter) return false;
      if (rangeMs !== null) {
        const issued = new Date(i.issueDate).getTime();
        if (Number.isNaN(issued) || now - issued > rangeMs) return false;
      }
      return true;
    });
  }, [invoices, statusFilter, dateRange]);

  // ----- Row actions (persisted & audited) -----
  function handleSend(invoice: Invoice) {
    commitInvoices((prev) => {
      const exists = prev.some((i) => i.id === invoice.id);
      return exists
        ? prev.map((i) => (i.id === invoice.id ? { ...i, status: "sent" as const } : i))
        : [{ ...invoice, status: "sent" as const }, ...prev];
    });
    recordAudit({
      action: "Sent invoice",
      entity: "invoice",
      entityId: invoice.id,
      summary: `Sent ${invoice.id} (${formatCurrency(invoice.total, currency)}) to ${invoice.email}.`,
      module: "accounting",
    });
    toast({
      title: "Invoice sent",
      description: `${invoice.id} emailed to ${invoice.email} and marked Sent.`,
    });
  }
  function handleMarkPaid(invoice: Invoice) {
    commitInvoices((prev) =>
      prev.map((i) => (i.id === invoice.id ? { ...i, status: "paid" as const } : i)),
    );
    recordAudit({
      action: "Marked invoice paid",
      entity: "invoice",
      entityId: invoice.id,
      summary: `Marked ${invoice.id} (${formatCurrency(invoice.total, currency)}) paid.`,
      module: "accounting",
    });
    toast({
      title: "Marked as paid",
      description: `${invoice.id} — ${formatCurrency(invoice.total, currency)} recorded as Paid.`,
    });
  }
  function handleDownloadPdf(invoice: Invoice) {
    const body = [
      `INVOICE ${invoice.id}`,
      `Trader: ${invoice.trader} <${invoice.email}>`,
      `Issue Date: ${invoice.issueDate}   Due Date: ${invoice.dueDate}`,
      `Status: ${invoice.status.toUpperCase()}`,
      "",
      ...invoice.lineItems.map((li) => `${li.desc} | qty=${li.qty} | unit=${formatCurrency(li.unit, currency)} | tax=${formatCurrency(li.tax, currency)}`),
      "",
      `Total: ${formatCurrency(invoice.total, currency)}`,
      invoice.notes ? `Notes: ${invoice.notes}` : "",
    ].join("\n");
    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invoice.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: "Invoice downloaded",
      description: `${invoice.id}.txt saved.`,
    });
  }
  function confirmCancel(reason: string) {
    if (!cancelTarget) return;
    commitInvoices((prev) =>
      prev.map((i) =>
        i.id === cancelTarget.id
          ? { ...i, status: "cancelled" as const, notes: `Voided: ${reason}` }
          : i,
      ),
    );
    recordAudit({
      action: "Voided invoice",
      entity: "invoice",
      entityId: cancelTarget.id,
      summary: `Voided ${cancelTarget.id}: ${reason}`,
      severity: "warning",
      module: "accounting",
    });
    toast({
      title: "Invoice cancelled",
      description: `${cancelTarget.id} has been voided — ${reason}`,
      variant: "destructive",
    });
    setCancelTarget(null);
  }

  // ----- Create draft (persisted) -----
  function handleSaveDraft() {
    if (!draftTrader.trim()) {
      toast({
        title: "Trader required",
        description: `Enter the ${term("account").toLowerCase()} name before saving the draft.`,
        variant: "destructive",
      });
      return;
    }
    const created: Invoice = {
      id: `INV-${new Date().getFullYear()}-${String(invoices.length + 101).padStart(3, "0")}`,
      trader: draftTrader.trim(),
      email: draftEmail.trim() || "trader@example.com",
      issueDate: draftIssue,
      dueDate: draftDue,
      amount: 1200,
      tax: 120,
      total: 1320,
      status: "draft",
      lineItems: [
        { desc: "2-Step Challenge", qty: 1, unit: 1000, tax: 100 },
        { desc: "Addon: Reset Token", qty: 2, unit: 100, tax: 20 },
      ],
      notes: draftNotes.trim() || undefined,
    };
    commitInvoices((prev) => [created, ...prev]);
    recordAudit({
      action: "Created invoice draft",
      entity: "invoice",
      entityId: created.id,
      summary: `Created draft invoice ${created.id} for ${created.trader} (${formatCurrency(created.total, currency)}).`,
      module: "accounting",
    });
    toast({
      title: "Draft saved",
      description: `${created.id} for ${created.trader} persisted to ledger.`,
    });
    setCreating(false);
    setDraftTrader("");
    setDraftEmail("");
    setDraftNotes("");
  }

  // ----- Export CSV -----
  function exportInvoices() {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Invoice #", value: (i) => i.id },
        { key: "account", header: term("account"), value: (i) => i.trader },
        { key: "email", header: "Email", value: (i) => i.email },
        { key: "issueDate", header: "Issue Date", value: (i) => i.issueDate },
        { key: "dueDate", header: "Due Date", value: (i) => i.dueDate },
        { key: "amount", header: "Amount", value: (i) => i.amount },
        { key: "tax", header: "Tax", value: (i) => i.tax },
        { key: "total", header: "Total", value: (i) => i.total },
        { key: "status", header: "Status", value: (i) => i.status },
      ],
      `invoices-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  }

  // ----- Columns -----
  const columns: Column<Invoice>[] = [
    {
      key: "id",
      header: "Invoice #",
      cell: (i) => <span className="font-mono text-xs">{i.id}</span>,
      sortValue: (i) => i.id,
    },
    {
      key: "account",
      header: term("account"),
      cell: (i) => (
        <div className="flex flex-col">
          <span className="font-medium text-foreground">{i.trader}</span>
          <span className="text-xs text-muted-foreground">{i.email}</span>
        </div>
      ),
      sortValue: (i) => i.trader,
    },
    {
      key: "issueDate",
      header: "Issue Date",
      cell: (i) => <span className="text-xs text-muted-foreground">{fmtDate(i.issueDate)}</span>,
      sortValue: (i) => i.issueDate,
    },
    {
      key: "dueDate",
      header: "Due Date",
      cell: (i) => {
        const overdue = i.status === "overdue";
        return (
          <span className={`text-xs ${overdue ? "font-medium text-rose-600" : "text-muted-foreground"}`}>
            {fmtDate(i.dueDate)}
          </span>
        );
      },
      sortValue: (i) => i.dueDate,
    },
    {
      key: "amount",
      header: "Amount",
      cell: (i) => <span className="tabular-nums">{formatCurrency(i.amount, currency)}</span>,
      sortValue: (i) => i.amount,
      numeric: true,
    },
    {
      key: "tax",
      header: "Tax",
      cell: (i) => <span className="tabular-nums text-muted-foreground">{formatCurrency(i.tax, currency)}</span>,
      sortValue: (i) => i.tax,
      numeric: true,
    },
    {
      key: "total",
      header: "Total",
      cell: (i) => <span className="tabular-nums font-medium">{formatCurrency(i.total, currency)}</span>,
      sortValue: (i) => i.total,
      numeric: true,
    },
    {
      key: "status",
      header: "Status",
      cell: (i) => (
        <StatusBadge tone={invoiceStatusTone(i.status)} className="capitalize">{i.status}</StatusBadge>
      ),
      sortValue: (i) => i.status,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (i) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            aria-label={`View invoice ${i.id}`}
            onClick={() => openPanel("accounting-invoice-detail", { id: i.id })}
          >
            <Eye className="mr-1 h-3.5 w-3.5" /> View
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            aria-label={`Download ${i.id} as PDF`}
            onClick={() => handleDownloadPdf(i)}
          >
            <Download className="mr-1 h-3.5 w-3.5" /> PDF
          </Button>
          {(i.status === "draft" || i.status === "sent") && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              aria-label={`Send invoice ${i.id}`}
              onClick={() => handleSend(i)}
            >
              <Send className="mr-1 h-3.5 w-3.5" /> Send
            </Button>
          )}
          {i.status !== "paid" && i.status !== "cancelled" && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-emerald-600"
              aria-label={`Mark invoice ${i.id} as paid`}
              onClick={() => handleMarkPaid(i)}
            >
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Paid
            </Button>
          )}
          {i.status !== "cancelled" && i.status !== "paid" && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-rose-600"
              aria-label={`Cancel invoice ${i.id}`}
              onClick={() => setCancelTarget(i)}
            >
              <XCircle className="mr-1 h-3.5 w-3.5" /> Cancel
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Open invoice ${i.id} in a new tab`}
            title="Open in new tab"
            onClick={() => openViewInNewTab("accounting-invoice-detail", { id: i.id })}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
      width: "min-w-[260px]",
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Invoices"
        description={`Generate, send, and track ${term("account").toLowerCase()} invoices.`}
        icon={FileText}
        term={`${plural(term("account"))} · ${invoices.length} total invoices`}
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="mr-1 h-4 w-4" /> Create Invoice
          </Button>
        }
      />
      <PageContent>
        {/* KPI row — §9 every metric carries a deltaLabel for context */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Outstanding"
            value={formatCurrency(kpis.outstanding, currency)}
            icon={Wallet}
            tone="warning"
            deltaLabel={`${invoices.filter((i) => i.status === "sent" || i.status === "overdue").length} unpaid`}
          />
          <MetricCard
            label="Paid This Month"
            value={formatCurrency(kpis.paidThisMonth, currency)}
            icon={CheckCircle2}
            tone="positive"
            deltaLabel={`${invoices.filter((i) => i.status === "paid").length} invoices cleared`}
          />
          <MetricCard
            label="Overdue"
            value={String(kpis.overdueCount)}
            icon={AlertTriangle}
            tone="negative"
            deltaLabel="past their due date"
          />
          <MetricCard
            label="Avg Days to Pay"
            value={`${kpis.avgDaysToPay} days`}
            icon={CalendarClock}
            deltaLabel="target: 15 days"
          />
        </div>

        {/* Filter bar — status + date range + export */}
        <div className="flex flex-col gap-2 rounded-lg border bg-card p-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as InvoiceStatus | "all")}>
              <SelectTrigger size="sm" className="w-[150px]" aria-label="Filter by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_FILTERS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={dateRange} onValueChange={setDateRange}>
              <SelectTrigger size="sm" className="w-[150px]" aria-label="Filter by date range">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DATE_RANGES.map((d) => (
                  <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">
              {filtered.length} of {invoices.length} invoices
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={exportInvoices}>
            <Download className="mr-1 h-4 w-4" /> Export CSV
          </Button>
        </div>

        {/* Invoices DataTable */}
        <DataTable
          columns={columns}
          data={filtered}
          rowKey={(i) => i.id}
          searchableText={(i) => `${i.id} ${i.trader} ${i.email} ${i.status}`}
          searchPlaceholder="Search invoices…"
          pageSize={8}
          onRowClick={(i) => openPanel("accounting-invoice-detail", { id: i.id })}
          emptyTitle="No invoices match"
          emptyDescription="Adjust the status or date filters to see more invoices."
        />
      </PageContent>

      {/* Create Invoice Sheet drawer */}
      <Sheet open={creating} onOpenChange={(o) => !o && setCreating(false)}>
        <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Plus className="h-4 w-4" /> New Invoice
            </SheetTitle>
            <SheetDescription>
              Create a draft invoice. Line items and tax are auto-calculated from the default template.
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-4 px-4 pb-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="inv-trader">{term("account")} name</Label>
                <Input
                  id="inv-trader"
                  value={draftTrader}
                  onChange={(e) => setDraftTrader(e.target.value)}
                  placeholder="e.g. Liam Smith"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-email">Email</Label>
                <Input
                  id="inv-email"
                  type="email"
                  value={draftEmail}
                  onChange={(e) => setDraftEmail(e.target.value)}
                  placeholder="trader@example.com"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="inv-issue">Issue date</Label>
                <Input
                  id="inv-issue"
                  type="date"
                  value={draftIssue}
                  onChange={(e) => setDraftIssue(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-due">Due date</Label>
                <Input
                  id="inv-due"
                  type="date"
                  value={draftDue}
                  onChange={(e) => setDraftDue(e.target.value)}
                />
              </div>
            </div>

            {/* Default template line items (read-only preview) */}
            <div className="rounded-lg border">
              <div className="grid grid-cols-[1fr_60px_90px_80px_90px] gap-2 border-b bg-muted/40 px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                <span>Description</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Unit</span>
                <span className="text-right">Tax</span>
                <span className="text-right">Total</span>
              </div>
              <div className="grid grid-cols-[1fr_60px_90px_80px_90px] gap-2 px-3 py-2 text-sm tabular-nums">
                <span className="truncate text-foreground">2-Step {term("challenge")}</span>
                <span className="text-right">1</span>
                <span className="text-right text-muted-foreground">{formatCurrency(1000, currency)}</span>
                <span className="text-right text-muted-foreground">{formatCurrency(100, currency)}</span>
                <span className="text-right font-medium">{formatCurrency(1100, currency)}</span>
              </div>
              <div className="grid grid-cols-[1fr_60px_90px_80px_90px] gap-2 border-t px-3 py-2 text-sm tabular-nums">
                <span className="truncate text-foreground">Addon: Reset Token</span>
                <span className="text-right">2</span>
                <span className="text-right text-muted-foreground">{formatCurrency(100, currency)}</span>
                <span className="text-right text-muted-foreground">{formatCurrency(20, currency)}</span>
                <span className="text-right font-medium">{formatCurrency(220, currency)}</span>
              </div>
            </div>

            <div className="ml-auto w-full max-w-xs space-y-1.5 text-sm">
              <div className="flex items-center justify-between">
                <LabelWithHelp help="Sum of (Qty × Unit Price) before tax.">Subtotal</LabelWithHelp>
                <span className="tabular-nums">{formatCurrency(1200, currency)}</span>
              </div>
              <div className="flex items-center justify-between">
                <LabelWithHelp help="10% applied to each line item.">Tax</LabelWithHelp>
                <span className="tabular-nums">{formatCurrency(120, currency)}</span>
              </div>
              <Separator />
              <div className="flex items-center justify-between text-base font-semibold">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatCurrency(1320, currency)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inv-notes">Notes</Label>
              <Textarea
                id="inv-notes"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                placeholder="Add payment instructions, reference, or terms…"
                rows={3}
              />
            </div>

            <SheetFooter className="flex-row flex-wrap gap-2 border-t pt-4">
              <Button size="sm" variant="outline" onClick={() => handleDownloadPdf({ ...invoices[0], id: "INV-DRAFT" })}>
                <Download className="mr-1 h-4 w-4" /> Download PDF
              </Button>
              <Button size="sm" variant="outline" disabled={!draftTrader.trim()} onClick={() => {
                handleSend({
                  ...invoices[0],
                  id: `INV-NEW-${Date.now().toString().slice(-4)}`,
                  trader: draftTrader.trim(),
                  email: draftEmail.trim() || "trader@example.com",
                  issueDate: draftIssue,
                  dueDate: draftDue,
                  notes: draftNotes,
                  status: "sent",
                });
                setCreating(false);
                setDraftTrader("");
                setDraftEmail("");
                setDraftNotes("");
              }}>
                <Send className="mr-1 h-4 w-4" /> Send Email
              </Button>
              <Button size="sm" onClick={handleSaveDraft} className="ml-auto">
                <Clock className="mr-1 h-4 w-4" /> Save Draft
              </Button>
            </SheetFooter>
          </div>
        </SheetContent>
      </Sheet>

      {/* Void invoice — shared DestructiveActionDialog (audit finding #11) */}
      <DestructiveActionDialog
        dialogId="void-invoice-list-reason"
        open={!!cancelTarget}
        onOpenChange={(o) => !o && setCancelTarget(null)}
        onConfirm={confirmCancel}
        title={`Void invoice ${cancelTarget?.id ?? ""}?`}
        consequence={`This voids the invoice and releases the owed balance. The ${term("account").toLowerCase()} will be notified, and the invoice cannot be re-activated. Use this only if the charge was raised in error.`}
        reasonLabel="Reason for voiding (required)"
        reasonPlaceholder="e.g. Charge was raised in error — duplicate billing for this period."
        context={
          cancelTarget ? (
            <span className="font-medium text-foreground">
              Balance released: {formatCurrency(cancelTarget.total, currency)}
            </span>
          ) : null
        }
      />
    </Page>
  );
}
