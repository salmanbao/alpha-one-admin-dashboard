"use client";

/**
 * Persisted Clearing Broker FIX Gateways & OPRA/SIP Licensing store.
 * (`pfaas:platform-admin:clearing-opra:v1`)
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

const STORAGE_KEY = "pfaas:platform-admin:clearing-opra:v1";

export interface ClearingRouteRow {
  id: string;
  tenantId: string;
  tenantName: string;
  clearingBroker: "DAS Trader" | "Sterling" | "IBKR" | "Alpaca";
  marketDataLicense: "OPRA Level 1" | "OPRA Level 2" | "Nasdaq TotalView" | "SIP Consolidated";
  locatePoolUsd: number;
  opraProSeats: number;
  opraNonProSeats: number;
  attestationStatus: "verified" | "pending" | "overdue";
  autoLiquidate0Dte: boolean;
  cutoffEt: string;
  fixLatencyMs: number;
  rejectRatePct: number;
  status: "active" | "throttled" | "maintenance";
  invoiceId?: string;
}

const SEED_ROUTES: ClearingRouteRow[] = [
  {
    id: "CLR-001",
    tenantId: "tenant-delta",
    tenantName: "Delta Equities",
    clearingBroker: "DAS Trader",
    marketDataLicense: "Nasdaq TotalView",
    locatePoolUsd: 250000,
    opraProSeats: 8,
    opraNonProSeats: 112,
    attestationStatus: "verified",
    autoLiquidate0Dte: true,
    cutoffEt: "15:45 ET",
    fixLatencyMs: 9,
    rejectRatePct: 0.08,
    status: "active",
  },
  {
    id: "CLR-002",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    clearingBroker: "IBKR",
    marketDataLicense: "OPRA Level 2",
    locatePoolUsd: 400000,
    opraProSeats: 14,
    opraNonProSeats: 240,
    attestationStatus: "verified",
    autoLiquidate0Dte: true,
    cutoffEt: "15:30 ET",
    fixLatencyMs: 14,
    rejectRatePct: 0.12,
    status: "active",
  },
  {
    id: "CLR-003",
    tenantId: "tenant-gamma",
    tenantName: "Gamma Futures",
    clearingBroker: "Sterling",
    marketDataLicense: "OPRA Level 1",
    locatePoolUsd: 120000,
    opraProSeats: 5,
    opraNonProSeats: 68,
    attestationStatus: "pending",
    autoLiquidate0Dte: false,
    cutoffEt: "15:45 ET",
    fixLatencyMs: 28,
    rejectRatePct: 0.41,
    status: "throttled",
  },
];

let cached: ClearingRouteRow[] = SEED_ROUTES;
let hydrated = false;
const listeners = new Set<() => void>();

function hydrate(): ClearingRouteRow[] {
  if (hydrated || typeof window === "undefined") return cached;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) cached = parsed as ClearingRouteRow[];
    }
  } catch {
    cached = SEED_ROUTES;
  }
  return cached;
}

function write(next: ClearingRouteRow[]) {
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

export function useClearingOpra(): ClearingRouteRow[] {
  return useSyncExternalStore(subscribe, () => hydrate(), () => SEED_ROUTES);
}

export function addClearingRoute(
  input: Omit<ClearingRouteRow, "id" | "fixLatencyMs" | "rejectRatePct" | "status">,
  actor: string,
): ClearingRouteRow {
  const list = hydrate();
  const created: ClearingRouteRow = {
    ...input,
    id: `CLR-${String(list.length + 1).padStart(3, "0")}`,
    fixLatencyMs: 12,
    rejectRatePct: 0.05,
    status: "active",
  };
  write([created, ...list]);
  recordAudit({
    actor,
    action: "clearing.route_created",
    target: created.tenantName,
    tenantId: created.tenantId,
    severity: "info",
    detail: `Connected ${created.clearingBroker} (${created.marketDataLicense}) for ${created.tenantName}.`,
  });
  return created;
}

export function toggleZeroDteGuard(id: string, actor: string, reason: string): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  const nextVal = !target.autoLiquidate0Dte;
  write(list.map((r) => (r.id === id ? { ...r, autoLiquidate0Dte: nextVal } : r)));
  recordAudit({
    actor,
    action: nextVal ? "clearing.0dte_guard_enabled" : "clearing.0dte_guard_disabled",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: nextVal ? "info" : "warning",
    detail: `${nextVal ? "Enabled" : "Disabled"} 0DTE auto-liquidate on ${target.clearingBroker} (${target.id}). Reason: ${reason}`,
  });
}

export function setClearingGatewayStatus(
  id: string,
  status: ClearingRouteRow["status"],
  actor: string,
  reason: string,
): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  write(list.map((r) => (r.id === id ? { ...r, status } : r)));
  recordAudit({
    actor,
    action: "clearing.gateway_status_changed",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: status === "active" ? "info" : "warning",
    detail: `Set ${target.clearingBroker} (${target.id}) to ${status}. Reason: ${reason}`,
  });
}

export function reconcileOpraSeats(
  id: string,
  opraProSeats: number,
  opraNonProSeats: number,
  actor: string,
): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  write(
    list.map((r) =>
      r.id === id
        ? { ...r, opraProSeats, opraNonProSeats, attestationStatus: "verified" }
        : r,
    ),
  );
  recordAudit({
    actor,
    action: "clearing.opra_reconciled",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Reconciled OPRA seats on ${target.id}: ${opraProSeats} Pro / ${opraNonProSeats} Non-Pro.`,
  });
}

export function markOpraInvoiced(id: string, invoiceId: string, actor: string): void {
  const list = hydrate();
  const target = list.find((r) => r.id === id);
  if (!target) return;
  write(list.map((r) => (r.id === id ? { ...r, invoiceId } : r)));
  recordAudit({
    actor,
    action: "clearing.opra_invoiced",
    target: target.tenantName,
    tenantId: target.tenantId,
    severity: "info",
    detail: `Posted OPRA/SIP pass-through fee for ${target.id} to invoice ${invoiceId}.`,
  });
}
