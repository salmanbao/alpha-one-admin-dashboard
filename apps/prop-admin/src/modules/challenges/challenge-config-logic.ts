/**
 * Challenge Global Configuration — Pure Domain Logic, Dry-Run Engine & Calibrated Simulator
 *
 * Zero React, DOM, or store imports. Powers:
 *  - Firm-wide risk guardrails, daily reset clock, pricing defaults, promotion & KYC gates
 *  - Industry preset profiles (Balanced Standard, Strict Institutional, High-Growth Retail, Swing)
 *  - Config validation & risk-impact diffing
 *  - Risk posture scoring
 *  - Dynamic 6-scenario Dry-Run Sandbox driven by the live draft config
 *  - Deterministic calibrated cohort rule & unit-economics simulator (common random numbers)
 *  - JSON export serializer
 */

/* ═══════════════ Types ═══════════════ */

export type ConfigCurrency = "USD" | "EUR" | "GBP" | "AED";
export type ResetTimezone = "UTC" | "America/New_York" | "Europe/London" | "EET";
export type DailyLossBasis = "balance" | "equity" | "higher_of_balance_or_equity";
export type HardBreachAction = "auto_flatten_and_lock" | "lock_new_orders_only" | "flag_for_risk_desk";
export type CopyTradingPolicy = "own_accounts_only" | "allowed" | "prohibited";
export type KycGateStage = "before_funded_provisioning" | "before_first_payout" | "before_purchase";
export type SimDrawdownModel = "static" | "eod_trailing" | "intraday_trailing";

export interface ChallengeGlobalConfig {
  // Pricing & Retries
  defaultCurrency: ConfigCurrency;
  multiCurrencyCheckoutEnabled: boolean;
  retryDiscountPct: number;
  resetFeePctOfOriginal: number;
  defaultTimeLimitDays: number; // 0 = unlimited
  freeExtensionEnabled: boolean;
  freeExtensionDays: number;
  freeExtensionMinProfitPct: number;
  feeRefundAfterPayoutNum: number;

  // Drawdown & Reset Clock
  dailyResetTimezone: ResetTimezone;
  dailyResetTime: string; // HH:MM (24h)
  dailyLossBasis: DailyLossBasis;
  includeCommissionsAndSwaps: boolean;
  weekendRolloverGraceMins: number;

  // Risk Guardrails & Anti-Abuse
  softWarningThresholdPct: number;
  hardBreachAction: HardBreachAction;
  inactivityBreachDays: number;
  minTradeDurationSeconds: number;
  maxConcurrentActiveEvalsPerTrader: number;
  maxTotalFundedCapitalPerTraderUsd: number;
  newsEmbargoDefaultMins: number;
  copyTradingPolicy: CopyTradingPolicy;
  ipClusterAutoFlagThreshold: number;

  // Promotion & Compliance
  autoPromoteEvalToNextPhase: boolean;
  requireFlatPositionsForPromotion: boolean;
  kycGateStage: KycGateStage;
  contractSignRequiredBeforeFunded: boolean;
  payoutReviewSlaHours: number;
}

export interface ChallengeConfigVersion {
  versionId: string;
  versionNumber: number;
  label: string;
  reason: string;
  actor: string;
  savedAt: string;
  config: ChallengeGlobalConfig;
  changeCount: number;
}

export interface ConfigFieldDiff {
  key: keyof ChallengeGlobalConfig;
  label: string;
  before: string;
  after: string;
  riskImpact: "high" | "medium" | "low";
}

export interface ConfigPresetProfile {
  id: string;
  label: string;
  badge: string;
  tagline: string;
  config: ChallengeGlobalConfig;
}

export type DryRunScenarioId =
  | "soft_warning"
  | "hard_daily_breach"
  | "rollover_spread_spike"
  | "tick_scalp_check"
  | "phase_promotion_open_pos"
  | "allocation_cap_check";

export interface DryRunEvaluationResult {
  scenarioId: DryRunScenarioId;
  title: string;
  verdict: "PASS" | "WARN" | "BREACH" | "BLOCKED";
  triggeredRule: string;
  steps: { label: string; detail: string; status: "ok" | "warn" | "fail" }[];
}

