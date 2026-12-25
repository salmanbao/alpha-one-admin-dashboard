"use client";

/**
 * Payout entity store — P0-1 (R10).
 *
 * Platform-side persistent payout store with mutation API and async seam.
 * Mirrors the invoice-store pattern: one store, audited mutations, demo persistence.
 * Payouts are tenant-scoped and persist under pfaas:platform-admin:payouts.
 * Acceptance test: action → reload → state + audit row + toast agree.
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { writeLedgerEntry } from "@/lib/platform/payout-ledger";
import { payouts as seedPayouts, type Payout } from "@/lib/platform/mock-data";
import { readTenants } from "@/lib/platform/tenant-store";

const STORAGE_KEY = "pfaas:platform-admin:payouts";

/** Extended payout status for platform operations (R10: PW-01, PW-03, PW-09) */
export type PlatformPayoutStatus =
  | "pending"
  | "approved"
  | "processing"
  | "paid"
  | "rejected"
  | "failed"
  | "cancelled"
  | "on-hold";

/** Reason codes for payout failures and rejections (R10: PW-03) */
export type PayoutFailureReason =
  | "rail-declined"
  | "invalid-beneficiary"
  | "insufficient-float"
  | "timeout"
  | "compliance-hold"
  | "fraud-suspected"
  | "duplicate"
  | "cancelled-by-operator"
  | "other";

/** Payout state transition event for audit trail (R10: PW-09) */
export interface PayoutTransition {
  from: PlatformPayoutStatus;
  to: PlatformPayoutStatus;
  at: string;
  actor: string;
  reason: string;
}

export type ComplianceDocType =
  | "bank-proof"
  | "source-of-funds"
  | "kyc-reverification"
  | "trading-audit";

export interface ComplianceDocRequest {
  id: string;
  docType: ComplianceDocType;
  message: string;
  requestedBy: string;
  requestedAt: string;
  status: "pending" | "fulfilled";
}

export interface ComplianceEvidenceItem {
  id: string;
  docType: ComplianceDocType;
  filename: string;
  summary: string;
  uploadedBy: string;
  uploadedAt: string;
  fileSize: string;
  checksum: string;
}

export interface ComplianceTimelineEvent {
  id: string;
  stage: "hold-placed" | "doc-requested" | "proof-uploaded" | "released";
  label: string;
  actor: string;
  at: string;
  detail: string;
}

/** Extended payout with platform-side fields (R10: PF-12, PF-09, PF-10) */
export interface PlatformPayout extends Omit<Payout, "status"> {
  status: PlatformPayoutStatus;
  /** State transition history */
  history?: PayoutTransition[];
  /** Failure reason when status is failed */
  failureReason?: PayoutFailureReason;
  /** Compliance hold reason when status is on-hold */
  holdReason?: string;
  /** Beneficiary details for cross-tenant anomaly detection (R10: PF-10) */
  beneficiary?: {
    name: string;
    accountLast4?: string;
    walletAddress?: string;
    type: "bank" | "crypto" | "paypal" | "skrill";
  };
  /** Settlement evidence attachment (R10: PF-09) */
  evidence?: {
    type: "bank-confirmation" | "transaction-hash" | "psp-receipt" | "other";
    reference: string;
    attachedAt: string;
  };
  /** Structured compliance document requests for held payouts */
  docRequests?: ComplianceDocRequest[];
  /** Uploaded compliance proof items for inline preview */
  evidenceAttachments?: ComplianceEvidenceItem[];
  /** 4-stage compliance hold resolution timeline */
  resolutionTimeline?: ComplianceTimelineEvent[];
  /** Operator annotations (R10: PF-11) */
  notes?: string;
  /** Enriched tenant display name (resolved on read) */
  tenantName?: string;
}

export type PayoutOperationAction =
  | "approve"
  | "hold"
  | "reject"
  | "release"
  | "retry"
  | "cancel"
  | "compliance-hold";

export interface PayoutMutationResult {
  ok: boolean;
  payout?: PlatformPayout;
  error?: string;
}

/**
 * Seed fixtures — hydrate from the shared `payouts` fixture in
 * mock-data so every surface starts from the same rows the read-only
 * pages already reconcile against (PF-12: the store replaces the const,
 * it does not fork the data). Enriches 3 older pending rows as active
 * compliance holds so the Hold Queue & Case Resolution Drawer have
 * realistic cases out of the box.
 */
