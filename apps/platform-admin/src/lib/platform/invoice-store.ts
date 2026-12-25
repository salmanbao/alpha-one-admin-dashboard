"use client";

/**
 * Invoice entity store — P1-1.
 *
 * One ledger, one invoice generator, one audit stream, honest "(Demo)" labels.
 * Invoices are tenant-scoped and persist under pfaas:platform-admin:invoices.
 * Acceptance test: action → reload → state + audit row + toast agree.
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { readTenants } from "@/lib/platform/tenant-store";
import { readPlans } from "@/lib/platform/plan-catalog-store";

const STORAGE_KEY = "pfaas:platform-admin:invoices";

export interface InvoiceLine {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export type InvoiceDisputeCategory =
  | "overage"
  | "sla-outage"
  | "duplicate-charge"
  | "proration"
  | "other";

export interface InvoiceDisputeRecord {
  id: string;
  category: InvoiceDisputeCategory;
  summary: string;
  openedAt: string;
  openedBy: string;
  dunningPaused: boolean;
  slaCreditApplied: number;
  status: "open" | "resolved";
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionNote?: string;
}

export interface Invoice {
  id: string;
  tenantId: string;
  tenantName: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  status: "draft" | "sent" | "paid" | "past due" | "disputed" | "cancelled";
  currency: string;
  lines: InvoiceLine[];
  subtotal: number;
  tax: number;
  total: number;
  discount?: number;
  notes?: string;
  dispute?: InvoiceDisputeRecord;
}

/** One row of the platform-level invoice ledger. */
export interface PlatformInvoice {
  id: string;
  tenant: string;
  amount: number;
  status: "paid" | "pending" | "past due" | "disputed";
  due: string;
  method: string;
}

/**
 * Legacy rows stored the tenant NAME in `tenantId` ("Alpha Capital"),
 * which silently broke every invoices↔tenants join on rename. Normalize
 * to the real tenant id on read (P0-3); new rows always key on id.
 */
function normalizeTenantKey(i: Invoice): Invoice {
  if (!i || typeof i.tenantId !== "string") return i;
  const roster = readTenants();
  if (roster.some((t) => t.id === i.tenantId)) return i;
  const byName = roster.find((t) => t.name === i.tenantId);
  return byName ? { ...i, tenantId: byName.id } : i;
}

/** Seed fixtures — one tenant gets 2–3 deterministic invoices per cycle. */
const SEED_INVOICES: Invoice[] = [
  {
    id: "inv-1",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    invoiceNumber: "INV-2026-11-001",
    issueDate: "2026-11-01",
    dueDate: "2026-11-15",
    status: "sent",
    currency: "USD",
    lines: [
      { id: "l-1", description: "Starter subscription", quantity: 1, unitPrice: 890, amount: 890 },
      { id: "l-2", description: "API overage (2,400 calls)", quantity: 2400, unitPrice: 0.05, amount: 120 },
    ],
    subtotal: 1010,
    tax: Math.round(1010 * 0.18),
    total: Math.round(1010 * 1.18),
  },
  {
    id: "inv-2",
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    invoiceNumber: "INV-2026-11-002",
    issueDate: "2026-11-01",
    dueDate: "2026-11-10",
    status: "past due",
    currency: "USD",
    lines: [
      { id: "l-3", description: "Growth subscription", quantity: 1, unitPrice: 1900, amount: 1900 },
      { id: "l-4", description: "Storage overage (50 GB)", quantity: 50, unitPrice: 0.5, amount: 25 },
    ],
    subtotal: 1925,
    tax: Math.round(1925 * 0.18),
    total: Math.round(1925 * 1.18),
  },
  {
    id: "inv-3",
    tenantId: "tenant-gamma",
    tenantName: "Gamma Futures",
    invoiceNumber: "INV-2026-11-003",
    issueDate: "2026-11-01",
    dueDate: "2026-11-20",
    status: "past due",
    currency: "USD",
    lines: [
      { id: "l-5", description: "Scale subscription", quantity: 1, unitPrice: 4900, amount: 4900 },
    ],
    subtotal: 4900,
    tax: Math.round(4900 * 0.18),
    total: Math.round(4900 * 1.18),
  },
  {
    id: "inv-4",
    tenantId: "tenant-delta",
    tenantName: "Delta Equities",
    invoiceNumber: "INV-2026-10-001",
    issueDate: "2026-10-01",
    dueDate: "2026-10-15",
    status: "paid",
    currency: "USD",
    lines: [
      { id: "l-6", description: "Enterprise subscription", quantity: 1, unitPrice: 12000, amount: 12000 },
    ],
    subtotal: 12000,
    tax: Math.round(12000 * 0.18),
    total: Math.round(12000 * 1.18),
  },
];

