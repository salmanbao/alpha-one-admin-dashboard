"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
} from "@/components/platform/drawer-parts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency, StatusBadge } from "@/components/platform/status";
import {
  applyInvoiceSlaCredit,
  logInvoiceDispute,
  settleDisputedInvoice,
  useInvoices,
  type InvoiceDisputeCategory,
} from "@/lib/platform/invoice-store";
import {
  pauseDunningForInvoice,
  settleDunningForInvoice,
  useDunningRecords,
} from "@/lib/platform/dunning-store";
import { useSlaCreditRows } from "@/lib/platform/sla-credits-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  PauseCircle,
  Scale,
  ShieldCheck,
} from "lucide-react";

const DISPUTE_CATEGORIES: Array<{ value: InvoiceDisputeCategory; label: string }> = [
  { value: "sla-outage", label: "Provider SLA Outage Credit" },
  { value: "overage", label: "API / Storage Overage Dispute" },
  { value: "proration", label: "Mid-Cycle Plan Proration Discrepancy" },
  { value: "duplicate-charge", label: "Duplicate Billing Line Item" },
  { value: "other", label: "Other Commercial Dispute" },
];

export interface DunningDisputeDrawerProps {
  invoiceId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  readOnly?: boolean;
}

export function DunningDisputeDrawer({
  invoiceId,
  open,
  onOpenChange,
  readOnly = false,
}: DunningDisputeDrawerProps) {
  const { user } = usePlatform();
  const invoices = useInvoices();
  const dunningRecords = useDunningRecords();

  const invoice = useMemo(
    () => (invoiceId ? invoices.find((i) => i.id === invoiceId) ?? null : null),
    [invoiceId, invoices],
  );
  const dunning = useMemo(() => {
    if (!invoice) return undefined;
    return (
      dunningRecords.find(
        (d) => d.invoiceId === invoice.id || d.invoiceNumber === invoice.invoiceNumber,
      ) ?? dunningRecords.find((d) => d.tenantId === invoice.tenantId)
    );
  }, [dunningRecords, invoice]);

  const tenantSlaCredits = useSlaCreditRows(invoice?.tenantId ?? "__none__");
  const availableSlaTotal = useMemo(
    () => tenantSlaCredits.reduce((sum, row) => sum + row.amount, 0),
    [tenantSlaCredits],
  );

  const [category, setCategory] = useState<InvoiceDisputeCategory>("sla-outage");
  const [disputeSummary, setDisputeSummary] = useState("");
  const [pauseReason, setPauseReason] = useState("Billing dispute under finance review");
  const [creditAmount, setCreditAmount] = useState("250");
  const [creditReason, setCreditReason] = useState("Provider downtime SLA credit offset");
  const [settlementNote, setSettlementNote] = useState(
    "Dispute reconciled with partial SLA credit; balance settled via wire/card.",
  );

  // Reset form state whenever the selected invoice changes to avoid cross-invoice leaks.
  useEffect(() => {
    setCategory("sla-outage");
    setDisputeSummary("");
    setPauseReason("Billing dispute under finance review");
    setCreditAmount("250");
    setCreditReason("Provider downtime SLA credit offset");
    setSettlementNote("Dispute reconciled with partial SLA credit; balance settled via wire/card.");
  }, [invoiceId]);

  if (!invoice) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent size="lg">
          <SheetHeader>
            <SheetTitle>Dunning &amp; Invoice Dispute Resolution</SheetTitle>
            <SheetDescription>Select an invoice to inspect dunning holds, SLA credits, and settlement controls.</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex items-center justify-center py-12 text-center text-xs text-muted-foreground">
            No invoice is currently selected.
          </SheetBody>
          <SheetFooter>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    );
  }

  const isSettled = invoice.status === "paid" || invoice.status === "cancelled";
  const isDunningPaused = Boolean(dunning?.dunningPaused || invoice.dispute?.dunningPaused);
  const hasDispute = Boolean(invoice.dispute);
  const appliedCredit = invoice.dispute?.slaCreditApplied ?? invoice.discount ?? 0;

  const handleLogDispute = () => {
    if (disputeSummary.trim().length < 8) return;
    const res = logInvoiceDispute(invoice.id, {
      category,
      summary: disputeSummary,
      actor: user.name,
      pauseDunning: isDunningPaused,
    });
    toast({ title: res.title, description: res.description });
    setDisputeSummary("");
  };

  const handlePauseDunning = () => {
    const res = pauseDunningForInvoice({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      tenantId: invoice.tenantId,
      tenantName: invoice.tenantName,
      amount: invoice.total,
      reason: pauseReason.trim() || "Paused during billing dispute review",
      actor: user.name,
    });
    toast({ title: res.title, description: res.description });
  };

  const handleIssueSlaCredit = () => {
    const parsed = Number(creditAmount);
    if (!Number.isFinite(parsed) || parsed <= 0 || creditReason.trim().length < 4) return;
    const res = applyInvoiceSlaCredit(invoice.id, {
      amount: parsed,
      reason: creditReason,
      actor: user.name,
    });
    toast({ title: res.title, description: res.description });
  };

  const handleSettle = () => {
    const res = settleDisputedInvoice(invoice.id, {
      resolutionNote: settlementNote.trim() || "Settled via billing resolution desk",
      actor: user.name,
    });
    settleDunningForInvoice(invoice.id, invoice.invoiceNumber, user.name);
    toast({ title: res.title, description: res.description });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="lg">
        <SheetHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Scale className="h-4 w-4 text-primary" />
            <SheetTitle className="text-base">
              Dunning &amp; Invoice Dispute Desk
            </SheetTitle>
            <DrawerCopyButton
              value={invoice.invoiceNumber}
              label="Copy Inv #"
              toastTitle="Invoice number copied"
              variant="ghost"
              className="h-6 px-1.5 text-[10px]"
            />
          </div>
          <SheetDescription>
            Log tenant billing disputes, pause automated dunning suspension, apply partial SLA
            credits, and settle invoices with full audit logging.
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-4 text-xs">
          {readOnly ? (
            <DrawerReadOnlyNotice message="Read-only mode active — logging disputes, pausing dunning, issuing SLA credits, and settling invoices are disabled." />
          ) : null}
          {/* Invoice & Dunning Snapshot */}
          <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-sm font-semibold">{invoice.invoiceNumber}</p>
                <p className="text-muted-foreground">{invoice.tenantName}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusBadge
                  tone={
                    invoice.status === "paid"
                      ? "success"
                      : invoice.status === "disputed"
                        ? "info"
                        : invoice.status === "past due"
                          ? "danger"
                          : "warning"
                  }
                >
                  {invoice.status}
                </StatusBadge>
                {isDunningPaused && (
                  <Badge variant="outline" className="border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px]">
                    Dunning Paused
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 border-t pt-2">
              <div>
                <p className="text-[10px] text-muted-foreground">Current Total</p>
                <p className="font-mono font-semibold tabular-nums">
                  {formatCurrency(invoice.total, invoice.currency)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">SLA Credit Issued</p>
                <p className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {appliedCredit > 0 ? `-${formatCurrency(appliedCredit, invoice.currency)}` : "$0"}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Dunning Stage</p>
                <p className="font-medium capitalize">
                  {dunning ? (dunning.dunningPaused ? `${dunning.status} (paused)` : dunning.status) : "Normal"}
                </p>
              </div>
            </div>
          </div>

          {/* 4-Step Resolution Progress */}
          <div className="grid grid-cols-4 gap-1.5 text-[10px]">
            {[
              { label: "1. Dispute", done: hasDispute },
              { label: "2. Pause Hold", done: isDunningPaused || isSettled },
              { label: "3. SLA Credit", done: appliedCredit > 0 },
              { label: "4. Settled", done: invoice.status === "paid" },
            ].map((step) => (
              <div
                key={step.label}
                className={`rounded-md border px-2 py-1.5 text-center font-medium ${
                  step.done
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-border bg-card text-muted-foreground"
                }`}
              >
                {step.label}
              </div>
            ))}
          </div>

          {/* Active Dispute Summary */}
          {invoice.dispute && (
            <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sky-900 dark:text-sky-200">
                  Dispute {invoice.dispute.id} · {invoice.dispute.category}
                </span>
                <StatusBadge tone={invoice.dispute.status === "resolved" ? "success" : "info"}>
                  {invoice.dispute.status}
                </StatusBadge>
              </div>
              <p className="text-muted-foreground">{invoice.dispute.summary}</p>
              {invoice.dispute.resolutionNote && (
                <p className="pt-1 text-emerald-700 dark:text-emerald-400">
                  Resolution: {invoice.dispute.resolutionNote}
                </p>
              )}
            </div>
          )}

          {!isSettled && (
            <>
              {/* Step 1: Log Billing Dispute */}
              <div className="space-y-2 rounded-lg border p-3">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  1. Log Tenant Billing Dispute
                </p>
                <div className="space-y-1.5">
                  <Label className="text-[11px]">Dispute Category</Label>
                  <Select
                    value={category}
                    onValueChange={(v) => setCategory(v as InvoiceDisputeCategory)}
                    disabled={readOnly}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DISPUTE_CATEGORIES.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dispute-summary" className="text-[11px]">
                    Tenant Dispute Claim &amp; Reference
                  </Label>
                  <Textarea
                    id="dispute-summary"
                    rows={2}
                    value={disputeSummary}
                    onChange={(e) => setDisputeSummary(e.target.value)}
                    placeholder="e.g. Tenant reported LD4 bridge outage on Nov 9 and requests $250 SLA offset before paying INV-2026-11-002…"
                    className="text-xs"
                    disabled={readOnly}
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full h-8 text-xs"
                  disabled={readOnly || disputeSummary.trim().length < 8}
                  onClick={handleLogDispute}
                >
                  Log Dispute on Invoice
                </Button>
              </div>

              {/* Step 2: Pause Automated Dunning Suspension */}
              <div className="space-y-2 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold flex items-center gap-1.5">
                    <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                    2. Pause Automated Dunning Suspension
                  </p>
                  {isDunningPaused && (
                    <Badge variant="secondary" className="text-[10px]">
                      Active Hold
                    </Badge>
                  )}
                </div>
                <Input
                  value={pauseReason}
                  onChange={(e) => setPauseReason(e.target.value)}
                  placeholder="Reason for pausing automated dunning…"
                  className="h-8 text-xs"
                  disabled={readOnly || isDunningPaused}
                />
                <Button
                  type="button"
                  size="sm"
                  variant={isDunningPaused ? "secondary" : "outline"}
                  className="w-full h-8 text-xs"
                  disabled={readOnly || isDunningPaused}
                  onClick={handlePauseDunning}
                >
                  {isDunningPaused
                    ? "Automated Suspension Paused"
                    : "Pause Auto-Suspension During Dispute"}
                </Button>
              </div>

              {/* Step 3: Issue Partial SLA Credit */}
              <div className="space-y-2 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    3. Issue Partial SLA Credit
                  </p>
                  <Badge variant="outline" className="text-[10px] tabular-nums">
                    Qualifying SLA Pool: {formatCurrency(availableSlaTotal, invoice.currency)}
                  </Badge>
                </div>
                {availableSlaTotal > 0 && (
                  <div className="flex items-center justify-between rounded bg-muted/40 px-2.5 py-1.5 text-[11px]">
                    <span className="text-muted-foreground">
                      {tenantSlaCredits.length} qualifying incident credit(s) on file for {invoice.tenantName}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px]"
                      disabled={readOnly}
                      onClick={() => setCreditAmount(String(availableSlaTotal))}
                    >
                      Use ${availableSlaTotal}
                    </Button>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="sla-credit-amount" className="text-[11px]">
                      Credit (USD)
                    </Label>
                    <Input
                      id="sla-credit-amount"
                      type="number"
                      min={1}
                      max={Math.max(1, invoice.subtotal)}
                      value={creditAmount}
                      onChange={(e) => setCreditAmount(e.target.value)}
                      className="h-8 text-xs tabular-nums"
                      disabled={readOnly}
                    />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <Label htmlFor="sla-credit-reason" className="text-[11px]">
                      Credit Line Description
                    </Label>
                    <Input
                      id="sla-credit-reason"
                      value={creditReason}
                      onChange={(e) => setCreditReason(e.target.value)}
                      className="h-8 text-xs"
                      disabled={readOnly}
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full h-8 text-xs"
                  disabled={readOnly || !Number(creditAmount) || Number(creditAmount) <= 0 || creditReason.trim().length < 4}
                  onClick={handleIssueSlaCredit}
                >
                  Apply Partial SLA Credit (-${Math.max(0, Math.round(Number(creditAmount) || 0))})
                </Button>
              </div>

              <Separator />

              {/* Step 4: Mark Invoice Settled */}
              <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                <p className="font-semibold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
                  <CreditCard className="h-3.5 w-3.5" />
                  4. Resolve Dispute &amp; Mark Invoice Settled
                </p>
                <Textarea
                  rows={2}
                  value={settlementNote}
                  onChange={(e) => setSettlementNote(e.target.value)}
                  placeholder="Settlement confirmation note…"
                  className="text-xs bg-background"
                  disabled={readOnly}
                />
              </div>
            </>
          )}

          {isSettled && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Invoice {invoice.status === "paid" ? "Settled" : "Cancelled"}</p>
                <p className="text-[11px] opacity-90">
                  Dunning enforcement is cleared and all adjustments are recorded in the platform audit log.
                </p>
              </div>
            </div>
          )}
        </SheetBody>

        <SheetFooter className="sm:justify-between">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {!isSettled && !readOnly ? (
            <Button
              type="button"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={handleSettle}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark Invoice Settled ({formatCurrency(invoice.total, invoice.currency)})
            </Button>
          ) : null}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