const SEED_PAYOUTS: PlatformPayout[] = (() => {
  let heldSeeded = 0;
  let paidEvidenced = 0;
  const baseRows = seedPayouts.map((p): PlatformPayout => {
    if (p.status === "pending" && heldSeeded < 3) {
      heldSeeded += 1;
      const reason =
        heldSeeded === 1
          ? "AML velocity trigger — first withdrawal >$5,000 requires bank ownership proof"
          : heldSeeded === 2
            ? "Compliance KYC re-verification — beneficiary IBAN country differs from registration"
            : "Source of Funds & trading audit hold — news-window profit spike";
      const holdAt = p.createdAt;
      const seededDocReq: ComplianceDocRequest[] =
        heldSeeded === 1
          ? [
              {
                id: `creq-seed-${p.id}`,
                docType: "bank-proof",
                message:
                  "Please provide a recent bank statement (≤90 days) showing account holder name matching KYC profile.",
                requestedBy: "Sarah Compliance",
                requestedAt: holdAt,
                status: "pending",
              },
            ]
          : [];
      const timeline: ComplianceTimelineEvent[] = [
        {
          id: `ctl-hold-${p.id}`,
          stage: "hold-placed",
          label: "Compliance hold placed",
          actor: "Risk & Compliance Engine",
          at: holdAt,
          detail: reason,
        },
        ...(seededDocReq.length > 0
          ? [
              {
                id: `ctl-req-${p.id}`,
                stage: "doc-requested" as const,
                label: "Bank Proof requested",
                actor: "Sarah Compliance",
                at: holdAt,
                detail: seededDocReq[0].message,
              },
            ]
          : []),
      ];
      return {
        ...p,
        status: "on-hold",
        holdReason: reason,
        docRequests: seededDocReq,
        evidenceAttachments:
          heldSeeded === 2
            ? [
                {
                  id: `cevid-seed-${p.id}`,
                  docType: "kyc-reverification",
                  filename: `kyc-proof-${p.reference.toLowerCase()}.pdf`,
                  summary: "Updated residence & IBAN ownership attestation uploaded by trader.",
                  uploadedBy: "Trader Portal",
                  uploadedAt: holdAt,
                  fileSize: "412 KB",
                  checksum: "sha256:4f8d9c2a1b3e7f06",
                },
              ]
            : [],
        resolutionTimeline: timeline,
        notes: `Compliance review active: ${reason}`,
        history: [
          {
            from: "pending",
            to: "on-hold",
            at: holdAt,
            actor: "Risk & Compliance Engine",
            reason,
          },
        ],
      };
    }
    if (p.status === "paid" && paidEvidenced < 4) {
      paidEvidenced += 1;
      const isCrypto = p.method === "crypto";
      return {
        ...p,
        beneficiary:
          paidEvidenced <= 2
            ? { name: "Cluster Shared Wallet", walletAddress: "TX9kL8mQ2pR7vN4xW6yZ1cB5fH3jK8sM2e", type: "crypto" }
            : { name: p.traderName, accountLast4: "4421", type: isCrypto ? "crypto" : "bank" },
        evidence: {
          type: isCrypto ? "transaction-hash" : p.method === "bank-transfer" ? "bank-confirmation" : "psp-receipt",
          reference: isCrypto
            ? `0x9a4f${p.id.replace(/[^a-z0-9]/gi, "").slice(-6)}c8b2e7100a44f12e`
            : `SWIFT-${p.reference}-CLR`,
          attachedAt: p.processedAt ?? p.createdAt,
        },
        notes: `Settlement confirmed via ${p.method.toUpperCase()} rail; reconciled against ledger.`,
      };
    }
    return { ...p };
  });

  const now = Date.UTC(2026, 11, 25, 10, 0, 0);
  const failedSeeds: PlatformPayout[] = [
    {
      id: "pay-fail-1",
      tenantId: "tenant-alpha",
      traderId: "trader-alpha-1",
      traderName: "Ethan Brooks",
      amount: 4250,
      currency: "USD",
      method: "bank-transfer",
      status: "failed",
      failureReason: "rail-declined",
      profitSplit: 80,
      createdAt: new Date(now - 3 * 86_400_000).toISOString(),
      reference: "WD-F1001",
      beneficiary: { name: "Ethan Brooks", accountLast4: "8812", type: "bank" },
      history: [{ from: "processing", to: "failed", at: new Date(now - 2 * 86_400_000).toISOString(), actor: "SWIFT Rail", reason: "Beneficiary bank declined transfer (code AC04)" }],
    },
    {
      id: "pay-fail-2",
      tenantId: "tenant-beta",
      traderId: "trader-beta-1",
      traderName: "Chloe Davies",
      amount: 2180,
      currency: "GBP",
      method: "crypto",
      status: "failed",
      failureReason: "timeout",
      profitSplit: 85,
      createdAt: new Date(now - 4 * 86_400_000).toISOString(),
      reference: "WD-F1002",
      beneficiary: { name: "Cluster Shared Wallet", walletAddress: "TX9kL8mQ2pR7vN4xW6yZ1cB5fH3jK8sM2e", type: "crypto" },
      history: [{ from: "processing", to: "failed", at: new Date(now - 3 * 86_400_000).toISOString(), actor: "NOWPayments API", reason: "Gateway timeout awaiting confirmation" }],
    },
    {
      id: "pay-fail-3",
      tenantId: "tenant-gamma",
      traderId: "trader-gamma-1",
      traderName: "Kenji Sato",
      amount: 6400,
      currency: "USD",
      method: "paypal",
      status: "failed",
      failureReason: "invalid-beneficiary",
      profitSplit: 80,
      createdAt: new Date(now - 5 * 86_400_000).toISOString(),
      reference: "WD-F1003",
      beneficiary: { name: "Kenji Sato", accountLast4: "1940", type: "paypal" },
      history: [{ from: "processing", to: "failed", at: new Date(now - 4 * 86_400_000).toISOString(), actor: "PayPal Payouts", reason: "Unverified recipient email address" }],
    },
  ];
  return [...failedSeeds, ...baseRows];
})();