function readSeedList(list: unknown): Invoice[] {
  if (!Array.isArray(list)) return SEED_INVOICES;
  return list
    .filter(
      (i): i is Invoice =>
        !!i &&
        typeof i === "object" &&
        typeof (i as Invoice).id === "string" &&
        typeof (i as Invoice).invoiceNumber === "string",
    )
    .map(normalizeTenantKey);
}

function readRaw(): Invoice[] {
  if (typeof window === "undefined") return SEED_INVOICES;
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY ?? "null") ?? "[]",
    );
    const persisted = readSeedList(stored);
    // Merge seed with persisted: persisted wins when its id matches seed
    const byId = new Map<string, Invoice>();
    for (const s of SEED_INVOICES) byId.set(s.id, { ...s });
    for (const p of persisted) byId.set(p.id, { ...byId.get(p.id) ?? {}, ...p });
    return [...byId.values()];
  } catch {
    return SEED_INVOICES;
  }
}

function writeRaw(next: Invoice[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  notify();
}

const listeners = new Set<() => void>();
let cachedInvoices: Invoice[] | null = null;
function notify() {
  cachedInvoices = null;
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      cachedInvoices = null;
      cb();
    }
  };
  listeners.add(cb);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}
function getSnapshot(): Invoice[] {
  if (!cachedInvoices) cachedInvoices = readRaw();
  return cachedInvoices;
}
function getServerSnapshot(): Invoice[] {
  return SEED_INVOICES;
}

export function readInvoices(): Invoice[] {
  return readRaw();
}

export function getInvoice(id: string): Invoice | undefined {
  return readRaw().find((i) => i.id === id);
}

