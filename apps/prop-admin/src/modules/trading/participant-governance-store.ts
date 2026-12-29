"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import type { Trader } from "@/lib/platform/mock-data";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import type {
  BlacklistScope,
  ParticipantCrmNote,
  ParticipantGovernanceOverride,
  TaxFormStatus,
} from "./participant-desk-logic";

const noteSchema = z.object({
  id: z.string(),
  body: z.string(),
  author: z.string(),
  at: z.string(),
  category: z.enum(["risk", "compliance", "support", "finance"]),
});

const governanceRecordSchema = z.object({
  tags: z.array(z.string()).optional(),
  payoutHold: z
    .object({
      active: z.boolean(),
      reason: z.string(),
      until: z.string().optional(),
      setAt: z.string(),
      setBy: z.string(),
    })
    .optional(),
  blacklisted: z
    .object({
      active: z.boolean(),
      reason: z.string(),
      scopes: z.array(z.enum(["identity", "ip-device", "payout-rail"])),
      setAt: z.string(),
      setBy: z.string(),
    })
    .optional(),
  allocationCapUsd: z.number().optional(),
  taxFormOverride: z.enum(["verified", "pending", "expired", "missing"]).optional(),
  affiliateCodeOverride: z.string().optional(),
  notes: z.array(noteSchema).optional(),
});

const addedTraderSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  email: z.string(),
  country: z.string(),
  status: z.enum(["active", "invited", "suspended", "breached"]),
  joinedAt: z.string(),
  challengePhase: z.enum(["phase-1", "phase-2", "funded", "none"]).optional(),
  accountBalance: z.number(),
  equity: z.number(),
  totalPnl: z.number(),
  winRate: z.number(),
  trades: z.number(),
});

const storeSchema = z.object({
  overrides: z.record(z.string(), governanceRecordSchema).default({}),
  addedByTenant: z.record(z.string(), z.array(addedTraderSchema)).default({}),
});

type GovernanceStoreState = z.infer<typeof storeSchema>;

const SLOT = "participant-governance-v1";
const listeners = new Set<() => void>();
let version = 0;

function loadStore(): GovernanceStoreState {
  return loadDemoState(SLOT, storeSchema, { overrides: {}, addedByTenant: {} });
}

const state: GovernanceStoreState = loadStore();

function emit() {
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function useParticipantGovernanceVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}

export function getParticipantGovernance(
  traderId: string,
): ParticipantGovernanceOverride | undefined {
  return state.overrides[traderId];
}

export function getAddedTenantTraders(tenantId: string): Trader[] {
  return state.addedByTenant[tenantId] ?? [];
}

export function addTenantParticipant(
  tenantId: string,
  trader: Trader,
  opts?: { allocationCapUsd?: number; affiliateCode?: string; tags?: string[] },
) {
  const existing = state.addedByTenant[tenantId] ?? [];
  state.addedByTenant[tenantId] = [trader, ...existing];
  if (opts?.allocationCapUsd || opts?.affiliateCode || (opts?.tags && opts.tags.length > 0)) {
    state.overrides[trader.id] = {
      ...state.overrides[trader.id],
      ...(opts.allocationCapUsd ? { allocationCapUsd: opts.allocationCapUsd } : {}),
      ...(opts.affiliateCode ? { affiliateCodeOverride: opts.affiliateCode } : {}),
      ...(opts.tags && opts.tags.length > 0 ? { tags: opts.tags } : {}),
    };
  }
  recordAudit({
    action: "trader.create",
    entity: "trader",
    entityId: trader.id,
    summary: `Onboarded ${trader.name} (${trader.email}, ${trader.country})${opts?.affiliateCode ? ` via ref ${opts.affiliateCode}` : ""}`,
    module: "trading",
  });
  emit();
}

