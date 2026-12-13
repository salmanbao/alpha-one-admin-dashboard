/**
 * Pure filtering and policy-method helpers for Payout Operations & Policy Console.
 * Decoupled from React UI so rules are verified directly via node:test.
 */

import type { PlatformPayout, PlatformPayoutStatus } from "./payout-store";

export type PayoutMethod = "bank-transfer" | "crypto" | "paypal" | "skrill";
export type AgeBucket = "0-24h" | "24-72h" | "72h-7d" | "7d+";
export type ComplianceQueueFilter = "all" | "on-hold" | "compliance-hold" | "review-needed";

export const IN_FLIGHT_PAYOUT_STATUSES: PlatformPayoutStatus[] = [
  "pending",
  "approved",
  "processing",
  "on-hold",
];

export function payoutAgeDays(iso: string, nowMs = Date.now()): number {
  return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 86_400_000));
}

export function payoutAgeBucket(iso: string, nowMs = Date.now()): AgeBucket {
  const h = (nowMs - new Date(iso).getTime()) / 3_600_000;
  if (h < 24) return "0-24h";
  if (h < 72) return "24-72h";
  if (h < 168) return "72h-7d";
  return "7d+";
}

export function matchesComplianceFilter(
  p: PlatformPayout,
  complianceFilter: string,
  nowMs = Date.now(),
): boolean {
  if (!complianceFilter || complianceFilter === "all") return true;
  if (complianceFilter === "on-hold") return p.status === "on-hold";
  if (complianceFilter === "compliance-hold") {
    return (
      p.failureReason === "compliance-hold" ||
      /compliance|kyc|aml/i.test(p.holdReason ?? "")
    );
  }
  if (complianceFilter === "review-needed") {
    return (
      IN_FLIGHT_PAYOUT_STATUSES.includes(p.status) &&
      payoutAgeDays(p.createdAt, nowMs) >= 7
    );
  }
  return true;
}

export interface PayoutOperationsFilters {
  tenantFilter: string;
  statusFilter: string;
  methodFilter: string;
  ageFilter: string;
  complianceFilter: string;
  search: string;
}

export function filterPayoutOperations(
  payouts: PlatformPayout[],
  filters: PayoutOperationsFilters,
  nowMs = Date.now(),
): PlatformPayout[] {
  const q = filters.search.trim().toLowerCase();
  return payouts.filter((p) => {
    if (filters.tenantFilter !== "all" && p.tenantId !== filters.tenantFilter) {
      return false;
    }
    if (filters.statusFilter !== "all" && p.status !== filters.statusFilter) {
      return false;
    }
    if (filters.methodFilter !== "all" && p.method !== filters.methodFilter) {
      return false;
    }
    if (
      filters.ageFilter !== "all" &&
      (!IN_FLIGHT_PAYOUT_STATUSES.includes(p.status) ||
        payoutAgeBucket(p.createdAt, nowMs) !== filters.ageFilter)
    ) {
      return false;
    }
    if (!matchesComplianceFilter(p, filters.complianceFilter, nowMs)) {
      return false;
    }
    if (q) {
      const hay = `${p.reference} ${p.traderName} ${p.tenantName ?? p.tenantId} ${p.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function togglePayoutMethod(
  current: PayoutMethod[],
  method: PayoutMethod,
  enabled: boolean,
): PayoutMethod[] {
  const set = new Set<PayoutMethod>(current);
  if (enabled) set.add(method);
  else set.delete(method);
  return [...set];
}