export function useInvoices(): Invoice[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Create a new invoice for a tenant. */
export function createInvoice(
  tenantId: string,
  overides?: Partial<Invoice>,
  actor = "Platform Operator",
): { title: string; description: string; invoice: Invoice } {
  const invoices = readRaw();
  const tenant = readTenants().find((t) => t.id === tenantId);
  if (!tenant) {
    return {
      title: "Tenant not found",
      description: `Tenant ${tenantId} not found.`,
      invoice: {} as Invoice,
    };
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");

  const existingCount = invoices.filter(
    (i) => i.tenantId === tenantId && i.invoiceNumber.includes(`INV-${year}-${month}`),
  ).length;

  const invoiceNumber = `INV-${year}-${month}-${String(existingCount + 1).padStart(3, "0")}`;

  const matchedPlan = readPlans().find((p) => p.id === tenant.plan);
  const planPrice =
    tenant.priceOverride ??
    matchedPlan?.priceMonthly ??
    (tenant.plan === "enterprise" ? 12000 : tenant.plan === "scale" ? 4900 : tenant.plan === "growth" ? 1900 : 890);

  const newInvoice: Invoice = {
    id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    tenantId,
    tenantName: tenant.name,
    invoiceNumber,
    issueDate: now.toISOString().split("T")[0],
    dueDate: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    status: "draft",
    currency: "USD",
    lines: [
      {
        id: `l-${Date.now()}`,
        description: `${tenant.plan} subscription`,
        quantity: 1,
        unitPrice: planPrice,
        amount: planPrice,
      },
    ],
    subtotal: planPrice,
    tax: Math.round(planPrice * 0.18),
    total: Math.round(planPrice * 1.18),
    notes: undefined,
    ...overides,
  };

  const next = [newInvoice, ...invoices];
  writeRaw(next);
  recordAudit({
    actor,
    action: "billing.invoice_created",
    target: tenantId,
    tenantId,
    severity: "info",
    detail: `Invoice ${invoiceNumber} created for ${tenant.name}: ${newInvoice.currency} ${newInvoice.total.toLocaleString()}.`,
  });

  return {
    title: "Invoice created",
    description: `Invoice ${invoiceNumber} created for ${tenant.name}: ${newInvoice.currency} ${newInvoice.total.toLocaleString()}.`,
    invoice: newInvoice,
  };
}

/** Update an existing invoice status. */
export function updateInvoiceStatus(
  id: string,
  status: Invoice["status"],
  actor = "Platform Operator",
): { title: string; description: string } {
  const invoices = readRaw();
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx < 0) {
    return { title: "Invoice not found", description: "Invoice not found." };
  }
  const next = [...invoices];
  next[idx] = { ...next[idx], status };
  writeRaw(next);
  recordAudit({
    actor,
    action: "billing.invoice_status_updated",
    target: next[idx].tenantId,
    tenantId: next[idx].tenantId,
    severity: "info",
    detail: `Invoice ${next[idx].invoiceNumber} status updated to ${status}.`,
  });
  return {
    title: "Status updated",
    description: `Invoice ${next[idx].invoiceNumber} status set to ${status}.`,
  };
}

/** Record a payment against an invoice. */
export function recordPayment(
  id: string,
  amount: number,
  actor = "Platform Operator",
): { title: string; description: string } {
  const invoices = readRaw();
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx < 0) {
    return { title: "Invoice not found", description: "Invoice not found." };
  }
  const next = [...invoices];
  next[idx] = { ...next[idx], status: "paid" };
  writeRaw(next);
  recordAudit({
    actor,
    action: "billing.invoice_paid",
    target: next[idx].tenantId,
    tenantId: next[idx].tenantId,
    severity: "info",
    detail: `Payment of ${next[idx].currency} ${amount.toLocaleString()} recorded for invoice ${next[idx].invoiceNumber}.`,
  });
  return {
    title: "Payment recorded",
    description: `Payment of ${next[idx].currency} ${amount.toLocaleString()} recorded for invoice ${next[idx].invoiceNumber}.`,
  };
}

/** Cancel an invoice. */
export function cancelInvoice(
  id: string,
  actor = "Platform Operator",
): { title: string; description: string } {
  const invoices = readRaw();
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx < 0) {
    return { title: "Invoice not found", description: "Invoice not found." };
  }
  const next = [...invoices];
  next[idx] = { ...next[idx], status: "cancelled" };
  writeRaw(next);
  recordAudit({
    actor,
    action: "billing.invoice_cancelled",
    target: next[idx].tenantId,
    tenantId: next[idx].tenantId,
    severity: "warning",
    detail: `Invoice ${next[idx].invoiceNumber} cancelled.`,
  });
  return {
    title: "Invoice cancelled",
    description: `Invoice ${next[idx].invoiceNumber} cancelled.`,
  };
}

/** Add a line item to an invoice. */
export function addInvoiceLine(
  id: string,
  line: Omit<InvoiceLine, "id">,
): { title: string; description: string; invoice: Invoice } {
  const invoices = readRaw();
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx < 0) {
    return {
      title: "(Demo)",
      description: "Invoice not found.",
      invoice: {} as Invoice,
    };
  }
  const next = [...invoices];
  const newLine: InvoiceLine = {
    id: `l-${Date.now()}`,
    description: line.description,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    amount: line.amount,
  };
  next[idx] = {
    ...next[idx],
    lines: [...next[idx].lines, newLine],
    subtotal: next[idx].subtotal + newLine.amount,
    tax: Math.round((next[idx].subtotal + newLine.amount) * 0.18),
    total: Math.round((next[idx].subtotal + newLine.amount) * 1.18),
  };
  writeRaw(next);
  recordAudit({
    actor: "Console operator",
    action: "billing.invoice_line_added",
    target: next[idx].tenantId,
    severity: "info",
    detail: `Line added to invoice ${next[idx].invoiceNumber}: ${newLine.description} $${newLine.amount}.`,
  });
  return {
    title: "Line added",
    description: `Line added to invoice ${next[idx].invoiceNumber}: ${newLine.description} $${newLine.amount}.`,
    invoice: next[idx],
  };
}