function isValidPayout(v: unknown): v is PlatformPayout {
  return (
    !!v &&
    typeof v === "object" &&
    typeof (v as PlatformPayout).id === "string" &&
    typeof (v as PlatformPayout).reference === "string"
  );
}

/** Read raw payouts: seed merged with persisted state (persisted wins). */
function readRaw(): PlatformPayout[] {
  if (typeof window === "undefined") return SEED_PAYOUTS;
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    const persisted: PlatformPayout[] = Array.isArray(stored)
      ? stored.filter(isValidPayout)
      : [];
    const byId = new Map<string, PlatformPayout>();
    for (const s of SEED_PAYOUTS) byId.set(s.id, { ...s });
    for (const p of persisted) {
      const seed = byId.get(p.id);
      const merged: PlatformPayout = {
        ...seed,
        ...p,
        evidence: p.evidence ?? seed?.evidence,
        notes: p.notes ?? seed?.notes,
      };
      // Prevent seed.holdReason from resurrecting after a hold is released.
      if (p.status !== "on-hold" && !("holdReason" in p)) {
        delete merged.holdReason;
      }
      if (p.status !== "failed" && !("failureReason" in p)) {
        delete merged.failureReason;
      }
      byId.set(p.id, merged);
    }
    return [...byId.values()];
  } catch {
    return SEED_PAYOUTS;
  }
}

/** Write raw payouts to localStorage */
function writeRaw(next: PlatformPayout[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota errors */
  }
  notify();
}

/** Subscribe/unsubscribe pattern for useSyncExternalStore */
const listeners = new Set<() => void>();
let payoutsCache: PlatformPayout[] | null = null;
const SERVER_PAYOUTS_CACHE: PlatformPayout[] = SEED_PAYOUTS;
function notify() {
  payoutsCache = null;
  listeners.forEach((cb) => cb());
}
function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      payoutsCache = null;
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
function getSnapshot(): PlatformPayout[] {
  if (!payoutsCache) {
    payoutsCache = readPayouts();
  }
  return payoutsCache;
}
function getServerSnapshot(): PlatformPayout[] {
  return SERVER_PAYOUTS_CACHE;
}

/** Read all payouts with tenant names enriched */
export function readPayouts(): PlatformPayout[] {
  const raw = readRaw();
  const tenantMap = new Map(readTenants().map((t) => [t.id, t.name]));
  return raw.map((p) => ({
    ...p,
    tenantName: p.tenantName ?? tenantMap.get(p.tenantId) ?? p.tenantId,
  }));
}

/** Read payouts for a specific tenant */
export function readTenantPayouts(tenantId: string): PlatformPayout[] {
  return readPayouts().filter((p) => p.tenantId === tenantId);
}

/** Get a single payout by ID */
export function getPayout(id: string): PlatformPayout | undefined {
  return readPayouts().find((p) => p.id === id);
}

