/**
 * Pure Domain Logic for the A-Book Copy-Mirroring & Hedge Desk Studio
 * (`?view=copy-mirroring`).
 *
 * Zero React, DOM, or runtime store imports — directly testable via `bun test`.
 *
 * Encodes institutional prop-firm A-Book / hedge-desk operations:
 * - Follow vs Reverse (Fade) mirroring direction
 * - Global Emergency Kill Switch & Firm-Wide Circuit Breakers
 * - Editable daily risk cap, slippage cap, multiplier (0.25x..2.5x), and
 *   per-trader execution guards (max lot/trade, skip news, min signal hold,
 *   auto-pause drawdown %, excluded symbols)
 * - Realized Live LP P&L vs. Sim P&L tracking error / slippage drag
 * - LP Venue Margin Utilization & Latency Health
 * - Cross-trader Net Symbol Exposure & Natural Internal Offset %
 * - Deterministic Sim-vs-LP Copy Execution Blotter
 */

import type {
  CopyMirrorTraderRule,
  MirroredRiskPreview,
} from "@pfaas/platform-core";

export type MirrorDirection = "follow" | "reverse";
export type LpTargetVenue = CopyMirrorTraderRule["lpTarget"];

export const MULTIPLIER_STEPS = [
  0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5,
] as const;

export const LP_TARGETS: LpTargetVenue[] = [
  "PrimeXM-LD4",
  "LMAX-NY4",
  "OneZero-TY3",
  "Finalto-LD4",
];

const LP_BASE_LATENCY_MS: Record<LpTargetVenue, number> = {
  "PrimeXM-LD4": 14,
  "LMAX-NY4": 18,
  "OneZero-TY3": 26,
  "Finalto-LD4": 19,
};

const LP_MARGIN_BUDGET_USD: Record<LpTargetVenue, number> = {
  "PrimeXM-LD4": 120_000,
  "LMAX-NY4": 150_000,
  "OneZero-TY3": 80_000,
  "Finalto-LD4": 100_000,
};

export interface CopyExecutionGuard {
  direction: MirrorDirection;
  maxLotPerTrade: number;
  skipNewsWindows: boolean;
  minSignalHoldSec: number;
  autoPauseOnDrawdownPct: number;
  excludedSymbols: string[];
}

export interface GlobalMirrorDeskConfig {
  masterKillSwitchActive: boolean;
  killSwitchReason: string | null;
  firmDailyLossStopUsd: number;
  firmMaxGrossNotionalUsd: number;
  autoCutMinSharpe: number;
  autoCutSlippageBreachLimit: number;
  defaultSkipNews: boolean;
}

export interface CopyMirrorAuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  severity: "info" | "warning" | "critical";
  summary: string;
  reason?: string;
}

export interface EnrichedMirrorRule extends CopyMirrorTraderRule {
  preview: MirroredRiskPreview;
  guard: CopyExecutionGuard;
  isCustomEnrolled: boolean;
  effectiveEnabled: boolean;
  realizedLivePnlUsd: number;
  trackingErrorUsd: number;
  avgLatencyMs: number;
  avgSlippagePips: number;
  fillRatePct: number;
  slippageBreachAlert: boolean;
  sharpeDecayAlert: boolean;
  primarySymbol: string;
  netDirectionBias: "long" | "short";
}

export interface LpMarginHealth {
  lp: LpTargetVenue;
  activeTraders: number;
  mirroredNotionalUsd: number;
  dailyRiskCapUsd: number;
  marginUsedUsd: number;
  marginBudgetUsd: number;
  marginUtilPct: number;
  avgLatencyMs: number;
  avgSlippagePips: number;
  health: "healthy" | "elevated" | "strained";
}

export interface SymbolNetExposure {
  symbol: string;
  longNotionalUsd: number;
  shortNotionalUsd: number;
  netNotionalUsd: number;
  grossNotionalUsd: number;
  naturalOffsetPct: number;
  activeTraders: number;
}

