"use client";

/**
 * Persistent Operational Store for the Instrument Specs & Dealing Desk
 * (`pfaas:demo:instrument-specs-ops`).
 *
 * Persists deep execution metadata (lot steps, stop/freeze levels, rollover
 * schedules, MT5/cTrader/TradeLocker symbol aliases), the actual last-synced
 * baseline snapshot for accurate diffs/discard, and version release history.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import type {
  InstrumentDeepMeta,
  InstrumentSpecRow,
  SpecVersionSnapshot,
} from "@/modules/trading/instrument-specs-logic";

const SLOT = "instrument-specs-ops";

const specRowSchema = z.object({
  id: z.string(),
  group: z.string(),
  instruments: z.string(),
  assetClass: z.enum(["FX", "Metals", "Indices", "Crypto", "Energy"]),
  spreadMarkupPips: z.number(),
  commissionPerLotUsd: z.number(),
  leverageEval: z.string(),
  leverageFunded: z.string(),
  maxLotCap: z.number(),
  swapFreeEligible: z.boolean(),
  swapFreeAdminFeeUsd: z.number(),
  weekendHolding: z.boolean(),
  newsEmbargoMins: z.number(),
  tradingStatus: z.enum(["active", "close_only", "halted"]),
  bridgeStatus: z.enum(["synced", "pending_sync"]),
});

const deepMetaSchema = z.object({
  minLot: z.number(),
  lotStep: z.number(),
  maxTotalOpenLots: z.number(),
  stopLevelPts: z.number(),
  freezeLevelPts: z.number(),
  maxSlippagePips: z.number(),
  contractSize: z.number(),
  pipValueUsd: z.number(),
  referencePriceUsd: z.number(),
  swapLongPts: z.number(),
  swapShortPts: z.number(),
  tripleSwapDay: z.enum(["Wednesday", "Friday"]),
  sessionSchedule: z.string(),
  rolloverWindowUtc: z.string(),
  mt5Suffix: z.string(),
  ctraderAlias: z.string(),
  tradelockerAlias: z.string(),
});

const versionSnapshotSchema = z.object({
  version: z.string(),
  syncedAt: z.string(),
  syncedBy: z.string(),
  releaseNote: z.string(),
  changedCount: z.number(),
  targetBridgesOnline: z.number(),
  targetBridgesDegraded: z.number(),
  rows: z.array(specRowSchema),
});

const storeSchema = z.object({
  deepMetaById: z.record(z.string(), deepMetaSchema),
  baselineRows: z.array(specRowSchema).nullable(),
  versionHistory: z.array(versionSnapshotSchema),
});

interface StoreShape {
  deepMetaById: Record<string, InstrumentDeepMeta>;
  baselineRows: InstrumentSpecRow[] | null;
  versionHistory: SpecVersionSnapshot[];
}

const DEFAULT_STATE: StoreShape = {
  deepMetaById: {
    "fx-majors": {
      minLot: 0.01,
      lotStep: 0.01,
      maxTotalOpenLots: 100,
      stopLevelPts: 2,
      freezeLevelPts: 0,
      maxSlippagePips: 1.5,
      contractSize: 100_000,
      pipValueUsd: 10,
      referencePriceUsd: 1.085,
      swapLongPts: -6.2,
      swapShortPts: 1.8,
      tripleSwapDay: "Wednesday",
      sessionSchedule: "Sun 22:00 – Fri 22:00 UTC",
      rolloverWindowUtc: "21:55–22:05 UTC",
      mt5Suffix: ".pro",
      ctraderAlias: "FX_MAJ_RAW",
      tradelockerAlias: "fx-majors",
    },
    "fx-minors": {
      minLot: 0.01,
      lotStep: 0.01,
      maxTotalOpenLots: 75,
      stopLevelPts: 4,
      freezeLevelPts: 1,
      maxSlippagePips: 2.0,
      contractSize: 100_000,
      pipValueUsd: 10,
      referencePriceUsd: 1.24,
      swapLongPts: -8.1,
      swapShortPts: 1.2,
      tripleSwapDay: "Wednesday",
      sessionSchedule: "Sun 22:00 – Fri 22:00 UTC",
      rolloverWindowUtc: "21:55–22:05 UTC",
      mt5Suffix: ".pro",
      ctraderAlias: "FX_MIN_RAW",
      tradelockerAlias: "fx-minors",
    },
    metals: {
      minLot: 0.01,
      lotStep: 0.01,
      maxTotalOpenLots: 50,
      stopLevelPts: 10,
      freezeLevelPts: 5,
      maxSlippagePips: 2.5,
      contractSize: 100,
      pipValueUsd: 10,
      referencePriceUsd: 2650,
      swapLongPts: -28.4,
      swapShortPts: 9.2,
      tripleSwapDay: "Wednesday",
      sessionSchedule: "Sun 23:00 – Fri 22:00 UTC",
      rolloverWindowUtc: "21:55–23:00 UTC",
      mt5Suffix: ".pro",
      ctraderAlias: "XAU_PRO",
      tradelockerAlias: "metals-pro",
    },
    indices: {
      minLot: 0.1,
      lotStep: 0.1,
      maxTotalOpenLots: 60,
      stopLevelPts: 15,
      freezeLevelPts: 5,
      maxSlippagePips: 3.0,
      contractSize: 10,
      pipValueUsd: 10,
      referencePriceUsd: 19_500,
      swapLongPts: -18.0,
      swapShortPts: -4.5,
      tripleSwapDay: "Friday",
      sessionSchedule: "Sun 23:00 – Fri 21:45 UTC",
      rolloverWindowUtc: "21:45–23:00 UTC",
      mt5Suffix: ".idx",
      ctraderAlias: "IDX_CFD",
      tradelockerAlias: "idx-cash",
    },
    crypto: {
      minLot: 0.01,
      lotStep: 0.01,
      maxTotalOpenLots: 20,
      stopLevelPts: 50,
      freezeLevelPts: 10,
      maxSlippagePips: 8.0,
      contractSize: 1,
      pipValueUsd: 1,
      referencePriceUsd: 92_000,
      swapLongPts: -45.0,
      swapShortPts: -15.0,
      tripleSwapDay: "Friday",
      sessionSchedule: "24/7 Continuous",
      rolloverWindowUtc: "00:00–00:02 UTC",
      mt5Suffix: ".cry",
      ctraderAlias: "CRYPTO_247",
      tradelockerAlias: "crypto-cfd",
    },
    energy: {
      minLot: 0.05,
      lotStep: 0.05,
      maxTotalOpenLots: 40,
      stopLevelPts: 10,
      freezeLevelPts: 5,
      maxSlippagePips: 2.5,
      contractSize: 1000,
      pipValueUsd: 10,
      referencePriceUsd: 72,
      swapLongPts: -12.5,
      swapShortPts: 3.2,
      tripleSwapDay: "Friday",
      sessionSchedule: "Sun 23:00 – Fri 22:00 UTC",
      rolloverWindowUtc: "21:55–23:00 UTC",
      mt5Suffix: ".cmd",
      ctraderAlias: "OIL_SPOT",
      tradelockerAlias: "energy-spot",
    },
  },
  baselineRows: null,
  versionHistory: [
    {
      version: "v4.12.3",
      syncedAt: "2026-12-28T16:40:00.000Z",
      syncedBy: "Dealing Desk",
      releaseNote: "Tightened XAUUSD spread markup & raised news embargo to ±5 min before NFP",
      changedCount: 2,
      targetBridgesOnline: 3,
      targetBridgesDegraded: 1,
      rows: [],
    },
    {
      version: "v4.12.2",
      syncedAt: "2026-12-21T09:15:00.000Z",
      syncedBy: "Risk Operations",
      releaseNote: "Reduced Crypto funded leverage cap to 1:2 across all active servers",
      changedCount: 1,
      targetBridgesOnline: 4,
      targetBridgesDegraded: 0,
      rows: [],
    },
  ],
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

export function useInstrumentSpecsOpsVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
    () => 0,
  );
}

export function getInstrumentSpecsOpsState(): StoreShape {
  return state;
}

export function ensureBaseline(rows: InstrumentSpecRow[]): void {
  if (state.baselineRows === null && rows.length > 0) {
    commit({
      ...state,
      baselineRows: rows.map((r) => ({ ...r, bridgeStatus: "synced" })),
      versionHistory: state.versionHistory.map((h, i) =>
        i === 0 && h.rows.length === 0
          ? { ...h, rows: rows.map((r) => ({ ...r, bridgeStatus: "synced" })) }
          : h,
      ),
    });
  }
}

export function updateGroupDeepMeta(
  groupId: string,
  meta: InstrumentDeepMeta,
  actor: string,
): void {
  commit({
    ...state,
    deepMetaById: {
      ...state.deepMetaById,
      [groupId]: meta,
    },
  });
  recordAudit({
    action: "Updated deep execution spec metadata",
    entity: "instrument-spec",
    entityId: groupId,
    module: "trading",
    severity: "info",
    summary: `Updated lot/stop/swap/alias specs for ${groupId} by ${actor} (MT5: ${meta.mt5Suffix}, open cap: ${meta.maxTotalOpenLots})`,
  });
}

export function recordSyncedSpecVersion(snapshot: SpecVersionSnapshot): void {
  commit({
    ...state,
    baselineRows: snapshot.rows.map((r) => ({ ...r, bridgeStatus: "synced" })),
    versionHistory: [snapshot, ...state.versionHistory].slice(0, 25),
  });
}
