/**
 * Pure Instrument Specs, Execution Economics & Bridge Release Engine
 *
 * Zero React, DOM, or store imports so unit tests run cleanly under `bun test`
 * and `node:test`.
 */

export type AssetClass = "FX" | "Metals" | "Indices" | "Crypto" | "Energy";
export type TradingMode = "active" | "close_only" | "halted";

export interface InstrumentSpecRow {
  id: string;
  group: string;
  instruments: string;
  assetClass: AssetClass;
  spreadMarkupPips: number;
  commissionPerLotUsd: number;
  leverageEval: string;
  leverageFunded: string;
  maxLotCap: number;
  swapFreeEligible: boolean;
  swapFreeAdminFeeUsd: number;
  weekendHolding: boolean;
  newsEmbargoMins: number;
  tradingStatus: TradingMode;
  bridgeStatus: "synced" | "pending_sync";
}

export interface InstrumentDeepMeta {
  minLot: number;
  lotStep: number;
  maxTotalOpenLots: number;
  stopLevelPts: number;
  freezeLevelPts: number;
  maxSlippagePips: number;
  contractSize: number;
  pipValueUsd: number;
  referencePriceUsd: number;
  swapLongPts: number;
  swapShortPts: number;
  tripleSwapDay: "Wednesday" | "Friday";
  sessionSchedule: string;
  rolloverWindowUtc: string;
  mt5Suffix: string;
  ctraderAlias: string;
  tradelockerAlias: string;
}

export interface SpecDiffItem {
  groupId: string;
  groupName: string;
  field: string;
  before: string;
  after: string;
  severity: "info" | "warning" | "critical";
}

export interface SpecHealthFlag {
  id: string;
  groupId: string;
  groupName: string;
  severity: "critical" | "warning";
  code: string;
  message: string;
}

export interface BridgeTargetSummary {
  id: string;
  name: string;
  platform: string;
  region: string;
  status: "online" | "degraded" | "offline";
}

export interface SpecVersionSnapshot {
  version: string;
  syncedAt: string;
  syncedBy: string;
  releaseNote: string;
  changedCount: number;
  targetBridgesOnline: number;
  targetBridgesDegraded: number;
  rows: InstrumentSpecRow[];
}