export interface CohortSimInput {
  profitTargetPct: number;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
  timeLimitDays: number;
  cohortSize: number;
  drawdownModel: SimDrawdownModel;
  entryFeeUsd: number;
  fundedPayoutRatePct: number;
  avgFundedPayoutUsd: number;
  affiliateDragPct: number;
  pspDragPct: number;
}

export interface CohortSimOutput {
  cohortSize: number;
  passed: number;
  failed: number;
  passRatePct: number;
  failures: { dailyDrawdown: number; maxDrawdown: number; timeLimit: number };
  medianDaysToPass: number;
  medianFinalEquityPct: number;
  distribution: { from: number; to: number; count: number }[];
  verdict: { label: string; tone: "positive" | "warning" | "negative"; note: string };
  economics: {
    grossFeePer100: number;
    acquisitionDragPer100: number;
    expectedPayoutCostPer100: number;
    netMarginPer100: number;
    marginPct: number;
    breakEvenPassRatePct: number;
  };
}

/* ═══════════════ Defaults & Presets ═══════════════ */

export const DEFAULT_CHALLENGE_GLOBAL_CONFIG: ChallengeGlobalConfig = {
  defaultCurrency: "USD",
  multiCurrencyCheckoutEnabled: true,
  retryDiscountPct: 20,
  resetFeePctOfOriginal: 80,
  defaultTimeLimitDays: 0,
  freeExtensionEnabled: true,
  freeExtensionDays: 14,
  freeExtensionMinProfitPct: 5,
  feeRefundAfterPayoutNum: 1,

  dailyResetTimezone: "America/New_York",
  dailyResetTime: "17:00",
  dailyLossBasis: "higher_of_balance_or_equity",
  includeCommissionsAndSwaps: true,
  weekendRolloverGraceMins: 10,

  softWarningThresholdPct: 80,
  hardBreachAction: "auto_flatten_and_lock",
  inactivityBreachDays: 30,
  minTradeDurationSeconds: 30,
  maxConcurrentActiveEvalsPerTrader: 5,
  maxTotalFundedCapitalPerTraderUsd: 400000,
  newsEmbargoDefaultMins: 2,
  copyTradingPolicy: "own_accounts_only",
  ipClusterAutoFlagThreshold: 3,

  autoPromoteEvalToNextPhase: true,
  requireFlatPositionsForPromotion: true,
  kycGateStage: "before_funded_provisioning",
  contractSignRequiredBeforeFunded: true,
  payoutReviewSlaHours: 24,
};

export const CONFIG_PRESET_PROFILES: ConfigPresetProfile[] = [
  {
    id: "balanced-standard",
    label: "Balanced Standard",
    badge: "Default",
    tagline: "NY 17:00 reset, higher-of balance/equity loss check, $400K cap, KYC before funded.",
    config: { ...DEFAULT_CHALLENGE_GLOBAL_CONFIG },
  },
  {
    id: "strict-institutional",
    label: "Strict Institutional",
    badge: "Low Risk",
    tagline: "60s min hold, ±5m news embargo, KYC before purchase, $200K cap, no copy trading.",
    config: {
      ...DEFAULT_CHALLENGE_GLOBAL_CONFIG,
      retryDiscountPct: 10,
      resetFeePctOfOriginal: 90,
      defaultTimeLimitDays: 30,
      freeExtensionEnabled: false,
      weekendRolloverGraceMins: 3,
      softWarningThresholdPct: 75,
      minTradeDurationSeconds: 60,
      maxConcurrentActiveEvalsPerTrader: 3,
      maxTotalFundedCapitalPerTraderUsd: 200000,
      newsEmbargoDefaultMins: 5,
      copyTradingPolicy: "prohibited",
      ipClusterAutoFlagThreshold: 2,
      kycGateStage: "before_purchase",
      payoutReviewSlaHours: 48,
    },
  },
  {
    id: "high-growth-retail",
    label: "High-Growth Retail",
    badge: "Conversion",
    tagline: "Unlimited time, 25% retry discount, $600K cap, KYC delayed until first payout.",
    config: {
      ...DEFAULT_CHALLENGE_GLOBAL_CONFIG,
      retryDiscountPct: 25,
      resetFeePctOfOriginal: 75,
      defaultTimeLimitDays: 0,
      freeExtensionDays: 21,
      freeExtensionMinProfitPct: 4,
      dailyLossBasis: "balance",
      weekendRolloverGraceMins: 15,
      softWarningThresholdPct: 85,
      minTradeDurationSeconds: 10,
      maxConcurrentActiveEvalsPerTrader: 8,
      maxTotalFundedCapitalPerTraderUsd: 600000,
      newsEmbargoDefaultMins: 1,
      kycGateStage: "before_first_payout",
      contractSignRequiredBeforeFunded: false,
      payoutReviewSlaHours: 24,
    },
  },
  {
    id: "swing-macro",
    label: "Swing & Macro",
    badge: "Position",
    tagline: "EET midnight reset, zero news embargo, 45d inactivity, balance-based daily DD.",
    config: {
      ...DEFAULT_CHALLENGE_GLOBAL_CONFIG,
      dailyResetTimezone: "EET",
      dailyResetTime: "00:00",
      dailyLossBasis: "balance",
      weekendRolloverGraceMins: 20,
      inactivityBreachDays: 45,
      minTradeDurationSeconds: 0,
      newsEmbargoDefaultMins: 0,
      copyTradingPolicy: "allowed",
      requireFlatPositionsForPromotion: false,
    },
  },
];