/** React hook for all payouts */
export function usePayouts(): PlatformPayout[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** React hook for tenant-scoped payouts */
export function useTenantPayouts(tenantId: string): PlatformPayout[] {
  const all = usePayouts();
  return all.filter((p) => p.tenantId === tenantId);
}

/**
 * Calculate pending liability in money terms (R10: PF-01).
 * Reported per currency — no FX conversion is invented (the published
 * payout methodology refuses cross-currency summation, and so does this).
 */
export function getPendingLiability(tenantId?: string): { byCurrency: Record<string, number>; rows: number } {
  const payouts = tenantId ? readTenantPayouts(tenantId) : readPayouts();
  const pending = payouts.filter((p) =>
    ["pending", "approved", "processing", "on-hold"].includes(p.status),
  );
  const byCurrency: Record<string, number> = {};
  for (const p of pending) {
    byCurrency[p.currency] = (byCurrency[p.currency] || 0) + p.amount;
  }
  return { byCurrency, rows: pending.length };
}

/** Calculate in-flight aging buckets (R10: PF-02) */
export function getAgingBuckets(tenantId?: string): { "0-24h": number; "24-72h": number; "72h-7d": number; "7d+": number } {
  const payouts = tenantId ? readTenantPayouts(tenantId) : readPayouts();
  const now = Date.now();
  const buckets = { "0-24h": 0, "24-72h": 0, "72h-7d": 0, "7d+": 0 };
  
  for (const p of payouts) {
    if (!["pending", "approved", "processing", "on-hold"].includes(p.status)) continue;
    const ageMs = now - new Date(p.createdAt).getTime();
    const ageHours = ageMs / (1000 * 60 * 60);
    if (ageHours < 24) buckets["0-24h"]++;
    else if (ageHours < 72) buckets["24-72h"]++;
    else if (ageHours < 168) buckets["72h-7d"]++;
    else buckets["7d+"]++;
  }
  return buckets;
}

/** Get payout method mix — count and amount per rail (R10: PF-03) */
export function getMethodMix(tenantId?: string): Record<string, { count: number; totalAmount: number; avgAmount: number }> {
  const payouts = tenantId ? readTenantPayouts(tenantId) : readPayouts();
  const mix: Record<string, { count: number; totalAmount: number; avgAmount: number }> = {};

  for (const p of payouts) {
    if (!mix[p.method]) mix[p.method] = { count: 0, totalAmount: 0, avgAmount: 0 };
    mix[p.method].count++;
    mix[p.method].totalAmount += p.amount;
  }

  for (const method of Object.keys(mix)) {
    mix[method].avgAmount = mix[method].totalAmount / mix[method].count;
  }
  return mix;
}

/** Add a state transition to a payout's history */
function addTransition(p: PlatformPayout, from: PlatformPayoutStatus, to: PlatformPayoutStatus, actor: string, reason: string): PlatformPayout {
  const transition: PayoutTransition = { from, to, at: new Date().toISOString(), actor, reason };
  return {
    ...p,
    status: to,
    history: [...(p.history || []), transition],
  };
}

/** Approve a pending payout (R10: PW-01) */
export function approvePayout(id: string, actor: string, reason: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (p.status !== "pending") return { ok: false, error: `Cannot approve payout in status ${p.status}` };
  
  const updated = addTransition(p, "pending", "approved", actor, reason);
  payouts[idx] = updated;
  writeRaw(payouts);
  
  writeLedgerEntry({
    payoutId: p.id,
    reference: p.reference,
    tenantId: p.tenantId,
    traderName: p.traderName,
    amount: p.amount,
    currency: p.currency,
    type: "approve",
    fromStatus: "pending",
    toStatus: "approved",
    actor,
    reason,
    signedAmount: 0,
  });
  recordAudit({
    actor,
    action: "payout.approve",
    target: id,
    tenantId: p.tenantId,
    detail: `Approved payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${reason}`,
    severity: "info",
  });
  
  return { ok: true, payout: updated };
}

/** Hold a payout (R10: PW-02, PW-01) */
export function holdPayout(id: string, actor: string, reason: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (!["pending", "approved", "processing"].includes(p.status)) {
    return { ok: false, error: `Cannot hold payout in status ${p.status}` };
  }
  
  const updated = addTransition(p, p.status, "on-hold", actor, reason);
  updated.holdReason = reason;
  updated.resolutionTimeline = [
    ...(updated.resolutionTimeline ?? []),
    {
      id: `ctl-hold-${Date.now()}`,
      stage: "hold-placed",
      label: "Compliance hold placed",
      actor,
      at: new Date().toISOString(),
      detail: reason,
    },
  ];
  payouts[idx] = updated;
  writeRaw(payouts);
  
  writeLedgerEntry({
    payoutId: p.id,
    reference: p.reference,
    tenantId: p.tenantId,
    traderName: p.traderName,
    amount: p.amount,
    currency: p.currency,
    type: "hold",
    fromStatus: p.status,
    toStatus: "on-hold",
    actor,
    reason,
    signedAmount: 0,
  });
  recordAudit({
    actor,
    action: "payout.hold",
    target: id,
    tenantId: p.tenantId,
    detail: `Held payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${reason}`,
    severity: "warning",
  });
  
  return { ok: true, payout: updated };
}

/** Release a held payout (R10: PW-02) */
export function releasePayout(id: string, actor: string, reason: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (p.status !== "on-hold") return { ok: false, error: "Payout is not on hold" };
  
  // Return to previous status before hold
  const prevStatus = p.history?.findLast((t) => t.to === "on-hold")?.from || "pending";
  const updated = addTransition(p, "on-hold", prevStatus, actor, reason);
  delete updated.holdReason;
  payouts[idx] = updated;
  writeRaw(payouts);
  
  writeLedgerEntry({
    payoutId: p.id,
    reference: p.reference,
    tenantId: p.tenantId,
    traderName: p.traderName,
    amount: p.amount,
    currency: p.currency,
    type: "release",
    fromStatus: "on-hold",
    toStatus: prevStatus,
    actor,
    reason,
    signedAmount: 0,
  });
  recordAudit({
    actor,
    action: "payout.release",
    target: id,
    tenantId: p.tenantId,
    detail: `Released payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${reason}`,
    severity: "info",
  });
  
  return { ok: true, payout: updated };
}

/** Reject a payout (R10: PW-01) */
export function rejectPayout(id: string, actor: string, reason: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (!["pending", "approved"].includes(p.status)) {
    return { ok: false, error: `Cannot reject payout in status ${p.status}` };
  }
  
  const updated = addTransition(p, p.status, "rejected", actor, reason);
  payouts[idx] = updated;
  writeRaw(payouts);
  
  recordAudit({
    actor,
    action: "payout.reject",
    target: id,
    detail: `Rejected payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${reason}`,
    severity: "warning",
  });
  
  return { ok: true, payout: updated };
}

/** Mark payout as processing (start execution) (R10: PW-01) */
export function processPayout(id: string, actor: string, reason: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (p.status !== "approved") return { ok: false, error: `Cannot process payout in status ${p.status}` };
  
  const updated = addTransition(p, "approved", "processing", actor, reason);
  payouts[idx] = updated;
  writeRaw(payouts);
  
  recordAudit({
    actor,
    action: "payout.process",
    target: id,
    detail: `Processing payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${reason}`,
    severity: "info",
  });
  
  return { ok: true, payout: updated };
}

/** Mark payout as paid (execution complete) (R10: PW-01) */
export function completePayout(id: string, actor: string, evidenceRef?: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (p.status !== "processing") return { ok: false, error: `Cannot complete payout in status ${p.status}` };
  
  const updated = addTransition(p, "processing", "paid", actor, evidenceRef || "Payment completed");
  updated.processedAt = new Date().toISOString();
  if (evidenceRef) {
    updated.evidence = {
      type: "psp-receipt",
      reference: evidenceRef,
      attachedAt: new Date().toISOString(),
    };
  }
  payouts[idx] = updated;
  writeRaw(payouts);
  
  writeLedgerEntry({
    payoutId: p.id,
    reference: p.reference,
    tenantId: p.tenantId,
    traderName: p.traderName,
    amount: p.amount,
    currency: p.currency,
    type: "execute",
    fromStatus: "processing",
    toStatus: "paid",
    actor,
    reason: evidenceRef || "Payment completed",
    signedAmount: -p.amount,
  });
  recordAudit({
    actor,
    action: "payout.complete",
    target: id,
    tenantId: p.tenantId,
    detail: `Completed payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${evidenceRef || "Payment completed"}`,
    severity: "info",
  });
  
  return { ok: true, payout: updated };
}

/** Fail a payout (R10: PW-03) */
export function failPayout(
  id: string, 
  actor: string, 
  failureReason: PayoutFailureReason, 
  reason: string
): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (!["processing", "approved", "pending"].includes(p.status)) {
    return { ok: false, error: `Cannot fail payout in status ${p.status}` };
  }
  
  const updated = addTransition(p, p.status, "failed", actor, reason);
  updated.failureReason = failureReason;
  payouts[idx] = updated;
  writeRaw(payouts);
  
  writeLedgerEntry({
    payoutId: p.id,
    reference: p.reference,
    tenantId: p.tenantId,
    traderName: p.traderName,
    amount: p.amount,
    currency: p.currency,
    type: "fail",
    fromStatus: p.status,
    toStatus: "failed",
    actor,
    reason: `${failureReason}: ${reason}`,
    signedAmount: 0,
  });
  recordAudit({
    actor,
    action: "payout.fail",
    target: id,
    tenantId: p.tenantId,
    detail: `Failed payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${failureReason}: ${reason}`,
    severity: "critical",
  });
  
  return { ok: true, payout: updated };
}