export const DEFAULT_DEEP_META_BY_ASSET: Record<AssetClass, InstrumentDeepMeta> = {
  FX: {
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
    ctraderAlias: "FX_RAW",
    tradelockerAlias: "fx-raw",
  },
  Metals: {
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
  Indices: {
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
  Crypto: {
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
  Energy: {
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
};

export function getEffectiveDeepMeta(
  row: InstrumentSpecRow,
  metaById: Record<string, InstrumentDeepMeta>,
): InstrumentDeepMeta {
  return metaById[row.id] ?? { ...DEFAULT_DEEP_META_BY_ASSET[row.assetClass] };
}

export function parseLeverageRatio(leverage: string): number {
  const match = /:\s*(\d+(?:\.\d+)?)/.exec(leverage);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  const direct = Number(leverage);
  return Number.isFinite(direct) && direct > 0 ? direct : 1;
}

export function computeAllInCostPerLot(
  row: InstrumentSpecRow,
  meta: InstrumentDeepMeta,
): {
  spreadCostUsd: number;
  commissionUsd: number;
  totalCostUsd: number;
  effectivePips: number;
} {
  const spreadCostUsd = Number((row.spreadMarkupPips * meta.pipValueUsd).toFixed(2));
  const commissionUsd = Number(row.commissionPerLotUsd.toFixed(2));
  const totalCostUsd = Number((spreadCostUsd + commissionUsd).toFixed(2));
  const effectivePips =
    meta.pipValueUsd > 0 ? Number((totalCostUsd / meta.pipValueUsd).toFixed(2)) : 0;

  return { spreadCostUsd, commissionUsd, totalCostUsd, effectivePips };
}

export function simulateExecutionImpact(input: {
  row: InstrumentSpecRow;
  meta: InstrumentDeepMeta;
  accountSizeUsd: number;
  lots: number;
  monthlyLotVolume: number;
}): {
  notionalUsd: number;
  evalMarginUsd: number;
  evalMarginPct: number;
  fundedMarginUsd: number;
  fundedMarginPct: number;
  roundTurnCostUsd: number;
  estMonthlyMarkupRevenueUsd: number;
  exceedsTicketCap: boolean;
  exceedsOpenCap: boolean;
} {
  const safeLots = Math.max(0, Number.isFinite(input.lots) ? input.lots : 0);
  const safeAccount = Math.max(1, Number.isFinite(input.accountSizeUsd) ? input.accountSizeUsd : 100_000);
  const safeMonthlyVol = Math.max(0, Number.isFinite(input.monthlyLotVolume) ? input.monthlyLotVolume : 0);

  const notionalUsd = safeLots * input.meta.contractSize * input.meta.referencePriceUsd;
  const evalLev = parseLeverageRatio(input.row.leverageEval);
  const fundedLev = parseLeverageRatio(input.row.leverageFunded);
  const evalMarginUsd = notionalUsd / evalLev;
  const fundedMarginUsd = notionalUsd / fundedLev;
  const evalMarginPct = (evalMarginUsd / safeAccount) * 100;
  const fundedMarginPct = (fundedMarginUsd / safeAccount) * 100;

  const costPerLot = computeAllInCostPerLot(input.row, input.meta).totalCostUsd;
  const roundTurnCostUsd = costPerLot * safeLots;
  const estMonthlyMarkupRevenueUsd = costPerLot * safeMonthlyVol;

  return {
    notionalUsd: Number(notionalUsd.toFixed(2)),
    evalMarginUsd: Number(evalMarginUsd.toFixed(2)),
    evalMarginPct: Number(evalMarginPct.toFixed(1)),
    fundedMarginUsd: Number(fundedMarginUsd.toFixed(2)),
    fundedMarginPct: Number(fundedMarginPct.toFixed(1)),
    roundTurnCostUsd: Number(roundTurnCostUsd.toFixed(2)),
    estMonthlyMarkupRevenueUsd: Number(estMonthlyMarkupRevenueUsd.toFixed(2)),
    exceedsTicketCap: safeLots > input.row.maxLotCap,
    exceedsOpenCap: safeLots > input.meta.maxTotalOpenLots,
  };
}

export function auditInstrumentSpecs(
  rows: readonly InstrumentSpecRow[],
  metaById: Record<string, InstrumentDeepMeta>,
  bridges: readonly BridgeTargetSummary[],
): SpecHealthFlag[] {
  const flags: SpecHealthFlag[] = [];

  for (const row of rows) {
    const evalLev = parseLeverageRatio(row.leverageEval);
    const fundedLev = parseLeverageRatio(row.leverageFunded);
    const meta = getEffectiveDeepMeta(row, metaById);

    if (fundedLev > evalLev) {
      flags.push({
        id: `${row.id}:funded_gt_eval`,
        groupId: row.id,
        groupName: row.group,
        severity: "critical",
        code: "funded_leverage_exceeds_eval",
        message: `${row.group}: funded leverage (${row.leverageFunded}) exceeds evaluation leverage (${row.leverageEval}).`,
      });
    }

    if (row.assetClass === "Crypto" && (evalLev > 10 || fundedLev > 10)) {
      flags.push({
        id: `${row.id}:high_crypto_lev`,
        groupId: row.id,
        groupName: row.group,
        severity: "warning",
        code: "high_risk_asset_leverage",
        message: `${row.group}: Crypto leverage above 1:10 increases gap liquidation risk.`,
      });
    } else if (
      (row.assetClass === "Metals" || row.assetClass === "Indices" || row.assetClass === "Energy") &&
      (evalLev > 50 || fundedLev > 50)
    ) {
      flags.push({
        id: `${row.id}:high_nonfx_lev`,
        groupId: row.id,
        groupName: row.group,
        severity: "warning",
        code: "high_risk_asset_leverage",
        message: `${row.group}: ${row.assetClass} leverage above 1:50 exceeds typical prop-firm risk caps.`,
      });
    }

    if (row.maxLotCap > meta.maxTotalOpenLots) {
      flags.push({
        id: `${row.id}:ticket_gt_open`,
        groupId: row.id,
        groupName: row.group,
        severity: "warning",
        code: "ticket_cap_exceeds_open_cap",
        message: `${row.group}: single-ticket cap (${row.maxLotCap}) exceeds total open lot cap (${meta.maxTotalOpenLots}).`,
      });
    }

    if (
      (row.assetClass === "Metals" || row.assetClass === "Indices" || row.assetClass === "Energy") &&
      row.newsEmbargoMins === 0 &&
      row.tradingStatus === "active"
    ) {
      flags.push({
        id: `${row.id}:zero_news`,
        groupId: row.id,
        groupName: row.group,
        severity: "warning",
        code: "zero_news_embargo_volatile",
        message: `${row.group}: active volatile asset class has no news embargo buffer configured.`,
      });
    }

    if (row.tradingStatus !== "active") {
      flags.push({
        id: `${row.id}:restricted_mode`,
        groupId: row.id,
        groupName: row.group,
        severity: "warning",
        code: "group_halted_or_close_only",
        message: `${row.group}: currently set to ${row.tradingStatus.replace("_", "-").toUpperCase()}.`,
      });
    }
  }

  const unhealthy = bridges.filter((b) => b.status !== "online");
  if (unhealthy.length > 0) {
    flags.push({
      id: "infra:degraded_bridges",
      groupId: "infra",
      groupName: "Bridge Fleet",
      severity: "warning",
      code: "degraded_bridge_target",
      message: `${unhealthy.length} bridge target(s) not online: ${unhealthy.map((b) => `${b.name} (${b.status})`).join(", ")}.`,
    });
  }

  return flags;
}

const TRACKED_DIFF_FIELDS: {
  key: keyof InstrumentSpecRow;
  label: string;
}[] = [
  { key: "tradingStatus", label: "Execution Mode" },
  { key: "spreadMarkupPips", label: "Spread Markup (pips)" },
  { key: "commissionPerLotUsd", label: "Commission ($/lot)" },
  { key: "leverageEval", label: "Eval Leverage" },
  { key: "leverageFunded", label: "Funded Leverage" },
  { key: "maxLotCap", label: "Max Lot Cap" },
  { key: "swapFreeEligible", label: "Swap-Free Eligible" },
  { key: "swapFreeAdminFeeUsd", label: "Swap-Free Fee ($/lot)" },
  { key: "weekendHolding", label: "Weekend Holding" },
  { key: "newsEmbargoMins", label: "News Embargo (min)" },
];

export function computeSpecDiffs(
  baseline: readonly InstrumentSpecRow[],
  current: readonly InstrumentSpecRow[],
): SpecDiffItem[] {
  const baseById = new Map(baseline.map((r) => [r.id, r]));
  const curById = new Map(current.map((r) => [r.id, r]));
  const diffs: SpecDiffItem[] = [];

  for (const row of current) {
    const prev = baseById.get(row.id);
    if (!prev) {
      diffs.push({
        groupId: row.id,
        groupName: row.group,
        field: "Group Added",
        before: "—",
        after: `${row.assetClass} · ${row.maxLotCap} max lots`,
        severity: "info",
      });
      continue;
    }

    for (const f of TRACKED_DIFF_FIELDS) {
      const beforeVal = prev[f.key];
      const afterVal = row[f.key];
      if (beforeVal === afterVal) continue;

      let severity: SpecDiffItem["severity"] = "info";
      if (
        f.key === "tradingStatus" &&
        (afterVal === "halted" || afterVal === "close_only")
      ) {
        severity = "critical";
      } else if (
        f.key === "leverageFunded" &&
        parseLeverageRatio(String(afterVal)) > parseLeverageRatio(String(beforeVal))
      ) {
        severity = "critical";
      } else if (
        f.key === "spreadMarkupPips" ||
        f.key === "commissionPerLotUsd" ||
        f.key === "maxLotCap" ||
        f.key === "newsEmbargoMins"
      ) {
        severity = "warning";
      }

      diffs.push({
        groupId: row.id,
        groupName: row.group,
        field: f.label,
        before: String(beforeVal),
        after: String(afterVal),
        severity,
      });
    }
  }

  for (const prev of baseline) {
    if (!curById.has(prev.id)) {
      diffs.push({
        groupId: prev.id,
        groupName: prev.group,
        field: "Group Removed",
        before: prev.group,
        after: "Deleted",
        severity: "critical",
      });
    }
  }

  return diffs;
}

export function validateDeepMeta(meta: InstrumentDeepMeta): string | null {
  if (!Number.isFinite(meta.minLot) || meta.minLot <= 0) {
    return "Minimum lot size must be greater than 0.";
  }
  if (!Number.isFinite(meta.lotStep) || meta.lotStep <= 0) {
    return "Lot step must be greater than 0.";
  }
  if (!Number.isFinite(meta.maxTotalOpenLots) || meta.maxTotalOpenLots < 1) {
    return "Max total open lots must be at least 1.";
  }
  if (!Number.isFinite(meta.stopLevelPts) || meta.stopLevelPts < 0) {
    return "Stop level points cannot be negative.";
  }
  if (!Number.isFinite(meta.freezeLevelPts) || meta.freezeLevelPts < 0) {
    return "Freeze level points cannot be negative.";
  }
  if (!Number.isFinite(meta.maxSlippagePips) || meta.maxSlippagePips < 0) {
    return "Max slippage pips cannot be negative.";
  }
  if (!Number.isFinite(meta.contractSize) || meta.contractSize <= 0) {
    return "Contract size must be greater than 0.";
  }
  if (!Number.isFinite(meta.pipValueUsd) || meta.pipValueUsd <= 0) {
    return "Pip value (USD) must be greater than 0.";
  }
  return null;
}

export function validateBridgePushInput(input: {
  releaseNote: string;
  hasCriticalDiff: boolean;
  typedConfirm: string;
  nextVersion: string;
}): string | null {
  if (input.releaseNote.trim().length < 8) {
    return "Enter a release note or ticket reference (minimum 8 characters) before pushing to bridges.";
  }
  if (input.hasCriticalDiff) {
    const expected = `PUSH ${input.nextVersion.toUpperCase()}`;
    if (input.typedConfirm.trim().toUpperCase() !== expected) {
      return `Critical spec changes detected. Type "${expected}" to confirm live bridge rollout.`;
    }
  }
  return null;
}

export function applyHighImpactNewsPreset(
  rows: readonly InstrumentSpecRow[],
): InstrumentSpecRow[] {
  return rows.map((row) => {
    if (row.assetClass === "Crypto") return row;
    const nextMins = Math.max(row.newsEmbargoMins, 5);
    if (nextMins === row.newsEmbargoMins) return row;
    return { ...row, newsEmbargoMins: nextMins, bridgeStatus: "pending_sync" };
  });
}

export function applyWeekendFlatPreset(
  rows: readonly InstrumentSpecRow[],
): InstrumentSpecRow[] {
  return rows.map((row) => {
    if (!row.weekendHolding && row.tradingStatus === "active") {
      return { ...row, tradingStatus: "close_only", bridgeStatus: "pending_sync" };
    }
    return row;
  });
}

export function restoreAllActivePreset(
  rows: readonly InstrumentSpecRow[],
): InstrumentSpecRow[] {
  return rows.map((row) => {
    if (row.tradingStatus !== "active") {
      return { ...row, tradingStatus: "active", bridgeStatus: "pending_sync" };
    }
    return row;
  });
}

export function buildInstrumentSpecsAuditCsvRows(
  rows: readonly InstrumentSpecRow[],
  metaById: Record<string, InstrumentDeepMeta>,
): Record<string, string | number>[] {
  return rows.map((row) => {
    const meta = getEffectiveDeepMeta(row, metaById);
    const cost = computeAllInCostPerLot(row, meta);
    return {
      symbol_group: row.group,
      asset_class: row.assetClass,
      instruments: row.instruments,
      trading_mode: row.tradingStatus,
      spread_markup_pips: row.spreadMarkupPips,
      commission_per_lot_usd: row.commissionPerLotUsd,
      all_in_cost_usd_per_lot: cost.totalCostUsd,
      leverage_eval: row.leverageEval,
      leverage_funded: row.leverageFunded,
      max_ticket_lots: row.maxLotCap,
      max_total_open_lots: meta.maxTotalOpenLots,
      min_lot: meta.minLot,
      lot_step: meta.lotStep,
      stop_level_pts: meta.stopLevelPts,
      freeze_level_pts: meta.freezeLevelPts,
      max_slippage_pips: meta.maxSlippagePips,
      swap_free: row.swapFreeEligible ? "Yes" : "No",
      swap_free_fee_usd: row.swapFreeAdminFeeUsd,
      swap_long_pts: meta.swapLongPts,
      swap_short_pts: meta.swapShortPts,
      triple_swap_day: meta.tripleSwapDay,
      weekend_holding: row.weekendHolding ? "Allowed" : "Flat",
      news_embargo_mins: row.newsEmbargoMins,
      mt5_suffix: meta.mt5Suffix,
      ctrader_alias: meta.ctraderAlias,
      tradelocker_alias: meta.tradelockerAlias,
      session_schedule: meta.sessionSchedule,
      bridge_status: row.bridgeStatus,
    };
  });
}