export const DRY_RUN_SCENARIOS: {
  id: DryRunScenarioId;
  label: string;
  description: string;
}[] = [
  {
    id: "soft_warning",
    label: "Soft Warning Drawdown",
    description: "Intraday loss hits 4.1% against a 5% daily limit — checks alert threshold.",
  },
  {
    id: "hard_daily_breach",
    label: "Hard Daily Loss Breach",
    description: "Daily equity drops 5.2% (including commissions & swaps) — checks breach action.",
  },
  {
    id: "rollover_spread_spike",
    label: "Rollover Spread Spike",
    description: "Brief widening 6 min after daily reset — tests rollover grace window.",
  },
  {
    id: "tick_scalp_check",
    label: "18-Second Tick Scalp",
    description: "Trader closes a +1.2% gold trade in 18s — tests min hold anti-abuse rule.",
  },
  {
    id: "phase_promotion_open_pos",
    label: "Phase Pass w/ Open Trade",
    description: "Target reached while 1 position remains open — tests auto-promote & KYC gates.",
  },
  {
    id: "allocation_cap_check",
    label: "Allocation Cap Check",
    description: "Trader with $300K funded attempts to buy a new account — tests cap guard.",
  },
];

const FIELD_META: Record<
  keyof ChallengeGlobalConfig,
  { label: string; impact: "high" | "medium" | "low" }
> = {
  defaultCurrency: { label: "Default Currency", impact: "low" },
  multiCurrencyCheckoutEnabled: { label: "Multi-Currency Checkout", impact: "low" },
  retryDiscountPct: { label: "Retry Discount %", impact: "medium" },
  resetFeePctOfOriginal: { label: "Reset Fee % of Original", impact: "medium" },
  defaultTimeLimitDays: { label: "Default Time Limit (days)", impact: "medium" },
  freeExtensionEnabled: { label: "Free Extension Enabled", impact: "low" },
  freeExtensionDays: { label: "Free Extension Days", impact: "low" },
  freeExtensionMinProfitPct: { label: "Free Extension Min Profit %", impact: "low" },
  feeRefundAfterPayoutNum: { label: "Fee Refund Payout #", impact: "medium" },
  dailyResetTimezone: { label: "Daily Reset Timezone", impact: "high" },
  dailyResetTime: { label: "Daily Reset Time", impact: "high" },
  dailyLossBasis: { label: "Daily Loss Basis", impact: "high" },
  includeCommissionsAndSwaps: { label: "Include Commissions & Swaps", impact: "medium" },
  weekendRolloverGraceMins: { label: "Rollover Spread Grace (mins)", impact: "medium" },
  softWarningThresholdPct: { label: "Soft Warning Threshold %", impact: "high" },
  hardBreachAction: { label: "Hard Breach Action", impact: "high" },
  inactivityBreachDays: { label: "Inactivity Breach Days", impact: "medium" },
  minTradeDurationSeconds: { label: "Min Trade Duration (sec)", impact: "medium" },
  maxConcurrentActiveEvalsPerTrader: { label: "Max Concurrent Evals / Trader", impact: "medium" },
  maxTotalFundedCapitalPerTraderUsd: { label: "Max Funded Capital / Trader ($)", impact: "high" },
  newsEmbargoDefaultMins: { label: "Default News Embargo (± mins)", impact: "medium" },
  copyTradingPolicy: { label: "Copy-Trading Policy", impact: "medium" },
  ipClusterAutoFlagThreshold: { label: "IP Cluster Flag Threshold", impact: "medium" },
  autoPromoteEvalToNextPhase: { label: "Auto-Promote Passed Evals", impact: "medium" },
  requireFlatPositionsForPromotion: { label: "Require Flat Pos for Promotion", impact: "medium" },
  kycGateStage: { label: "KYC Gate Stage", impact: "high" },
  contractSignRequiredBeforeFunded: { label: "Contract Signature Required", impact: "medium" },
  payoutReviewSlaHours: { label: "Payout Review SLA (hours)", impact: "low" },
};