/** Retry a failed payout (R10: PW-03, PS-03) */
export function retryPayout(id: string, actor: string, reason: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (p.status !== "failed") return { ok: false, error: "Can only retry failed payouts" };
  
  const updated = addTransition(p, "failed", "pending", actor, reason);
  delete updated.failureReason;
  payouts[idx] = updated;
  writeRaw(payouts);
  
  writeLedgerEntry({
    payoutId: p.id,
    reference: p.reference,
    tenantId: p.tenantId,
    traderName: p.traderName,
    amount: p.amount,
    currency: p.currency,
    type: "retry",
    fromStatus: "failed",
    toStatus: "pending",
    actor,
    reason,
    signedAmount: 0,
  });
  recordAudit({
    actor,
    action: "payout.retry",
    target: id,
    tenantId: p.tenantId,
    detail: `Retry payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${reason}`,
    severity: "info",
  });
  
  return { ok: true, payout: updated };
}

/** Cancel a payout (R10: PW-01) */
export function cancelPayout(id: string, actor: string, reason: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (!["pending", "approved", "on-hold"].includes(p.status)) {
    return { ok: false, error: `Cannot cancel payout in status ${p.status}` };
  }
  
  const updated = addTransition(p, p.status, "cancelled", actor, reason);
  payouts[idx] = updated;
  writeRaw(payouts);
  
  recordAudit({
    actor,
    action: "payout.cancel",
    target: id,
    detail: `Cancelled payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${reason}`,
    severity: "warning",
  });
  
  return { ok: true, payout: updated };
}