/** Update editable metadata on an existing invoice. */
export function updateInvoiceDetails(
  id: string,
  patch: Partial<Pick<Invoice, "dueDate" | "currency" | "status" | "notes">>,
): { title: string; description: string; invoice?: Invoice } {
  const invoices = readRaw();
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx < 0) {
    return { title: "Invoice not found", description: "Unable to update invoice." };
  }
  const next = [...invoices];
  next[idx] = { ...next[idx], ...patch };
  writeRaw(next);
  recordAudit({
    actor: "Console operator",
    action: "billing.invoice_updated",
    target: next[idx].tenantId,
    severity: "info",
    detail: `Updated invoice ${next[idx].invoiceNumber} metadata (${Object.keys(patch).join(", ")}).`,
  });
  return {
    title: "Invoice updated",
    description: `Saved changes to invoice ${next[idx].invoiceNumber}.`,
    invoice: next[idx],
  };
}

/** Remove a line item from an invoice and recalculate totals. */
export function removeInvoiceLine(
  id: string,
  lineId: string,
): { title: string; description: string; invoice?: Invoice } {
  const invoices = readRaw();
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx < 0) {
    return { title: "Invoice not found", description: "Unable to remove line." };
  }
  const existing = invoices[idx];
  const removed = existing.lines.find((l) => l.id === lineId);
  if (!removed) {
    return { title: "Line not found", description: "Line item does not exist." };
  }
  const remaining = existing.lines.filter((l) => l.id !== lineId);
  const subtotal = remaining.reduce((sum, l) => sum + l.amount, 0);
  const tax = Math.round(subtotal * 0.18);
  const total = Math.round(subtotal * 1.18);
  const next = [...invoices];
  next[idx] = { ...existing, lines: remaining, subtotal, tax, total };
  writeRaw(next);
  recordAudit({
    actor: "Console operator",
    action: "billing.invoice_line_removed",
    target: existing.tenantId,
    severity: "warning",
    detail: `Removed line "${removed.description}" ($${removed.amount}) from invoice ${existing.invoiceNumber}.`,
  });
  return {
    title: "Line removed",
    description: `Removed "${removed.description}" from invoice ${existing.invoiceNumber}.`,
    invoice: next[idx],
  };
}

/** Log a tenant billing dispute on an invoice and flag status as disputed. */
export function logInvoiceDispute(
  id: string,
  input: {
    category: InvoiceDisputeCategory;
    summary: string;
    actor: string;
    pauseDunning?: boolean;
  },
): { title: string; description: string; invoice?: Invoice } {
  const invoices = readRaw();
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx < 0) {
    return { title: "Invoice not found", description: "Unable to log dispute." };
  }
  const existing = invoices[idx];
  const now = new Date().toISOString();
  const dispute: InvoiceDisputeRecord = {
    id: existing.dispute?.id ?? `DSP-${Date.now().toString(36).toUpperCase().slice(-5)}`,
    category: input.category,
    summary: input.summary.trim(),
    openedAt: existing.dispute?.openedAt ?? now,
    openedBy: input.actor,
    dunningPaused: input.pauseDunning ?? existing.dispute?.dunningPaused ?? false,
    slaCreditApplied: existing.dispute?.slaCreditApplied ?? 0,
    status: "open",
  };
  const next = [...invoices];
  next[idx] = {
    ...existing,
    status: "disputed",
    dispute,
    notes: existing.notes
      ? `${existing.notes}\nDispute ${dispute.id}: ${dispute.summary}`
      : `Dispute ${dispute.id}: ${dispute.summary}`,
  };
  writeRaw(next);
  recordAudit({
    actor: input.actor,
    action: "billing.invoice_dispute_logged",
    target: existing.tenantId,
    severity: "warning",
    detail: `Logged billing dispute ${dispute.id} (${input.category}) on ${existing.invoiceNumber}: ${dispute.summary}`,
  });
  return {
    title: `Dispute ${dispute.id} logged`,
    description: `Invoice ${existing.invoiceNumber} marked disputed and queued for resolution.`,
    invoice: next[idx],
  };
}

