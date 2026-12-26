"use client";

/**
 * Persisted Futures Exchange Data Vendor Metering store (`pfaas:platform-admin:exchange-metering:v1`).
 * Keyed to canonical tenantIds and synchronized with `cmeAudits` from `enterprise-fleet-store.ts`.
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import type { CmeTenantAuditRecord } from "@/lib/platform/enterprise-fleet-store";

const STORAGE_KEY = "pfaas:platform-admin:exchange-metering:v1";

export const EXCHANGE_NON_PRO_RATE_USD = 12;
export const EXCHANGE_PRO_RATE_USD = 135;

export type ExchangeAttestationStatus = "verified" | "pending" | "discrepancy";

export interface ExchangeVendorSeatRow {
  id: string;
  tenantId: string;
  tenantName: string;
  vendor: "Rithmic" | "Tradovate" | "CQG" | "dxFeed";
  exchangeBundle: string;
  nonProSeats: number;
  proSeats: number;
  wholesaleRateUsd: number;
  proWholesaleRateUsd: number;
  passThroughBilledUsd: number;
  attestationStatus: ExchangeAttestationStatus;
  billingCycle: string;
  invoiceId?: string;
  lastSyncedAt?: string;
}

const SEED_ROWS: ExchangeVendorSeatRow[] = [
  {
    id: "EXM-001",
    tenantId: "tenant-gamma",
    tenantName: "Gamma Futures",
    vendor: "Rithmic",
    exchangeBundle: "CME / CBOT / NYMEX / COMEX Level 1",
    nonProSeats: 420,
    proSeats: 18,
    wholesaleRateUsd: EXCHANGE_NON_PRO_RATE_USD,
    proWholesaleRateUsd: EXCHANGE_PRO_RATE_USD,
    passThroughBilledUsd: 8920,
    attestationStatus: "verified",
    billingCycle: "2026-12",
  },
  {
    id: "EXM-002",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    vendor: "Tradovate",
    exchangeBundle: "CME Top-of-Book + Micros",
    nonProSeats: 265,
    proSeats: 9,
    wholesaleRateUsd: EXCHANGE_NON_PRO_RATE_USD,
    proWholesaleRateUsd: EXCHANGE_PRO_RATE_USD,
    passThroughBilledUsd: 5410,
    attestationStatus: "pending",
    billingCycle: "2026-12",
  },
  {
    id: "EXM-003",
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    vendor: "CQG",
    exchangeBundle: "CME Group Full Depth (L2)",
    nonProSeats: 180,
    proSeats: 14,
    wholesaleRateUsd: EXCHANGE_NON_PRO_RATE_USD,
    proWholesaleRateUsd: EXCHANGE_PRO_RATE_USD,
    passThroughBilledUsd: 4980,
    attestationStatus: "discrepancy",
    billingCycle: "2026-12",
  },
  {
    id: "EXM-004",
    tenantId: "tenant-delta",
    tenantName: "Delta Equities",
    vendor: "dxFeed",
    exchangeBundle: "CME Equity Index Futures Feed",
    nonProSeats: 95,
    proSeats: 4,
    wholesaleRateUsd: EXCHANGE_NON_PRO_RATE_USD,
    proWholesaleRateUsd: EXCHANGE_PRO_RATE_USD,
    passThroughBilledUsd: 1960,
    attestationStatus: "verified",
    billingCycle: "2026-12",
  },
];

let cached: ExchangeVendorSeatRow[] = SEED_ROWS;
let hydrated = false;
const listeners = new Set<() => void>();

function hydrate(): ExchangeVendorSeatRow[] {
  if (hydrated || typeof window === "undefined") return cached;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) cached = parsed as ExchangeVendorSeatRow[];
    }
  } catch {
    cached = SEED_ROWS;
  }
  return cached;
}

function write(next: ExchangeVendorSeatRow[]) {
  cached = next;
  hydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  }
  listeners.forEach((l) => l());
}

function onStorage(ev: StorageEvent) {
  if (ev.key && ev.key !== STORAGE_KEY) return;
  hydrated = false;
  hydrate();
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export function useExchangeMetering(): ExchangeVendorSeatRow[] {
  return useSyncExternalStore(subscribe, () => hydrate(), () => SEED_ROWS);
}

export function computeExchangeRowFinancials(row: ExchangeVendorSeatRow) {
  const nonProCogs = row.nonProSeats * row.wholesaleRateUsd;
  const proCogs = row.proSeats * row.proWholesaleRateUsd;
  const wholesaleCogs = nonProCogs + proCogs;
  const netSpread = row.passThroughBilledUsd - wholesaleCogs;
  const marginPct = row.passThroughBilledUsd > 0 ? (netSpread / row.passThroughBilledUsd) * 100 : 0;
  return { nonProCogs, proCogs, wholesaleCogs, netSpread, marginPct };
}

export function verifyVendorBatch(id: string, actor: string): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  write(list.map((r) => (r.id === id ? { ...r, attestationStatus: "verified" } : r)));
  recordAudit({
    actor,
    action: "exchange_metering.batch_verified",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Verified ${target.vendor} seat attestation batch ${target.id} (${target.nonProSeats} Non-Pro / ${target.proSeats} Pro).`,
  });
}

export function syncExchangeMeteringFromCme(cmeAudits: CmeTenantAuditRecord[], actor: string): number {
  const list = hydrate();
  const nowIso = new Date().toISOString();
  let matched = 0;
  const next = list.map((row) => {
    const audit = cmeAudits.find((a) => a.tenantId === row.tenantId);
    if (!audit) return row;
    matched += 1;
    const status: ExchangeAttestationStatus =
      audit.flaggedProDiscrepancies > 0
        ? "discrepancy"
        : audit.lastAttestationSyncAt
          ? "verified"
          : "pending";
    return {
      ...row,
      nonProSeats: audit.nonProSeats,
      proSeats: audit.proSeats,
      attestationStatus: status,
      lastSyncedAt: nowIso,
    };
  });
  write(next);
  recordAudit({
    actor,
    action: "exchange_metering.cme_synced",
    target: "exchange-data-metering",
    severity: "info",
    detail: `Synchronized ${matched} vendor metering batch(es) from CME Attestation ledger.`,
  });
  return matched;
}

export function markExchangeBatchInvoiced(id: string, invoiceId: string, actor: string): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  write(list.map((r) => (r.id === id ? { ...r, invoiceId } : r)));
  recordAudit({
    actor,
    action: "exchange_metering.invoice_posted",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Posted pass-through ${target.vendor} fee batch ${target.id} to invoice ${invoiceId}.`,
  });
}