/** Dispatch exactly one operator-selected payout transition. */
export function runPayoutOperation(
  action: PayoutOperationAction,
  id: string,
  actor: string,
  reason: string,
): PayoutMutationResult {
  switch (action) {
    case "approve":
      return approvePayout(id, actor, reason);
    case "hold":
      return holdPayout(id, actor, reason);
    case "compliance-hold": {
      const tagged = /compliance|kyc|aml|source of funds/i.test(reason)
        ? reason
        : `[Compliance Hold] ${reason}`;
      return holdPayout(id, actor, tagged);
    }
    case "reject":
      return rejectPayout(id, actor, reason);
    case "release":
      return releasePayout(id, actor, reason);
    case "retry":
      return retryPayout(id, actor, reason);
    case "cancel":
      return cancelPayout(id, actor, reason);
  }
}

/** Clawback a paid payout (R10: PW-04) */
export function clawbackPayout(id: string, actor: string, reason: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (p.status !== "paid") return { ok: false, error: "Can only clawback paid payouts" };
  
  // Create a compensating entry (negative amount) as a new payout record
  const clawbackId = `clawback-${p.id}-${Date.now()}`;
  const clawback: PlatformPayout = {
    ...p,
    id: clawbackId,
    reference: `CB-${p.reference}`,
    amount: -p.amount,
    status: "rejected", // Compensating entry
    createdAt: new Date().toISOString(),
    processedAt: new Date().toISOString(),
    history: [{
      from: "paid",
      to: "rejected",
      at: new Date().toISOString(),
      actor,
      reason: `Clawback: ${reason}`,
    }],
    notes: `Clawback of ${p.reference}: ${reason}`,
  };
  
  // Mark original as clawed back
  const updatedOriginal = addTransition(p, "paid", "rejected", actor, `Clawed back: ${reason}`);
  payouts[idx] = updatedOriginal;
  payouts.push(clawback);
  writeRaw(payouts);
  
  recordAudit({
    actor,
    action: "payout.clawback",
    target: id,
    detail: `Clawed back payout ${p.reference} (${p.amount} ${p.currency}) for ${p.traderName} — ${reason}`,
    severity: "critical",
  });
  
  return { ok: true, payout: clawback };
}

/** Attach settlement evidence (R10: PF-09) */
export function attachEvidence(
  id: string, 
  actor: string, 
  type: "bank-confirmation" | "transaction-hash" | "psp-receipt" | "other", 
  reference: string
): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  const updated = {
    ...p,
    evidence: { type, reference, attachedAt: new Date().toISOString() },
  };
  payouts[idx] = updated;
  writeRaw(payouts);
  
  recordAudit({
    actor,
    action: "payout.evidence",
    target: id,
    detail: `Attached ${type} evidence ${reference} to payout ${p.reference}`,
    severity: "info",
  });
  
  return { ok: true, payout: updated };
}