export interface MirrorBlotterFill {
  id: string;
  timestamp: string;
  traderName: string;
  accountId: string;
  symbol: string;
  direction: MirrorDirection;
  side: "buy" | "sell";
  signalLots: number;
  mirroredLots: number;
  simPrice: number;
  lpPrice: number;
  slippagePips: number;
  latencyMs: number;
  lpTarget: LpTargetVenue;
  status: "Filled" | "Slippage-Skipped" | "Cap-Blocked";
}

export interface DeskSummaryMetrics {
  activeCount: number;
  totalCount: number;
  followCount: number;
  reverseCount: number;
  totalMirroredNotionalUsd: number;
  totalDailyRiskCapUsd: number;
  projectedDailyPnlUsd: number;
  realizedLivePnlUsd: number;
  totalTrackingErrorUsd: number;
  avgSharpe: number;
  avgLatencyMs: number;
  avgSlippagePips: number;
  alertCount: number;
  grossNotionalUtilPct: number;
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function inferPrimarySymbol(style: string, hash: number): string {
  const s = style.toLowerCase();
  if (s.includes("gold") || s.includes("xau")) return "XAUUSD";
  if (s.includes("jpy")) return "USDJPY";
  if (s.includes("nq") || s.includes("index") || s.includes("cme")) return "NAS100";
  if (s.includes("btc") || s.includes("eth") || s.includes("perp")) return "BTCUSD";
  if (s.includes("london") || s.includes("fx")) return "EURUSD";
  const fallbacks = ["EURUSD", "XAUUSD", "NAS100", "GBPUSD", "USDJPY"] as const;
  return fallbacks[hash % fallbacks.length]!;
}

const SYMBOL_BASE_PRICE: Record<string, { price: number; pipSize: number }> = {
  EURUSD: { price: 1.0842, pipSize: 0.0001 },
  GBPUSD: { price: 1.2675, pipSize: 0.0001 },
  USDJPY: { price: 154.32, pipSize: 0.01 },
  XAUUSD: { price: 2642.5, pipSize: 0.1 },
  NAS100: { price: 21420.0, pipSize: 1.0 },
  BTCUSD: { price: 96450.0, pipSize: 1.0 },
};

function computePreviewPure(
  rule: Pick<
    CopyMirrorTraderRule,
    "accountSizeUsd" | "multiplier" | "maxDailyRiskUsd" | "projectedDailyPnlUsd"
  >,
  effectiveEnabled: boolean,
  direction: MirrorDirection,
): MirroredRiskPreview {
  if (!effectiveEnabled || rule.multiplier <= 0) {
    return {
      projectedDailyPnlUsd: 0,
      mirroredExposureUsd: 0,
      riskUtilizationPct: 0,
      status: "Optimal",
    };
  }
  const mirroredExposureUsd = Math.round(rule.accountSizeUsd * rule.multiplier);
  const signedDaily = direction === "reverse" ? -rule.projectedDailyPnlUsd : rule.projectedDailyPnlUsd;
  const projectedDailyPnlUsd = Math.round(signedDaily * rule.multiplier);
  const estimatedDailyVar = mirroredExposureUsd * 0.018;
  const riskUtilizationPct =
    rule.maxDailyRiskUsd > 0
      ? Math.min(100, Math.round((estimatedDailyVar / rule.maxDailyRiskUsd) * 100))
      : 100;
  const status: MirroredRiskPreview["status"] =
    riskUtilizationPct >= 95
      ? "Capped"
      : riskUtilizationPct >= 75
        ? "Elevated"
        : "Optimal";
  return {
    projectedDailyPnlUsd,
    mirroredExposureUsd,
    riskUtilizationPct,
    status,
  };
}

export function createDefaultGlobalMirrorConfig(): GlobalMirrorDeskConfig {
  return {
    masterKillSwitchActive: false,
    killSwitchReason: null,
    firmDailyLossStopUsd: 25_000,
    firmMaxGrossNotionalUsd: 2_500_000,
    autoCutMinSharpe: 1.75,
    autoCutSlippageBreachLimit: 5,
    defaultSkipNews: true,
  };
}

export function createDefaultCopyExecutionGuard(
  rule: CopyMirrorTraderRule,
): CopyExecutionGuard {
  return {
    direction: rule.sharpe < 2.0 ? "reverse" : "follow",
    maxLotPerTrade: Math.max(1, Math.round((rule.accountSizeUsd / 25_000) * 10) / 10),
    skipNewsWindows: true,
    minSignalHoldSec: 15,
    autoPauseOnDrawdownPct: 4.5,
    excludedSymbols: [],
  };
}

export function buildEnrichedMirrorRules(input: {
  platformRules: CopyMirrorTraderRule[];
  customRules: CopyMirrorTraderRule[];
  guardsById: Record<string, Partial<CopyExecutionGuard> | undefined>;
  globalConfig: GlobalMirrorDeskConfig;
}): EnrichedMirrorRule[] {
  const customIds = new Set(input.customRules.map((r) => r.id));
  const combined = [...input.platformRules, ...input.customRules];

  return combined.map((rule) => {
    const hash = stableHash(rule.id);
    const defaultGuard = createDefaultCopyExecutionGuard(rule);
    const guardPatch = input.guardsById[rule.id];
    const guard: CopyExecutionGuard = {
      ...defaultGuard,
      ...guardPatch,
      excludedSymbols: guardPatch?.excludedSymbols ?? defaultGuard.excludedSymbols,
    };

    const effectiveEnabled =
      !input.globalConfig.masterKillSwitchActive && rule.enabled;
    const preview = computePreviewPure(rule, effectiveEnabled, guard.direction);

    const avgLatencyMs =
      LP_BASE_LATENCY_MS[rule.lpTarget] + (hash % 18);
    // Deterministic realistic slippage — surface an alert on index-ish hash hits
    const rawSlippage =
      hash % 5 === 0
        ? rule.slippageCapPips + 0.25
        : Math.max(0.1, rule.slippageCapPips * (0.45 + ((hash % 40) / 100)));
    const avgSlippagePips = Math.round(rawSlippage * 100) / 100;

    const slippageBreachAlert =
      effectiveEnabled && avgSlippagePips > rule.slippageCapPips;
    const sharpeDecayAlert =
      effectiveEnabled && rule.sharpe < input.globalConfig.autoCutMinSharpe;

    const fillRatePct = slippageBreachAlert
      ? 84 + (hash % 8)
      : 95 + (hash % 5);

    const trackingErrorUsd = effectiveEnabled
      ? -Math.round((preview.mirroredExposureUsd * (avgSlippagePips * 0.00018)))
      : 0;
    const realizedLivePnlUsd = effectiveEnabled
      ? preview.projectedDailyPnlUsd + trackingErrorUsd
      : 0;

    const primarySymbol = inferPrimarySymbol(rule.primaryStyle, hash);
    const rawBias: "long" | "short" = hash % 2 === 0 ? "long" : "short";
    const netDirectionBias: "long" | "short" =
      guard.direction === "reverse"
        ? rawBias === "long"
          ? "short"
          : "long"
        : rawBias;

    return {
      ...rule,
      preview,
      guard,
      isCustomEnrolled: customIds.has(rule.id),
      effectiveEnabled,
      realizedLivePnlUsd,
      trackingErrorUsd,
      avgLatencyMs,
      avgSlippagePips,
      fillRatePct,
      slippageBreachAlert,
      sharpeDecayAlert,
      primarySymbol,
      netDirectionBias,
    };
  });
}

export function computeDeskSummaryMetrics(
  rules: EnrichedMirrorRule[],
  globalConfig: GlobalMirrorDeskConfig,
): DeskSummaryMetrics {
  const active = rules.filter((r) => r.effectiveEnabled);
  const activeCount = active.length;
  const followCount = active.filter((r) => r.guard.direction === "follow").length;
  const reverseCount = active.filter((r) => r.guard.direction === "reverse").length;

  const totalMirroredNotionalUsd = active.reduce(
    (sum, r) => sum + r.preview.mirroredExposureUsd,
    0,
  );
  const totalDailyRiskCapUsd = active.reduce(
    (sum, r) => sum + r.maxDailyRiskUsd,
    0,
  );
  const projectedDailyPnlUsd = active.reduce(
    (sum, r) => sum + r.preview.projectedDailyPnlUsd,
    0,
  );
  const realizedLivePnlUsd = active.reduce(
    (sum, r) => sum + r.realizedLivePnlUsd,
    0,
  );
  const totalTrackingErrorUsd = active.reduce(
    (sum, r) => sum + r.trackingErrorUsd,
    0,
  );
  const avgSharpe =
    activeCount > 0
      ? Math.round((active.reduce((s, r) => s + r.sharpe, 0) / activeCount) * 100) / 100
      : 0;
  const avgLatencyMs =
    activeCount > 0
      ? Math.round(active.reduce((s, r) => s + r.avgLatencyMs, 0) / activeCount)
      : 0;
  const avgSlippagePips =
    activeCount > 0
      ? Math.round((active.reduce((s, r) => s + r.avgSlippagePips, 0) / activeCount) * 100) / 100
      : 0;
  const alertCount = active.filter(
    (r) => r.slippageBreachAlert || r.sharpeDecayAlert || r.preview.status === "Capped",
  ).length;

  const grossNotionalUtilPct =
    globalConfig.firmMaxGrossNotionalUsd > 0
      ? Math.min(
          100,
          Math.round(
            (totalMirroredNotionalUsd / globalConfig.firmMaxGrossNotionalUsd) * 1000,
          ) / 10,
        )
      : 0;

  return {
    activeCount,
    totalCount: rules.length,
    followCount,
    reverseCount,
    totalMirroredNotionalUsd,
    totalDailyRiskCapUsd,
    projectedDailyPnlUsd,
    realizedLivePnlUsd,
    totalTrackingErrorUsd,
    avgSharpe,
    avgLatencyMs,
    avgSlippagePips,
    alertCount,
    grossNotionalUtilPct,
  };
}

export function computeLpMarginHealth(rules: EnrichedMirrorRule[]): LpMarginHealth[] {
  return LP_TARGETS.map((lp) => {
    const group = rules.filter((r) => r.lpTarget === lp && r.effectiveEnabled);
    const mirroredNotionalUsd = group.reduce(
      (s, r) => s + r.preview.mirroredExposureUsd,
      0,
    );
    const dailyRiskCapUsd = group.reduce((s, r) => s + r.maxDailyRiskUsd, 0);
    // Approximate prime-broker margin requirement (1:10 institutional pool = 10% notional)
    const marginUsedUsd = Math.round(mirroredNotionalUsd * 0.1);
    const marginBudgetUsd = LP_MARGIN_BUDGET_USD[lp];
    const marginUtilPct =
      marginBudgetUsd > 0
        ? Math.min(100, Math.round((marginUsedUsd / marginBudgetUsd) * 1000) / 10)
        : 0;
    const avgLatencyMs =
      group.length > 0
        ? Math.round(group.reduce((s, r) => s + r.avgLatencyMs, 0) / group.length)
        : LP_BASE_LATENCY_MS[lp];
    const avgSlippagePips =
      group.length > 0
        ? Math.round(
            (group.reduce((s, r) => s + r.avgSlippagePips, 0) / group.length) * 100,
          ) / 100
        : 0;
    const health: LpMarginHealth["health"] =
      marginUtilPct >= 80 || avgLatencyMs >= 40
        ? "strained"
        : marginUtilPct >= 55 || avgLatencyMs >= 28
          ? "elevated"
          : "healthy";

    return {
      lp,
      activeTraders: group.length,
      mirroredNotionalUsd,
      dailyRiskCapUsd,
      marginUsedUsd,
      marginBudgetUsd,
      marginUtilPct,
      avgLatencyMs,
      avgSlippagePips,
      health,
    };
  });
}

export function computeSymbolNetExposure(
  rules: EnrichedMirrorRule[],
): SymbolNetExposure[] {
  const buckets = new Map<
    string,
    { long: number; short: number; traders: Set<string> }
  >();

  for (const r of rules) {
    if (!r.effectiveEnabled) continue;
    const entry = buckets.get(r.primarySymbol) ?? {
      long: 0,
      short: 0,
      traders: new Set<string>(),
    };
    const exposure = r.preview.mirroredExposureUsd;
    if (r.netDirectionBias === "long") entry.long += exposure;
    else entry.short += exposure;
    entry.traders.add(r.id);
    buckets.set(r.primarySymbol, entry);
  }

  return Array.from(buckets.entries())
    .map(([symbol, data]) => {
      const grossNotionalUsd = data.long + data.short;
      const netNotionalUsd = data.long - data.short;
      const offsetAmount = Math.min(data.long, data.short) * 2;
      const naturalOffsetPct =
        grossNotionalUsd > 0
          ? Math.round((offsetAmount / grossNotionalUsd) * 1000) / 10
          : 0;
      return {
        symbol,
        longNotionalUsd: data.long,
        shortNotionalUsd: data.short,
        netNotionalUsd,
        grossNotionalUsd,
        naturalOffsetPct,
        activeTraders: data.traders.size,
      };
    })
    .sort((a, b) => b.grossNotionalUsd - a.grossNotionalUsd);
}

export function generateMirrorBlotterFills(
  rules: EnrichedMirrorRule[],
): MirrorBlotterFill[] {
  const baseMs = Date.parse("2026-12-30T14:00:00.000Z");
  const fills: MirrorBlotterFill[] = [];

  for (const rule of rules) {
    const hash = stableHash(rule.id);
    const meta = SYMBOL_BASE_PRICE[rule.primarySymbol] ?? {
      price: 1.0842,
      pipSize: 0.0001,
    };

    for (let i = 0; i < 2; i += 1) {
      const stepHash = stableHash(`${rule.id}:${i}`);
      const signalLots = Math.max(0.2, Math.round(((stepHash % 45) + 5) / 10 * 10) / 10);
      const rawMirrored = Math.round(signalLots * rule.multiplier * 100) / 100;
      const capBlocked = rawMirrored > rule.guard.maxLotPerTrade;
      const slippagePips =
        i === 0
          ? Math.round(rule.avgSlippagePips * 100) / 100
          : Math.round((rule.slippageCapPips * (0.35 + ((stepHash % 40) / 100))) * 100) / 100;
      const slippageSkipped = !capBlocked && slippagePips > rule.slippageCapPips;

      const rawSide: "buy" | "sell" = (stepHash + i) % 2 === 0 ? "buy" : "sell";
      const side: "buy" | "sell" =
        rule.guard.direction === "reverse"
          ? rawSide === "buy"
            ? "sell"
            : "buy"
          : rawSide;

      const lpPrice = Number(
        (
          meta.price +
          (side === "buy" ? slippagePips : -slippagePips) * meta.pipSize
        ).toFixed(meta.pipSize < 0.01 ? 4 : 2),
      );

      fills.push({
        id: `mfill-${rule.id}-${i}`,
        timestamp: new Date(baseMs - (hash % 40 + i * 7) * 60_000).toISOString(),
        traderName: rule.traderName,
        accountId: rule.accountId,
        symbol: rule.primarySymbol,
        direction: rule.guard.direction,
        side,
        signalLots,
        mirroredLots: capBlocked ? rule.guard.maxLotPerTrade : rawMirrored,
        simPrice: meta.price,
        lpPrice,
        slippagePips,
        latencyMs: rule.avgLatencyMs + (i * 3),
        lpTarget: rule.lpTarget,
        status: capBlocked
          ? "Cap-Blocked"
          : slippageSkipped
            ? "Slippage-Skipped"
            : "Filled",
      });
    }
  }

  return fills.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

export function validateKillSwitchReason(reason: string): {
  valid: boolean;
  error: string | null;
} {
  if (reason.trim().length < 5) {
    return {
      valid: false,
      error: "Provide a mandatory audit reason (minimum 5 characters).",
    };
  }
  return { valid: true, error: null };
}

export function validateRuleUpdateInput(input: {
  multiplier: number;
  maxDailyRiskUsd: number;
  slippageCapPips: number;
  maxLotPerTrade: number;
  autoPauseOnDrawdownPct: number;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!Number.isFinite(input.multiplier) || input.multiplier < 0.1 || input.multiplier > 5) {
    errors.push("Multiplier must be between 0.1x and 5.0x.");
  }
  if (!Number.isFinite(input.maxDailyRiskUsd) || input.maxDailyRiskUsd < 100) {
    errors.push("Daily risk cap must be at least $100.");
  }
  if (!Number.isFinite(input.slippageCapPips) || input.slippageCapPips <= 0 || input.slippageCapPips > 20) {
    errors.push("Slippage cap must be between 0.1 and 20 pips.");
  }
  if (!Number.isFinite(input.maxLotPerTrade) || input.maxLotPerTrade < 0.1 || input.maxLotPerTrade > 500) {
    errors.push("Max lot per trade must be between 0.1 and 500 lots.");
  }
  if (
    !Number.isFinite(input.autoPauseOnDrawdownPct) ||
    input.autoPauseOnDrawdownPct <= 0 ||
    input.autoPauseOnDrawdownPct > 25
  ) {
    errors.push("Auto-pause drawdown threshold must be between 0.1% and 25%.");
  }
  return { valid: errors.length === 0, errors };
}

export function validateEnrollTraderInput(input: {
  accountId: string;
  traderName: string;
  primaryStyle: string;
  accountSizeUsd: number;
  multiplier: number;
  maxDailyRiskUsd: number;
  slippageCapPips: number;
  reason: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.accountId.trim()) errors.push("Account ID is required.");
  if (input.traderName.trim().length < 2) errors.push("Trader name is required.");
  if (input.primaryStyle.trim().length < 3) errors.push("Trading style is required.");
  if (!Number.isFinite(input.accountSizeUsd) || input.accountSizeUsd < 1_000) {
    errors.push("Account size must be at least $1,000.");
  }
  if (input.reason.trim().length < 5) {
    errors.push("Provide an enrollment reason (minimum 5 characters).");
  }
  const ruleCheck = validateRuleUpdateInput({
    multiplier: input.multiplier,
    maxDailyRiskUsd: input.maxDailyRiskUsd,
    slippageCapPips: input.slippageCapPips,
    maxLotPerTrade: 5,
    autoPauseOnDrawdownPct: 4.5,
  });
  errors.push(...ruleCheck.errors);
  return { valid: errors.length === 0, errors };
}

export interface CopyMirrorCsvRow {
  traderName: string;
  accountId: string;
  style: string;
  direction: string;
  status: string;
  multiplier: string;
  lpTarget: string;
  sharpe: string;
  winRatePct: number;
  mirroredExposureUsd: number;
  dailyRiskCapUsd: number;
  riskUtilPct: number;
  realizedLivePnlUsd: number;
  trackingErrorUsd: number;
  avgLatencyMs: number;
  avgSlippagePips: number;
  slippageCapPips: number;
  skipNewsWindows: string;
}

export function buildCopyMirrorCsvRows(
  rules: EnrichedMirrorRule[],
): CopyMirrorCsvRow[] {
  return rules.map((r) => ({
    traderName: r.traderName,
    accountId: r.accountId,
    style: r.primaryStyle,
    direction: r.guard.direction.toUpperCase(),
    status: r.effectiveEnabled ? "Active" : r.enabled ? "Kill-Switched" : "Paused",
    multiplier: `${r.multiplier}x`,
    lpTarget: r.lpTarget,
    sharpe: r.sharpe.toFixed(2),
    winRatePct: r.winRatePct,
    mirroredExposureUsd: Math.round(r.preview.mirroredExposureUsd),
    dailyRiskCapUsd: r.maxDailyRiskUsd,
    riskUtilPct: r.preview.riskUtilizationPct,
    realizedLivePnlUsd: Math.round(r.realizedLivePnlUsd),
    trackingErrorUsd: Math.round(r.trackingErrorUsd),
    avgLatencyMs: r.avgLatencyMs,
    avgSlippagePips: r.avgSlippagePips,
    slippageCapPips: r.slippageCapPips,
    skipNewsWindows: r.guard.skipNewsWindows ? "Yes" : "No",
  }));
}