export function setParticipantTags(
  traderId: string,
  traderName: string,
  tags: string[],
) {
  const cleaned = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));
  state.overrides[traderId] = {
    ...state.overrides[traderId],
    tags: cleaned,
  };
  recordAudit({
    action: "trader.tags.update",
    entity: "trader",
    entityId: traderId,
    summary: `Updated tags for ${traderName}: ${cleaned.length > 0 ? cleaned.join(", ") : "cleared"}`,
    module: "trading",
  });
  emit();
}

export function setParticipantAllocationCap(
  traderId: string,
  traderName: string,
  allocationCapUsd: number,
) {
  state.overrides[traderId] = {
    ...state.overrides[traderId],
    allocationCapUsd,
  };
  recordAudit({
    action: "trader.allocation_cap.update",
    entity: "trader",
    entityId: traderId,
    summary: `Set max funded allocation cap for ${traderName} to $${allocationCapUsd.toLocaleString()}`,
    module: "trading",
  });
  emit();
}

export function setParticipantPayoutHold(
  traderId: string,
  traderName: string,
  hold: { active: boolean; reason: string; until?: string; setBy: string },
) {
  state.overrides[traderId] = {
    ...state.overrides[traderId],
    payoutHold: hold.active
      ? {
          active: true,
          reason: hold.reason.trim(),
          until: hold.until,
          setAt: new Date().toISOString(),
          setBy: hold.setBy,
        }
      : undefined,
  };
  recordAudit({
    action: hold.active ? "trader.payout_hold.place" : "trader.payout_hold.release",
    entity: "trader",
    entityId: traderId,
    summary: hold.active
      ? `Placed payout hold on ${traderName}: ${hold.reason.trim()}`
      : `Released payout hold on ${traderName}: ${hold.reason.trim()}`,
    severity: hold.active ? "warning" : "info",
    module: "trading",
  });
  emit();
}

export function setParticipantBlacklist(
  traderId: string,
  traderName: string,
  blacklist: { active: boolean; reason: string; scopes: BlacklistScope[]; setBy: string },
) {
  state.overrides[traderId] = {
    ...state.overrides[traderId],
    blacklisted: blacklist.active
      ? {
          active: true,
          reason: blacklist.reason.trim(),
          scopes: blacklist.scopes,
          setAt: new Date().toISOString(),
          setBy: blacklist.setBy,
        }
      : undefined,
  };
  recordAudit({
    action: blacklist.active ? "trader.blacklist.add" : "trader.blacklist.remove",
    entity: "trader",
    entityId: traderId,
    summary: blacklist.active
      ? `Blacklisted ${traderName} (${blacklist.scopes.join(", ")}): ${blacklist.reason.trim()}`
      : `Removed ${traderName} from blacklist: ${blacklist.reason.trim()}`,
    severity: blacklist.active ? "critical" : "info",
    module: "trading",
  });
  emit();
}

export function setParticipantTaxStatus(
  traderId: string,
  traderName: string,
  taxFormStatus: TaxFormStatus,
) {
  state.overrides[traderId] = {
    ...state.overrides[traderId],
    taxFormOverride: taxFormStatus,
  };
  recordAudit({
    action: "trader.tax_form.update",
    entity: "trader",
    entityId: traderId,
    summary: `Updated tax form compliance for ${traderName} to ${taxFormStatus}`,
    module: "trading",
  });
  emit();
}

export function addParticipantCrmNote(
  traderId: string,
  traderName: string,
  note: Omit<ParticipantCrmNote, "id" | "at">,
) {
  const existing = state.overrides[traderId]?.notes ?? [];
  const created: ParticipantCrmNote = {
    id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    ...note,
  };
  state.overrides[traderId] = {
    ...state.overrides[traderId],
    notes: [created, ...existing],
  };
  recordAudit({
    action: "trader.note.add",
    entity: "trader",
    entityId: traderId,
    summary: `Added ${note.category} note on ${traderName}: ${note.body.slice(0, 80)}`,
    module: "trading",
  });
  emit();
}
