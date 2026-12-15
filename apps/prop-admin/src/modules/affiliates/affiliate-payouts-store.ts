"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";

export interface AffiliatePayout {
  id: string;
  affiliateId: string;
  affiliateName: string;
  tenantId: string;
  amount: number;
  currency: string;
  paidAt: string;
}

const affiliatePayoutsSchema = z.array(
  z.object({
    id: z.string(),
    affiliateId: z.string(),
    affiliateName: z.string(),
    tenantId: z.string(),
    amount: z.number(),
    currency: z.string(),
    paidAt: z.string(),
  }),
);

const DEFAULT_PAYOUTS: AffiliatePayout[] = [
  {
    id: "AP-SEED-101",
    affiliateId: "aff-tenant-alpha-1",
    affiliateName: "Apex Quant Media",
    tenantId: "tenant-alpha",
    amount: 3420,
    currency: "USD",
    paidAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
  },
];

const SLOT = "affiliate-payouts";
const listeners = new Set<() => void>();
let state: AffiliatePayout[] = loadDemoState(SLOT, affiliatePayoutsSchema, DEFAULT_PAYOUTS);

function notify() {
  listeners.forEach((l) => l());
  saveDemoState(SLOT, state);
}

export function readAffiliatePayouts(tenantId?: string): AffiliatePayout[] {
  return tenantId ? state.filter((p) => p.tenantId === tenantId) : [...state];
}

export function payCommission(p: Omit<AffiliatePayout, "id" | "paidAt">): AffiliatePayout {
  const entry: AffiliatePayout = {
    ...p,
    id: `AP-${Date.now().toString(36).toUpperCase()}`,
    paidAt: new Date().toISOString(),
  };
  state = [entry, ...state];
  recordAudit({
    action: "Paid affiliate commission",
    entity: "affiliate",
    entityId: p.affiliateId,
    summary: `${p.affiliateName} — ${p.amount} ${p.currency}`,
    severity: "info",
  });
  notify();
  return entry;
}

export function useAffiliatePayouts(tenantId?: string): AffiliatePayout[] {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(tenantId ? state.filter((p) => p.tenantId === tenantId) : state),
    () => "[]",
  );
  return JSON.parse(raw) as AffiliatePayout[];
}