/** Add operator note (R10: PF-11) */
export function addNote(id: string, actor: string, note: string): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  const updated = {
    ...p,
    notes: p.notes ? `${p.notes}\n${new Date().toISOString()} [${actor}]: ${note}` : `${new Date().toISOString()} [${actor}]: ${note}`,
  };
  payouts[idx] = updated;
  writeRaw(payouts);
  
  recordAudit({
    actor,
    action: "payout.note",
    target: id,
    detail: `Added note to payout ${p.reference}: ${note}`,
    severity: "info",
  });
  
  return { ok: true, payout: updated };
}

/** Update beneficiary details (R10: PF-10) */
export function updateBeneficiary(
  id: string,
  actor: string,
  beneficiary: PlatformPayout["beneficiary"]
): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  const updated = { ...p, beneficiary };
  payouts[idx] = updated;
  writeRaw(payouts);
  
  recordAudit({
    actor,
    action: "payout.beneficiary",
    target: id,
    detail: `Updated beneficiary for payout ${p.reference}`,
    severity: "info",
  });
  
  return { ok: true, payout: updated };
}

/** Re-issue to corrected beneficiary/method (R10: PW-05) */
export function reissuePayout(
  id: string,
  actor: string,
  reason: string,
  newBeneficiary?: PlatformPayout["beneficiary"],
  newMethod?: Payout["method"]
): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };
  
  const p = payouts[idx];
  if (!["paid", "failed", "rejected", "cancelled"].includes(p.status)) {
    return { ok: false, error: `Cannot reissue payout in status ${p.status}` };
  }
  
  // Create new payout with corrected details
  const newId = `reissue-${p.id}-${Date.now()}`;
  const reissue: PlatformPayout = {
    ...p,
    id: newId,
    reference: `RI-${p.reference}`,
    status: "pending",
    createdAt: new Date().toISOString(),
    processedAt: undefined,
    beneficiary: newBeneficiary || p.beneficiary,
    method: newMethod || p.method,
    history: [{
      from: p.status,
      to: "pending",
      at: new Date().toISOString(),
      actor,
      reason: `Re-issue: ${reason}`,
    }],
    notes: `Re-issue of ${p.reference}: ${reason}`,
  };
  
  payouts.push(reissue);
  writeRaw(payouts);
  
  recordAudit({
    actor,
    action: "payout.reissue",
    target: newId,
    detail: `Re-issued payout ${p.reference} as ${reissue.reference} — ${reason}`,
    severity: "info",
  });
  
  return { ok: true, payout: reissue };
}

function docTypeLabel(docType: ComplianceDocType): string {
  switch (docType) {
    case "bank-proof":
      return "Bank Proof";
    case "source-of-funds":
      return "Source of Funds";
    case "kyc-reverification":
      return "KYC Re-Verification";
    case "trading-audit":
      return "Trading Audit Log";
  }
}

function computeDocChecksum(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `sha256:${h.toString(16).padStart(8, "0")}9b3e7c41a8d2`;
}

/** Request compliance documentation from trader or tenant operator. */
export function requestComplianceDocument(
  id: string,
  actor: string,
  docType: ComplianceDocType,
  message: string,
): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };

  const trimmed = message.trim();
  if (!trimmed) return { ok: false, error: "Document request message is required." };

  const p = payouts[idx];
  const at = new Date().toISOString();
  const req: ComplianceDocRequest = {
    id: `creq-${Date.now()}`,
    docType,
    message: trimmed,
    requestedBy: actor,
    requestedAt: at,
    status: "pending",
  };
  const baseTimeline =
    p.resolutionTimeline && p.resolutionTimeline.length > 0
      ? p.resolutionTimeline
      : [
          {
            id: `ctl-hold-${p.id}`,
            stage: "hold-placed" as const,
            label: "Compliance hold placed",
            actor: "Platform Compliance",
            at: p.createdAt,
            detail: p.holdReason ?? "Compliance review hold",
          },
        ];

  const updated: PlatformPayout = {
    ...p,
    docRequests: [...(p.docRequests ?? []), req],
    resolutionTimeline: [
      ...baseTimeline,
      {
        id: `ctl-req-${Date.now()}`,
        stage: "doc-requested",
        label: `${docTypeLabel(docType)} requested`,
        actor,
        at,
        detail: trimmed,
      },
    ],
  };

  payouts[idx] = updated;
  writeRaw(payouts);

  recordAudit({
    actor,
    action: "payout.compliance_doc_requested",
    target: p.reference,
    tenantId: p.tenantId,
    severity: "info",
    detail: `Requested ${docTypeLabel(docType)} for ${p.reference} (${p.traderName}): ${trimmed}`,
  });

  return { ok: true, payout: updated };
}