/* ═══════════════ Validation & Diffing ═══════════════ */

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateChallengeGlobalConfig(cfg: ChallengeGlobalConfig): string[] {
  const errors: string[] = [];

  if (!HHMM_REGEX.test(cfg.dailyResetTime.trim())) {
    errors.push("Daily reset time must use 24-hour HH:MM format (e.g., 17:00 or 23:00).");
  }
  if (cfg.retryDiscountPct < 0 || cfg.retryDiscountPct > 80) {
    errors.push("Retry discount % must be between 0% and 80%.");
  }
  if (cfg.resetFeePctOfOriginal < 10 || cfg.resetFeePctOfOriginal > 100) {
    errors.push("Reset fee % of original ticket must be between 10% and 100%.");
  }
  if (cfg.defaultTimeLimitDays < 0 || cfg.defaultTimeLimitDays > 365) {
    errors.push("Default time limit must be between 0 (unlimited) and 365 days.");
  }
  if (cfg.freeExtensionEnabled && cfg.freeExtensionDays < 1) {
    errors.push("Free extension days must be at least 1 when free extensions are enabled.");
  }
  if (cfg.softWarningThresholdPct < 50 || cfg.softWarningThresholdPct > 99) {
    errors.push("Soft warning threshold must be between 50% and 99%.");
  }
  if (cfg.weekendRolloverGraceMins < 0 || cfg.weekendRolloverGraceMins > 60) {
    errors.push("Rollover spread grace must be between 0 and 60 minutes.");
  }
  if (cfg.inactivityBreachDays < 1 || cfg.inactivityBreachDays > 365) {
    errors.push("Inactivity breach limit must be between 1 and 365 days.");
  }
  if (cfg.minTradeDurationSeconds < 0 || cfg.minTradeDurationSeconds > 600) {
    errors.push("Min trade duration must be between 0 and 600 seconds.");
  }
  if (cfg.maxConcurrentActiveEvalsPerTrader < 1 || cfg.maxConcurrentActiveEvalsPerTrader > 50) {
    errors.push("Max concurrent active evaluations per trader must be between 1 and 50.");
  }
  if (cfg.maxTotalFundedCapitalPerTraderUsd < 10000) {
    errors.push("Max total funded capital per trader must be at least $10,000.");
  }
  if (cfg.newsEmbargoDefaultMins < 0 || cfg.newsEmbargoDefaultMins > 60) {
    errors.push("Default news embargo window must be between 0 and 60 minutes.");
  }
  if (cfg.ipClusterAutoFlagThreshold < 2 || cfg.ipClusterAutoFlagThreshold > 20) {
    errors.push("IP cluster auto-flag threshold must be between 2 and 20 accounts.");
  }
  if (cfg.payoutReviewSlaHours < 1 || cfg.payoutReviewSlaHours > 168) {
    errors.push("Payout review SLA must be between 1 and 168 hours.");
  }

  return errors;
}

function fmtVal(val: unknown): string {
  if (typeof val === "boolean") return val ? "Enabled" : "Disabled";
  return String(val);
}