/** Apply a partial SLA credit line item to an invoice and recalculate totals. */
export function applyInvoiceSlaCredit(
  id: string,
  input: {
    amount: number;
    reason: string;
    actor: string;
  },
): { title: string; description: string; invoice?: Invoice } {
  const invoices = readRaw();
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx < 0) {
    return { title: "Invoice not found", description: "Unable to issue SLA credit." };
  }
  const existing = invoices[idx];
  if (existing.subtotal <= 0) {
    return { title: "No balance to credit", description: `Invoice ${existing.invoiceNumber} has $0 subtotal.` };
  }
  const credit = Math.max(0.01, Math.min(Number(input.amount.toFixed(2)), existing.subtotal));
  const creditLine: InvoiceLine = {
    id: `l-sla-${Date.now().toString(36)}`,
    description: `SLA Credit — ${input.reason.trim()}`,
    quantity: 1,
    unitPrice: -credit,
    amount: -credit,
  };
  const nextLines = [...existing.lines, creditLine];
  const nextSubtotal = Math.max(0, nextLines.reduce((sum, l) => sum + l.amount, 0));
  const nextTax = Math.round(nextSubtotal * 0.18);
  const nextTotal = Math.round(nextSubtotal * 1.18);
  const nextDispute: InvoiceDisputeRecord | undefined = existing.dispute
    ? {
        ...existing.dispute,
        slaCreditApplied: (existing.dispute.slaCreditApplied ?? 0) + credit,
      }
    : undefined;
  const next = [...invoices];
  next[idx] = {
    ...existing,
    lines: nextLines,
    subtotal: nextSubtotal,
    tax: nextTax,
    total: nextTotal,
    discount: (existing.discount ?? 0) + credit,
    dispute: nextDispute,
  };
  writeRaw(next);
  recordAudit({
    actor: input.actor,
    action: "billing.sla_credit_issued",
    target: existing.tenantId,
    severity: "info",
    detail: `Issued $${credit} SLA credit on invoice ${existing.invoiceNumber}: ${input.reason.trim()}. New total: $${nextTotal}.`,
  });
  return {
    title: `SLA credit applied (-$${credit})`,
    description: `Invoice ${existing.invoiceNumber} updated to $${nextTotal.toLocaleString()}.`,
    invoice: next[idx],
  };
}

/** Resolve an open dispute and mark the invoice settled (paid). */
export function settleDisputedInvoice(
  id: string,
  input: {
    resolutionNote: string;
    actor: string;
  },
): { title: string; description: string; invoice?: Invoice } {
  const invoices = readRaw();
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx < 0) {
    return { title: "Invoice not found", description: "Unable to settle invoice." };
  }
  const existing = invoices[idx];
  const now = new Date().toISOString();
  const nextDispute: InvoiceDisputeRecord | undefined = existing.dispute
    ? {
        ...existing.dispute,
        dunningPaused: false,
        status: "resolved",
        resolvedAt: now,
        resolvedBy: input.actor,
        resolutionNote: input.resolutionNote.trim(),
      }
    : undefined;
  const next = [...invoices];
  next[idx] = {
    ...existing,
    status: "paid",
    dispute: nextDispute,
    notes: existing.notes
      ? `${existing.notes}\nSettled (${now.slice(0, 10)}): ${input.resolutionNote.trim()}`
      : `Settled (${now.slice(0, 10)}): ${input.resolutionNote.trim()}`,
  };
  writeRaw(next);
  recordAudit({
    actor: input.actor,
    action: "billing.invoice_dispute_settled",
    target: existing.tenantId,
    severity: "info",
    detail: `Settled invoice ${existing.invoiceNumber} ($${existing.total}) after dispute resolution: ${input.resolutionNote.trim()}`,
  });
  return {
    title: "Invoice settled",
    description: `Invoice ${existing.invoiceNumber} marked paid and billing dispute closed.`,
    invoice: next[idx],
  };
}