/** Simulate receiving/uploading trader or tenant compliance proof document. */
export function simulateComplianceEvidenceUpload(
  id: string,
  actor: string,
  docType: ComplianceDocType,
  filename: string,
  summary: string,
): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };

  const cleanFile = filename.trim();
  const cleanSummary = summary.trim();
  if (!cleanFile) return { ok: false, error: "Filename is required." };

  const p = payouts[idx];
  const at = new Date().toISOString();
  const item: ComplianceEvidenceItem = {
    id: `cevid-${Date.now()}`,
    docType,
    filename: cleanFile,
    summary: cleanSummary || `Verified ${docTypeLabel(docType)} package uploaded for ${p.traderName}.`,
    uploadedBy: actor,
    uploadedAt: at,
    fileSize: `${(420 + (cleanFile.length * 37) % 1600).toLocaleString()} KB`,
    checksum: computeDocChecksum(`${id}:${docType}:${cleanFile}:${at}`),
  };

  const nextRequests = (p.docRequests ?? []).map((r) =>
    r.docType === docType && r.status === "pending" ? { ...r, status: "fulfilled" as const } : r,
  );

  const baseTimeline =
    p.resolutionTimeline && p.resolutionTimeline.length > 0
      ? p.resolutionTimeline
      : [
          {
            id: `ctl-hold-${p.id}`,
            stage: "hold-placed" as const,
            label: "Compliance hold placed",
            actor: "Platform Compliance",
            at: p.createdAt,
            detail: p.holdReason ?? "Compliance review hold",
          },
        ];

  const updated: PlatformPayout = {
    ...p,
    docRequests: nextRequests,
    evidenceAttachments: [...(p.evidenceAttachments ?? []), item],
    resolutionTimeline: [
      ...baseTimeline,
      {
        id: `ctl-proof-${Date.now()}`,
        stage: "proof-uploaded",
        label: `${docTypeLabel(docType)} proof uploaded`,
        actor,
        at,
        detail: `${cleanFile} (${item.fileSize}) — ${item.summary}`,
      },
    ],
  };

  payouts[idx] = updated;
  writeRaw(payouts);

  recordAudit({
    actor,
    action: "payout.compliance_evidence_uploaded",
    target: p.reference,
    tenantId: p.tenantId,
    severity: "info",
    detail: `Uploaded ${docTypeLabel(docType)} proof "${cleanFile}" for ${p.reference} (${item.checksum})`,
  });

  return { ok: true, payout: updated };
}

/** Release a compliance-held payout back into the payout queue with evidence & audit trail. */
export function releaseComplianceHoldWithEvidence(
  id: string,
  actor: string,
  note: string,
): { ok: boolean; payout?: PlatformPayout; error?: string } {
  const payouts = readRaw();
  const idx = payouts.findIndex((p) => p.id === id);
  if (idx === -1) return { ok: false, error: "Payout not found" };

  const p = payouts[idx];
  if (p.status !== "on-hold") {
    return { ok: false, error: `Payout ${p.reference} is currently "${p.status}", not on hold.` };
  }

  const cleanNote = note.trim() || "Compliance proof reviewed and cleared for disbursement.";
  const at = new Date().toISOString();
  const prevStatus = p.history?.findLast((t) => t.to === "on-hold")?.from || "pending";
  const transitioned = addTransition(p, "on-hold", prevStatus, actor, cleanNote);
  delete transitioned.holdReason;

  const baseTimeline =
    transitioned.resolutionTimeline && transitioned.resolutionTimeline.length > 0
      ? transitioned.resolutionTimeline
      : [
          {
            id: `ctl-hold-${p.id}`,
            stage: "hold-placed" as const,
            label: "Compliance hold placed",
            actor: "Platform Compliance",
            at: p.createdAt,
            detail: p.holdReason ?? "Compliance review hold",
          },
        ];

  const updated: PlatformPayout = {
    ...transitioned,
    notes: transitioned.notes
      ? `${transitioned.notes}\n${at} [${actor}]: Released with evidence — ${cleanNote}`
      : `${at} [${actor}]: Released with evidence — ${cleanNote}`,
    resolutionTimeline: [
      ...baseTimeline,
      {
        id: `ctl-rel-${Date.now()}`,
        stage: "released",
        label: `Released to ${prevStatus} queue`,
        actor,
        at,
        detail: cleanNote,
      },
    ],
  };

  payouts[idx] = updated;
  writeRaw(payouts);

  recordAudit({
    actor,
    action: "payout.compliance_released",
    target: p.reference,
    tenantId: p.tenantId,
    severity: "info",
    detail: `Released compliance hold on ${p.reference} (${p.amount} ${p.currency}) with ${(p.evidenceAttachments ?? []).length} evidence file(s): ${cleanNote}`,
  });

  return { ok: true, payout: updated };
}