export function diffChallengeGlobalConfigs(
  prev: ChallengeGlobalConfig,
  next: ChallengeGlobalConfig,
): ConfigFieldDiff[] {
  const diffs: ConfigFieldDiff[] = [];
  const keys = Object.keys(FIELD_META) as (keyof ChallengeGlobalConfig)[];
  for (const key of keys) {
    if (prev[key] !== next[key]) {
      diffs.push({
        key,
        label: FIELD_META[key].label,
        before: fmtVal(prev[key]),
        after: fmtVal(next[key]),
        riskImpact: FIELD_META[key].impact,
      });
    }
  }
  return diffs;
}

export function computeConfigRiskPosture(cfg: ChallengeGlobalConfig): {
  score: number;
  label: "Conservative" | "Balanced" | "Aggressive";
  highlights: string[];
} {
  let score = 50;
  const highlights: string[] = [];

  if (cfg.dailyLossBasis === "higher_of_balance_or_equity") {
    score += 12;
    highlights.push("Higher-of balance/equity daily loss");
  } else if (cfg.dailyLossBasis === "balance") {
    score -= 10;
    highlights.push("Balance-only daily loss (floating drawdown excluded)");
  }

  if (cfg.hardBreachAction === "auto_flatten_and_lock") score += 10;
  else if (cfg.hardBreachAction === "flag_for_risk_desk") score -= 12;

  if (cfg.maxTotalFundedCapitalPerTraderUsd <= 250000) score += 10;
  else if (cfg.maxTotalFundedCapitalPerTraderUsd >= 500000) score -= 10;

  if (cfg.minTradeDurationSeconds >= 45) score += 8;
  else if (cfg.minTradeDurationSeconds === 0) score -= 6;

  if (cfg.newsEmbargoDefaultMins >= 3) score += 6;
  else if (cfg.newsEmbargoDefaultMins === 0) score -= 6;

  if (cfg.kycGateStage === "before_purchase") score += 10;
  else if (cfg.kycGateStage === "before_first_payout") score -= 8;

  if (cfg.copyTradingPolicy === "prohibited") score += 6;
  else if (cfg.copyTradingPolicy === "allowed") score -= 6;

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const label: "Conservative" | "Balanced" | "Aggressive" =
    clamped >= 68 ? "Conservative" : clamped >= 40 ? "Balanced" : "Aggressive";

  return { score: clamped, label, highlights };
}

/* ═══════════════ Dynamic Dry-Run Sandbox ═══════════════ */

