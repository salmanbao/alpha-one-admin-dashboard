"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { DunningDisputeDrawer } from "@/components/platform/dunning-dispute-drawer";
import {
  useInvoices,
  recordPayment,
  cancelInvoice,
  addInvoiceLine,
  updateInvoiceDetails,
  removeInvoiceLine,
  type Invoice,
  type InvoiceLine,
} from "@/lib/platform/invoice-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { ArrowLeft, FileText, Clock, X, Plus, Trash2, Pencil, Scale } from "lucide-react";

interface InvoiceLineForm {
  description: string;
  quantity: number;
  unitPrice: number;
}

export function InvoiceDetailPage({
  params,
}: {
  params?: Record<string, string>;
}) {
  const invoiceId = params?.invoiceId ?? params?.id;
  const invoices = useInvoices();
  const invoice = useMemo(
    () => (invoiceId ? invoices.find((i) => i.id === invoiceId) : undefined),
    [invoiceId, invoices],
  );

  const [form, setForm] = useState<InvoiceLineForm>({
    description: "",
    quantity: 1,
    unitPrice: 0,
  });
  const [addLineOpen, setAddLineOpen] = useState(false);
  const [editMetaOpen, setEditMetaOpen] = useState(false);
  const [editDueDate, setEditDueDate] = useState("");
  const [editCurrency, setEditCurrency] = useState("USD");
  const [editStatus, setEditStatus] = useState<Invoice["status"]>("draft");
  const [editNotes, setEditNotes] = useState("");
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [removingLine, setRemovingLine] = useState<InvoiceLine | null>(null);
  const [disputeDrawerOpen, setDisputeDrawerOpen] = useState(false);

  const tenants = useTenants();
  const tenant = useMemo(() => {
    if (!invoice) return undefined;
    return tenants.find((t) => t.id === invoice.tenantId);
  }, [invoice, tenants]);

  const { user, navigate } = usePlatform();
  const auditedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!invoice || auditedForRef.current === invoice.id) return;
    auditedForRef.current = invoice.id;
    recordAudit({
      actor: user.name,
      action: "billing.invoice_opened",
      target: invoice.id,
      severity: "info",
      detail: `Opened invoice ${invoice.id} (${invoice.status}) from platform billing`,
    });
  }, [invoice, user.name]);

  if (!invoice) {
    return (
      <Page>
        <PageHeader
          title="Invoice Detail"
          description="Select an invoice record to review line items, tax breakdown, and settlement controls."
          icon={FileText}
          actions={
            <Button size="sm" variant="outline" onClick={() => navigate("platform-billing")}>
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to Billing
            </Button>
          }
        />
        <PageContent>
          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Available Invoices ({invoices.length})</span>
            </CardHeader>
            <CardContent className="space-y-2">
              {invoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => navigate("invoice-detail", { id: inv.id })}
                  className="flex w-full items-center justify-between gap-3 rounded-md border bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold">{inv.invoiceNumber}</span>
                      <Badge variant="outline" className="text-[10px]">{inv.tenantName}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                      Issued {inv.issueDate} · Due {inv.dueDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(inv.total, inv.currency)}
                    </span>
                    <StatusBadge tone={inv.status === "paid" ? "success" : inv.status === "past due" || inv.status === "disputed" ? "danger" : inv.status === "sent" ? "info" : "muted"}>
                      {inv.status}
                    </StatusBadge>
                  </div>
                </button>
              ))}
            </CardContent>
          </Card>
        </PageContent>
      </Page>
    );
  }

  const lines = invoice.lines;
  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const tax = Math.round(subtotal * 0.18);
  const total = Math.round(subtotal * 1.18);

  const openEditMeta = () => {
    setEditDueDate(invoice.dueDate);
    setEditCurrency(invoice.currency);
    setEditStatus(invoice.status);
    setEditNotes(invoice.notes ?? "");
    setEditMetaOpen(true);
  };

  const columns: Column<InvoiceLine>[] = [
    { key: "description", header: "Description", cell: (l) => <span className="font-medium">{l.description}</span>, sortValue: (l) => l.description },
    { key: "quantity", header: "Qty", cell: (l) => <span className="text-right tabular-nums">{l.quantity}</span>, sortValue: (l) => l.quantity, numeric: true },
    { key: "unitPrice", header: "Unit Price", cell: (l) => <span className="tabular-nums text-right">{formatCurrency(l.unitPrice, invoice.currency)}</span>, sortValue: (l) => l.unitPrice, numeric: true },
    { key: "amount", header: "Amount", cell: (l) => <span className="tabular-nums font-bold text-right">{formatCurrency(l.amount, invoice.currency)}</span>, sortValue: (l) => l.amount, numeric: true },
    {
      key: "actions",
      header: "",
      cell: (l) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs text-destructive hover:text-destructive"
          onClick={(e) => {
            e.stopPropagation();
            setRemovingLine(l);
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title={`Invoice #${invoice.invoiceNumber}`}
        description={tenant?.name ? `Tenant: ${tenant.name}` : `Tenant: ${invoice.tenantName}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("platform-billing")}>
              <ArrowLeft className="mr-1 h-3 w-3" /> Billing
            </Button>
            <Button size="sm" variant="outline" onClick={openEditMeta}>
              <Pencil className="mr-1 h-3 w-3" /> Edit
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDisputeDrawerOpen(true)}>
              <Scale className="mr-1 h-3 w-3" /> Dispute &amp; Dunning
            </Button>
            {invoice.status !== "cancelled" && (
              <Button size="sm" variant="destructive" onClick={() => setCancelConfirmOpen(true)}>
                <X className="mr-1 h-3 w-3" /> Cancel Invoice
              </Button>
            )}
          </div>
        }
      />
      <PageContent>
        <Card className="mb-4">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <span className="text-sm font-medium">Invoice Details</span>
            <StatusBadge tone={invoice.status === "paid" ? "success" : invoice.status === "past due" || invoice.status === "disputed" ? "danger" : invoice.status === "cancelled" ? "muted" : "info"}>
              {invoice.status}
            </StatusBadge>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <Label htmlFor="invoice-number">Invoice #</Label>
              <Input
                id="invoice-number"
                value={invoice.invoiceNumber}
                readOnly
                className="bg-transparent border-0 text-muted-foreground"
              />
            </div>
            <div>
              <Label htmlFor="issue-date">Issue Date</Label>
              <Input
                id="issue-date"
                value={invoice.issueDate}
                readOnly
                className="bg-transparent border-0 text-muted-foreground"
              />
            </div>
            <div>
              <Label htmlFor="due-date">Due Date</Label>
              <Input
                id="due-date"
                value={invoice.dueDate}
                readOnly
                className="bg-transparent border-0 text-muted-foreground"
              />
            </div>
            <div>
              <Label htmlFor="currency">Currency</Label>
              <Input
                id="currency"
                value={invoice.currency}
                readOnly
                className="bg-transparent border-0 text-muted-foreground"
              />
            </div>
            {invoice.notes && (
              <div className="col-span-2 rounded-md border bg-muted/30 p-3">
                <Label className="text-xs text-muted-foreground">Notes</Label>
                <p className="mt-1 text-xs">{invoice.notes}</p>
              </div>
            )}
            <div className="col-span-2 flex justify-between border-t pt-3">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="font-semibold tabular-nums">{formatCurrency(subtotal, invoice.currency)}</span>
            </div>
            <div className="col-span-2 flex justify-between">
              <span className="text-muted-foreground">Tax (18%)</span>
              <span className="text-muted-foreground tabular-nums">{formatCurrency(tax, invoice.currency)}</span>
            </div>
            <div className="col-span-2 flex justify-between border-t border-b py-3">
              <span className="font-semibold">Total</span>
              <span className="font-bold text-foreground tabular-nums">{formatCurrency(total, invoice.currency)}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <span className="text-sm font-medium">Line Items</span>
            <Button size="sm" variant="outline" onClick={() => setAddLineOpen(true)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add Line
            </Button>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={lines}
              rowKey={(l) => l.id}
              searchPlaceholder="Search lines…"
              emptyTitle="No line items"
              emptyDescription="Lines appear here after adding."
            />
          </CardContent>
        </Card>

        {/* Action toolbar */}
        <div className="mt-6 flex gap-3">
          <Button
            onClick={() => {
              setPaymentAmount(total);
              setShowPaymentDialog(true);
            }}
            variant="outline"
          >
            <Clock className="mr-1 h-3 w-3" /> Record Payment
          </Button>
          <Button
            onClick={() => setAddLineOpen(true)}
            variant="outline"
          >
            <Plus className="mr-1 h-3 w-3" /> Add Line
          </Button>
        </div>

        {/* Edit Metadata Dialog */}
        <Dialog open={editMetaOpen} onOpenChange={setEditMetaOpen}>
          <DialogContent className="sm:max-w-md">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const res = updateInvoiceDetails(invoice.id, {
                  dueDate: editDueDate,
                  currency: editCurrency,
                  status: editStatus,
                  notes: editNotes.trim() || undefined,
                });
                toast({ title: res.title, description: res.description });
                setEditMetaOpen(false);
              }}
            >
              <DialogHeader>
                <DialogTitle>Edit Invoice #{invoice.invoiceNumber}</DialogTitle>
                <DialogDescription>
                  Update billing metadata, status, or operator notes.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-4">
                <div>
                  <Label htmlFor="edit-due-date">Due Date</Label>
                  <Input
                    id="edit-due-date"
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Currency</Label>
                    <Select value={editCurrency} onValueChange={setEditCurrency}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="USD">USD</SelectItem>
                        <SelectItem value="EUR">EUR</SelectItem>
                        <SelectItem value="GBP">GBP</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Status</Label>
                    <Select value={editStatus} onValueChange={(v) => setEditStatus(v as Invoice["status"])}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="draft">draft</SelectItem>
                        <SelectItem value="sent">sent</SelectItem>
                        <SelectItem value="paid">paid</SelectItem>
                        <SelectItem value="past due">past due</SelectItem>
                        <SelectItem value="disputed">disputed</SelectItem>
                        <SelectItem value="cancelled">cancelled</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="edit-notes">Invoice Notes</Label>
                  <Textarea
                    id="edit-notes"
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Optional PO number, wire instructions, or adjustment memo…"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditMetaOpen(false)}>Cancel</Button>
                <Button type="submit">Save Changes</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Payment Dialog */}
        <Dialog open={showPaymentDialog} onOpenChange={setShowPaymentDialog}>
          <DialogContent className="p-6">
            <DialogHeader>
              <DialogTitle>Record Payment</DialogTitle>
              <DialogDescription>
                Apply a payment against invoice {invoice.invoiceNumber}
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 space-y-1.5">
              <Label>Amount ({invoice.currency})</Label>
              <Input
                type="number"
                min={1}
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(Number(e.target.value) || 0)}
                className="w-full"
              />
            </div>
            <DialogFooter className="justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowPaymentDialog(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={paymentAmount <= 0}
                onClick={() => {
                  const result = recordPayment(invoice.id, paymentAmount);
                  toast({ title: result.title, description: result.description });
                  setPaymentAmount(0);
                  setShowPaymentDialog(false);
                }}
              >
                Record Payment
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add Line Dialog */}
        <Dialog open={addLineOpen} onOpenChange={setAddLineOpen}>
          <DialogContent className="p-6">
            <DialogHeader>
              <DialogTitle>Add Line Item</DialogTitle>
              <DialogDescription>Add a new line item to invoice {invoice.invoiceNumber}</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-4 mt-4">
              <div className="col-span-2">
                <Label>Description</Label>
                <Input
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="e.g. Dedicated bridge overage"
                  className="w-full"
                />
              </div>
              <div>
                <Label>Quantity</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.quantity}
                  onChange={(e) =>
                    setForm({ ...form, quantity: Number(e.target.value) || 1 })
                  }
                  className="w-full"
                />
              </div>
              <div>
                <Label>Unit Price</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.unitPrice}
                  onChange={(e) =>
                    setForm({ ...form, unitPrice: Number(e.target.value) || 0 })
                  }
                  className="w-full"
                />
              </div>
            </div>
            <DialogFooter className="justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddLineOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!form.description.trim()}
                onClick={() => {
                  const result = addInvoiceLine(invoice.id, {
                    description: form.description.trim(),
                    quantity: form.quantity,
                    unitPrice: form.unitPrice,
                    amount: form.quantity * form.unitPrice,
                  });
                  toast({ title: result.title, description: result.description });
                  setForm({ description: "", quantity: 1, unitPrice: 0 });
                  setAddLineOpen(false);
                }}
              >
                Add Line
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Cancel Invoice Confirmation */}
        <AlertDialog open={cancelConfirmOpen} onOpenChange={setCancelConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancel Invoice #{invoice.invoiceNumber}?</AlertDialogTitle>
              <AlertDialogDescription>
                Marks this invoice cancelled in the billing ledger and writes an audit entry. This affects tenant billing reconciliation for {invoice.tenantName}.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep Invoice</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  const result = cancelInvoice(invoice.id);
                  toast({ title: result.title, description: result.description });
                  setCancelConfirmOpen(false);
                }}
              >
                Cancel Invoice
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Remove Line Confirmation */}
        <AlertDialog open={removingLine !== null} onOpenChange={(o) => !o && setRemovingLine(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove Line Item?</AlertDialogTitle>
              <AlertDialogDescription>
                Removes &ldquo;{removingLine?.description}&rdquo; ({formatCurrency(removingLine?.amount ?? 0, invoice.currency)}) from invoice {invoice.invoiceNumber} and recalculates tax and total.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (!removingLine) return;
                  const result = removeInvoiceLine(invoice.id, removingLine.id);
                  toast({ title: result.title, description: result.description });
                  setRemovingLine(null);
                }}
              >
                Remove Line
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <DunningDisputeDrawer
          invoiceId={invoice.id}
          open={disputeDrawerOpen}
          onOpenChange={setDisputeDrawerOpen}
        />
      </PageContent>
    </Page>
  );
}