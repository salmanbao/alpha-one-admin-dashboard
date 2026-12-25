"use client";

/**
 * Trader Disputes Store — reactive adjudication history linked to payout-store.ts.
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

export type DisputeOutcome = "uphold-trader" | "affirm-firm" | "split-adjustment";

export interface DisputeResolutionRecord {
  id: string;
  payoutId: string;
  reference: string;
  outcome: DisputeOutcome;
  note: string;
  splitAdjustmentUsd?: number;
  resolvedBy: string;
  resolvedAt: string;
}

const STORAGE_KEY = "pfaas:platform-admin:trader-disputes:v1";
const LEGACY_KEY = "pfaas.disputes.resolutions";

function loadResolutions(): Record<string, DisputeResolutionRecord[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, DisputeResolutionRecord[]>;
      return parsed && typeof parsed === "object" ? parsed : {};
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Record<
        string,
        { outcome: DisputeOutcome; note: string; resolvedBy: string; resolvedAt: string }
      >;
      const migrated: Record<string, DisputeResolutionRecord[]> = {};
      for (const [k, v] of Object.entries(legacy)) {
        migrated[k] = [
          {
            id: `dsp-mig-${k}`,
            payoutId: k,
            reference: k,
            outcome: v.outcome,
            note: v.note,
            resolvedBy: v.resolvedBy,
            resolvedAt: v.resolvedAt,
          },
        ];
      }
      return migrated;
    }
    return {};
  } catch {
    return {};
  }
}

let cached: Record<string, DisputeResolutionRecord[]> = loadResolutions();
const listeners = new Set<() => void>();
let bound = false;

const SERVER_EMPTY: Record<string, DisputeResolutionRecord[]> = {};

function subscribe(cb: () => void) {
  if (!bound && typeof window !== "undefined") {
    bound = true;
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY || e.key === null) {
        cached = loadResolutions();
        listeners.forEach((l) => l());
      }
    });
  }
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function write(next: Record<string, DisputeResolutionRecord[]>) {
  cached = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  listeners.forEach((l) => l());
}

export function useDisputeResolutions(): Record<string, DisputeResolutionRecord[]> {
  return useSyncExternalStore(
    subscribe,
    () => cached,
    () => SERVER_EMPTY,
  );
}

export function recordDisputeResolution(input: {
  payoutId: string;
  reference: string;
  tenantId: string;
  outcome: DisputeOutcome;
  note: string;
  splitAdjustmentUsd?: number;
  resolvedBy: string;
}): DisputeResolutionRecord {
  const entry: DisputeResolutionRecord = {
    id: `dsp-${Date.now().toString(36)}`,
    payoutId: input.payoutId,
    reference: input.reference,
    outcome: input.outcome,
    note: input.note.trim(),
    splitAdjustmentUsd: input.splitAdjustmentUsd,
    resolvedBy: input.resolvedBy,
    resolvedAt: new Date().toISOString(),
  };
  const existing = cached[input.payoutId] ?? [];
  write({
    ...cached,
    [input.payoutId]: [entry, ...existing],
  });
  recordAudit({
    actor: input.resolvedBy,
    action: `dispute.adjudicated_${input.outcome}`,
    target: input.reference,
    tenantId: input.tenantId,
    severity: input.outcome === "uphold-trader" ? "warning" : "info",
    detail: `Adjudicated dispute on ${input.reference} (${input.outcome}${input.splitAdjustmentUsd ? `, adj $${input.splitAdjustmentUsd.toLocaleString()}` : ""}): ${entry.note}`,
  });
  return entry;
}