export function runConfigDryRun(
  cfg: ChallengeGlobalConfig,
  scenarioId: DryRunScenarioId,
  accountSizeUsd: number,
): DryRunEvaluationResult {
  const size = Math.max(1000, accountSizeUsd || 100000);
  const dailyLimitUsd = Math.round(size * 0.05);

  if (scenarioId === "soft_warning") {
    const lossUsd = Math.round(size * 0.041);
    const utilizationPct = Math.round((lossUsd / dailyLimitUsd) * 100);
    const triggered = utilizationPct >= cfg.softWarningThresholdPct;
    return {
      scenarioId,
      title: `Soft Warning Check ($${size.toLocaleString()})`,
      verdict: triggered ? "WARN" : "PASS",
      triggeredRule: triggered
        ? `Soft Warning (${cfg.softWarningThresholdPct}% threshold)`
        : "Below alert threshold",
      steps: [
        { label: "Daily Reset Baseline", detail: `Anchored at ${cfg.dailyResetTime} ${cfg.dailyResetTimezone} (${cfg.dailyLossBasis.replace(/_/g, " ")}).`, status: "ok" },
        { label: "Intraday Drawdown", detail: `Simulated loss $${lossUsd.toLocaleString()} = ${utilizationPct}% of $${dailyLimitUsd.toLocaleString()} daily limit.`, status: triggered ? "warn" : "ok" },
        { label: "Notification Dispatch", detail: triggered ? `Alert sent to trader & risk desk (threshold ${cfg.softWarningThresholdPct}%).` : `No alert fired (threshold ${cfg.softWarningThresholdPct}% not reached).`, status: triggered ? "warn" : "ok" },
      ],
    };
  }

  if (scenarioId === "hard_daily_breach") {
    const lossUsd = Math.round(size * 0.052);
    const netLossDetail = cfg.includeCommissionsAndSwaps
      ? `Realized + floating + commissions/swaps = -$${lossUsd.toLocaleString()} (-5.2%).`
      : `Price-only PnL = -$${Math.round(lossUsd * 0.94).toLocaleString()} (swaps excluded).`;
    const isAutoLock = cfg.hardBreachAction === "auto_flatten_and_lock";
    return {
      scenarioId,
      title: `Hard Daily Loss Breach ($${size.toLocaleString()})`,
      verdict: "BREACH",
      triggeredRule: `Hard Breach → ${cfg.hardBreachAction.replace(/_/g, " ")}`,
      steps: [
        { label: "Snapshot Evaluated", detail: netLossDetail, status: "fail" },
        {
          label: "Execution Handler",
          detail: isAutoLock
            ? "All open positions flattened immediately and trading credentials locked."
            : cfg.hardBreachAction === "lock_new_orders_only"
              ? "Account switched to close-only mode; existing positions remain open."
              : "Flagged for manual risk desk review before locking credentials.",
          status: isAutoLock ? "fail" : "warn",
        },
        { label: "Retry Eligibility", detail: `Reset offered at ${cfg.resetFeePctOfOriginal}% of ticket (or ${cfg.retryDiscountPct}% discount code).`, status: "ok" },
      ],
    };
  }

  if (scenarioId === "rollover_spread_spike") {
    const spikeMinute = 6;
    const absorbed = spikeMinute <= cfg.weekendRolloverGraceMins;
    return {
      scenarioId,
      title: `Rollover Spread Spike (T+${spikeMinute}m after ${cfg.dailyResetTime})`,
      verdict: absorbed ? "PASS" : "BREACH",
      triggeredRule: absorbed
        ? `Rollover Grace Window (${cfg.weekendRolloverGraceMins} min)`
        : `Exceeded Grace Window (${cfg.weekendRolloverGraceMins} min)`,
      steps: [
        { label: "Clock Window", detail: `Event occurred ${spikeMinute} minutes after ${cfg.dailyResetTime} ${cfg.dailyResetTimezone}.`, status: "ok" },
        { label: "Grace Filter", detail: absorbed ? `Inside ${cfg.weekendRolloverGraceMins}-minute grace — transient spread wick suppressed.` : `Outside ${cfg.weekendRolloverGraceMins}-minute grace — wick counted toward equity drawdown.`, status: absorbed ? "ok" : "fail" },
        { label: "Verdict", detail: absorbed ? "No breach recorded; logged for monitoring." : `Hard breach pipeline invoked (${cfg.hardBreachAction.replace(/_/g, " ")}).`, status: absorbed ? "ok" : "fail" },
      ],
    };
  }

  if (scenarioId === "tick_scalp_check") {
    const holdSec = 18;
    const violated = cfg.minTradeDurationSeconds > holdSec;
    return {
      scenarioId,
      title: `18-Second Tick Scalp Anti-Abuse Test`,
      verdict: violated ? "BREACH" : "PASS",
      triggeredRule: violated
        ? `Min Trade Duration (${cfg.minTradeDurationSeconds}s)`
        : `Allowed (min ${cfg.minTradeDurationSeconds}s)`,
      steps: [
        { label: "Order Telemetry", detail: `XAUUSD +1.2% trade opened & closed in ${holdSec} seconds.`, status: "ok" },
        { label: "Duration Policy", detail: violated ? `Below firm minimum hold of ${cfg.minTradeDurationSeconds}s.` : `Meets minimum hold requirement of ${cfg.minTradeDurationSeconds}s.`, status: violated ? "fail" : "ok" },
        { label: "Action", detail: violated ? "Profit flagged for removal / compliance review." : "Profit credited to evaluation balance.", status: violated ? "warn" : "ok" },
      ],
    };
  }

  if (scenarioId === "phase_promotion_open_pos") {
    const blockedByFlat = cfg.requireFlatPositionsForPromotion;
    const auto = cfg.autoPromoteEvalToNextPhase;
    return {
      scenarioId,
      title: `Phase Pass With 1 Open Position`,
      verdict: blockedByFlat ? "BLOCKED" : auto ? "PASS" : "WARN",
      triggeredRule: blockedByFlat
        ? "Require Flat Positions for Promotion"
        : auto
          ? "Auto-Promote Pipeline"
          : "Manual Review Queue",
      steps: [
        { label: "Target Check", detail: `Account reached +8.1% profit target on $${size.toLocaleString()}.`, status: "ok" },
        { label: "Open Position Gate", detail: blockedByFlat ? "Promotion held until trader closes 1 remaining open position." : "Open positions allowed during phase transition.", status: blockedByFlat ? "warn" : "ok" },
        { label: "Compliance Gate", detail: `KYC enforced ${cfg.kycGateStage.replace(/_/g, " ")}; contract sign: ${cfg.contractSignRequiredBeforeFunded ? "required" : "optional"}.`, status: "ok" },
      ],
    };
  }

  // allocation_cap_check
  const existingFunded = 300000;
  const proposedTotal = existingFunded + size;
  const overCap = proposedTotal > cfg.maxTotalFundedCapitalPerTraderUsd;
  return {
    scenarioId,
    title: `Max Allocation Cap Check (+$${size.toLocaleString()})`,
    verdict: overCap ? "BLOCKED" : "PASS",
    triggeredRule: `Max Funded Capital ($${cfg.maxTotalFundedCapitalPerTraderUsd.toLocaleString()})`,
    steps: [
      { label: "Existing Capital", detail: `Trader currently holds $${existingFunded.toLocaleString()} in funded allocations.`, status: "ok" },
      { label: "Post-Purchase Total", detail: `$${existingFunded.toLocaleString()} + $${size.toLocaleString()} = $${proposedTotal.toLocaleString()}.`, status: overCap ? "fail" : "ok" },
      { label: "Checkout Decision", detail: overCap ? `Blocked — exceeds $${cfg.maxTotalFundedCapitalPerTraderUsd.toLocaleString()} per-trader limit.` : `Approved within $${cfg.maxTotalFundedCapitalPerTraderUsd.toLocaleString()} limit.`, status: overCap ? "fail" : "ok" },
    ],
  };
}

