"use client";

/**
 * Persistent Operational Store for the Failed Challenges & Win-Back Desk
 * (`pfaas:demo:failed-challenges-ops`).
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import {
  generateSingleUseCoupon,
  type FailedChallengeOpsMeta,
  type FailedChallengeRecord,
} from "@/modules/challenges/failed-challenges-logic";

const SLOT = "failed-challenges-ops";

const metaSchema = z.object({
  outreachStatus: z.enum([
    "uncontacted",
    "coupon_sent",
    "free_retry_issued",
    "campaign_enrolled",
    "appeal_open",
    "suppressed",
  ]),
  couponCode: z.string().optional(),
  discountPct: z.number().optional(),
  campaignName: z.string().optional(),
  contactedAt: z.string().optional(),
  contactedBy: z.string().optional(),
  suppressionReason: z.string().optional(),
  appealRef: z.string().optional(),
  appealNote: z.string().optional(),
});

const storeSchema = z.object({
  metaById: z.record(z.string(), metaSchema),
});

interface StoreShape {
  metaById: Record<string, FailedChallengeOpsMeta>;
}

const DEFAULT_STATE: StoreShape = {
  metaById: {},
};

const listeners = new Set<() => void>();
let version = 0;

let state: StoreShape = loadDemoState(SLOT, storeSchema, DEFAULT_STATE) as StoreShape;

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

export function useFailedChallengesOpsVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
    () => 0,
  );
}

export function getFailedChallengesOpsState(): StoreShape {
  return state;
}

export function recordWinBackOffer(
  id: string,
  input: {
    traderName: string;
    campaignName: string;
    discountPct: number;
    note?: string;
  },
  actor: string,
): string {
  const couponCode = generateSingleUseCoupon(input.discountPct, `${id}${Date.now().toString(36)}`);
  const status: FailedChallengeOpsMeta["outreachStatus"] =
    input.discountPct >= 100
      ? "free_retry_issued"
      : input.discountPct > 0
      ? "coupon_sent"
      : "campaign_enrolled";

  commit({
    metaById: {
      ...state.metaById,
      [id]: {
        outreachStatus: status,
        couponCode,
        discountPct: input.discountPct,
        campaignName: input.campaignName,
        contactedAt: new Date().toISOString(),
        contactedBy: actor,
      },
    },
  });

  recordAudit({
    action: "Issued failed-challenge win-back offer",
    entity: "challenge",
    entityId: id,
    module: "challenges",
    severity: "info",
    summary: `${input.traderName} enrolled in "${input.campaignName}" (${input.discountPct}% off · code ${couponCode})${input.note ? ` — ${input.note}` : ""}`,
  });

  return couponCode;
}

export function recordBulkWinBackOffers(
  records: readonly FailedChallengeRecord[],
  input: { campaignName: string; discountPct: number },
  actor: string,
): number {
  const nextMeta = { ...state.metaById };
  const nowIso = new Date().toISOString();

  records.forEach((r, idx) => {
    const couponCode = generateSingleUseCoupon(input.discountPct, `${r.id}${idx}`);
    const status: FailedChallengeOpsMeta["outreachStatus"] =
      input.discountPct >= 100 ? "free_retry_issued" : "coupon_sent";
    nextMeta[r.id] = {
      outreachStatus: status,
      couponCode,
      discountPct: input.discountPct,
      campaignName: input.campaignName,
      contactedAt: nowIso,
      contactedBy: actor,
    };
  });

  commit({ metaById: nextMeta });

  recordAudit({
    action: "Sent bulk win-back retry offers",
    entity: "challenge",
    entityId: `batch-${Date.now().toString(36)}`,
    module: "challenges",
    severity: "info",
    summary: `Issued ${records.length} single-use offer(s) under "${input.campaignName}" (${input.discountPct}% off) by ${actor}`,
  });

  return records.length;
}

export function suppressFailedTrader(
  id: string,
  traderName: string,
  reason: string,
  actor: string,
): void {
  commit({
    metaById: {
      ...state.metaById,
      [id]: {
        outreachStatus: "suppressed",
        suppressionReason: reason,
        contactedAt: new Date().toISOString(),
        contactedBy: actor,
      },
    },
  });
  recordAudit({
    action: "Suppressed failed trader from win-back offers",
    entity: "challenge",
    entityId: id,
    module: "challenges",
    severity: "warning",
    summary: `Suppressed ${traderName} — ${reason}`,
  });
}

export function unsuppressFailedTrader(
  id: string,
  traderName: string,
  actor: string,
): void {
  const nextMeta = { ...state.metaById };
  delete nextMeta[id];
  commit({ metaById: nextMeta });
  recordAudit({
    action: "Removed win-back suppression",
    entity: "challenge",
    entityId: id,
    module: "challenges",
    severity: "info",
    summary: `Restored win-back eligibility for ${traderName} by ${actor}`,
  });
}

export function openBreachAppeal(
  id: string,
  traderName: string,
  note: string,
  actor: string,
): string {
  const appealRef = `APL-${Date.now().toString().slice(-5)}`;
  commit({
    metaById: {
      ...state.metaById,
      [id]: {
        ...state.metaById[id],
        outreachStatus: "appeal_open",
        appealRef,
        appealNote: note,
        contactedAt: new Date().toISOString(),
        contactedBy: actor,
      },
    },
  });
  recordAudit({
    action: "Opened failed-evaluation breach appeal",
    entity: "challenge",
    entityId: id,
    module: "challenges",
    severity: "warning",
    summary: `${appealRef} opened for ${traderName} — ${note}`,
  });
  return appealRef;
}