/* ═══════════════ Calibrated Cohort & Economics Simulator ═══════════════ */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function approxNormal(rnd: () => number): number {
  return (rnd() + rnd() + rnd() - 1.5) * 1.4;
}

export function runCalibratedCohortSimulation(input: CohortSimInput): CohortSimOutput {
  const target = Math.max(0.5, input.profitTargetPct || 8);
  const daily = Math.max(0.5, input.dailyDrawdownPct || 5);
  const overall = Math.max(0.5, input.maxDrawdownPct || 10);
  const maxDays = Math.max(5, Math.min(365, Math.round(input.timeLimitDays || 30)));
  const cohortSize = Math.max(20, Math.min(1000, Math.round(input.cohortSize || 250)));

  const intradayPenalty =
    input.drawdownModel === "intraday_trailing"
      ? 0.55
      : input.drawdownModel === "eod_trailing"
        ? 0.2
        : 0;

  let passed = 0;
  const failures = { dailyDrawdown: 0, maxDrawdown: 0, timeLimit: 0 };
  const daysToPass: number[] = [];
  const finalEquities: number[] = [];

  for (let i = 0; i < cohortSize; i++) {
    // Common Random Numbers: fixed per-trader seed guarantees monotonic comparison
    const rnd = mulberry32(4242 + i * 7919);
    const skill = (rnd() * 2 - 1) * 0.28 + (rnd() < 0.16 ? 0.22 : -0.02);
    const vol = 1.05 + rnd() * 0.9;

    let equity = 0;
    let peak = 0;
    let outcome: "pass" | "daily" | "max" | "time" | null = null;
    let passDay = 0;

    for (let day = 1; day <= maxDays && outcome === null; day++) {
      const dayPnl = skill + approxNormal(rnd) * vol;
      const intradaySwingDown = Math.abs(approxNormal(rnd)) * vol * intradayPenalty;
      const startEq = equity;
      const intradayLow = startEq + Math.min(0, dayPnl) - intradaySwingDown;
      const intradayHigh = startEq + Math.max(0, dayPnl) + intradaySwingDown * 0.7;

      if (Math.min(dayPnl, intradayLow - startEq) <= -daily) {
        outcome = "daily";
        equity = startEq - daily;
        break;
      }

      const refPeak =
        input.drawdownModel === "static"
          ? 0
          : input.drawdownModel === "eod_trailing"
            ? Math.min(peak, overall)
            : Math.max(peak, intradayHigh);

      if (intradayLow - refPeak <= -overall) {
        outcome = "max";
        equity = refPeak - overall;
        break;
      }

      equity += dayPnl;
      if (equity > peak) peak = equity;

      if (equity >= target) {
        outcome = "pass";
        passDay = day;
      }
    }

    if (outcome === "pass") {
      passed++;
      daysToPass.push(passDay);
      finalEquities.push(target);
    } else if (outcome === "daily") {
      failures.dailyDrawdown++;
      finalEquities.push(equity);
    } else if (outcome === "max") {
      failures.maxDrawdown++;
      finalEquities.push(equity);
    } else {
      failures.timeLimit++;
      finalEquities.push(equity);
    }
  }

  const failed = cohortSize - passed;
  const passRatePct = Math.round((passed / cohortSize) * 1000) / 10;

  const sortedDays = [...daysToPass].sort((a, b) => a - b);
  const medianDaysToPass =
    sortedDays.length > 0 ? sortedDays[Math.floor(sortedDays.length / 2)] : 0;

  const sortedEq = [...finalEquities].sort((a, b) => a - b);
  const medianFinalEquityPct =
    sortedEq.length > 0 ? Math.round(sortedEq[Math.floor(sortedEq.length / 2)] * 10) / 10 : 0;

  // Build 8-bucket histogram
  const minBin = -Math.max(10, Math.ceil(overall));
  const maxBin = Math.max(10, Math.ceil(target));
  const bucketCount = 8;
  const step = (maxBin - minBin) / bucketCount;
  const distribution = Array.from({ length: bucketCount }, (_, idx) => {
    const from = Math.round(minBin + idx * step);
    const to = Math.round(minBin + (idx + 1) * step);
    const count = finalEquities.filter((v) =>
      idx === bucketCount - 1 ? v >= from && v <= to + 1 : v >= from && v < to,
    ).length;
    return { from, to, count };
  });

  const verdict: CohortSimOutput["verdict"] =
    passRatePct < 5
      ? { label: "Very Hard", tone: "negative", note: "Under 5% pass rate may discourage retries and hurt acquisition ROI." }
      : passRatePct <= 22
        ? { label: "Healthy Band", tone: "positive", note: "Balanced screening vs. trader fairness for standard evaluations." }
        : passRatePct <= 35
          ? { label: "Lenient", tone: "warning", note: "Monitor funded payout exposure closely at this pass rate." }
          : { label: "Too Easy", tone: "negative", note: "High pass rate puts significant pressure on funded payout liability." };

  const grossFeePer100 = 100 * Math.max(0, input.entryFeeUsd);
  const dragRate = (Math.max(0, input.affiliateDragPct) + Math.max(0, input.pspDragPct)) / 100;
  const acquisitionDragPer100 = Math.round(grossFeePer100 * dragRate);
  const netFeePer100 = grossFeePer100 - acquisitionDragPer100;
  const expectedPayoutCostPer100 = Math.round(
    passRatePct * (Math.max(0, input.fundedPayoutRatePct) / 100) * Math.max(0, input.avgFundedPayoutUsd),
  );
  const netMarginPer100 = netFeePer100 - expectedPayoutCostPer100;
  const marginPct = grossFeePer100 > 0 ? Math.round((netMarginPer100 / grossFeePer100) * 100) : 0;
  const costPerPasser = (Math.max(0, input.fundedPayoutRatePct) / 100) * Math.max(0, input.avgFundedPayoutUsd);
  const breakEvenPassRatePct =
    costPerPasser > 0 ? Math.round(Math.min(100, (netFeePer100 / costPerPasser) * 10)) / 10 : 100;

  return {
    cohortSize,
    passed,
    failed,
    passRatePct,
    failures,
    medianDaysToPass,
    medianFinalEquityPct,
    distribution,
    verdict,
    economics: {
      grossFeePer100,
      acquisitionDragPer100,
      expectedPayoutCostPer100,
      netMarginPer100,
      marginPct,
      breakEvenPassRatePct,
    },
  };
}

export function buildConfigExportJson(
  cfg: ChallengeGlobalConfig,
  versionNumber: number,
): string {
  return JSON.stringify(
    {
      schemaVersion: "2.0",
      configVersion: versionNumber,
      exportedAt: new Date().toISOString(),
      globalChallengeConfig: cfg,
    },
    null,
    2,
  );
}
