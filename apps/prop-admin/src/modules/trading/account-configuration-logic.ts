/**
 * Pure Domain Logic for the Account Configuration & Risk Control Studio
 * (`?view=account-configuration`).
 *
 * Zero React, DOM, or runtime store imports — directly testable via `bun test`.
 *
 * Encodes institutional prop-firm per-account configuration & governance:
 * - Commercial terms (profit split, payout frequency, first withdrawal delay,
 *   expiry, linked order, account label)
 * - Drawdown Engine & Risk Rules (static / EOD trailing / intraday trailing,
 *   daily loss limit %, max drawdown %, profit target %, reset timezone,
 *   HWM lock at initial balance, consistency cap %, min trading days,
 *   inactivity days, max open lots, max concurrent positions)
 * - Trading Policy & Execution (news embargo, weekend holding, EAs/bots,
 *   minimum trade duration, swap-free flag, B-Book / A-Book / Hybrid routing)
 * - Broker routing, status/compliance review, and public visibility flags
 * - Field-level change diffs with sensitive-change audit-reason enforcement
 * - Safe datetime parsing (never throws RangeError on empty/partial values)
 * - Risk headroom calculations & intervention payload validation
 */

import type { Position, Trader, TradingAccount } from "@/lib/platform/mock-data";
import type {
  AccountInterventionType,
  AccountOverrideState,
} from "@/lib/account-interventions-store";
import type { BridgeServer } from "@/modules/trading/pages/bridge-infrastructure-pages";
import type { ManualProvisionedAccountRecord } from "@/modules/trading/manual-accounts-store";

export type DrawdownModel = "static" | "eod_trailing" | "intraday_trailing";
export type ExecutionBook =
  | "B-Book (Simulated)"
  | "A-Book (STP Live)"
  | "Hybrid Threshold";

export const PAYOUT_FREQUENCIES = [
  "Weekly",
  "Bi-Weekly",
  "Monthly",
  "Quarterly",
] as const;

export const ACCOUNT_LABELS = [
  "Paid",
  "Giveaway",
  "Third Party",
  "VIP Comp",
  "Free Retry",
  "Standard",
] as const;

export const BROKER_TYPES = [
  "MetaTrader5",
  "MetaTrader4",
  "DXTrade",
  "MatchTrader",
  "cTrader",
  "TradeLocker",
] as const;

export const STATUS_REASONS = [
  "None",
  "Manual Review",
  "Policy Violation",
  "Risk Concern",
  "Documentation Issue",
  "Payment Failed",
  "Pre-Payout Audit",
] as const;

export const DRAWDOWN_MODELS: ReadonlyArray<{
  value: DrawdownModel;
  label: string;
  description: string;
}> = [
  {
    value: "static",
    label: "Static",
    description: "Fixed max loss anchored to initial balance.",
  },
  {
    value: "eod_trailing",
    label: "EOD Trailing",
    description: "Trails closed-equity high-water mark at daily rollover.",
  },
  {
    value: "intraday_trailing",
    label: "Intraday Trailing",
    description: "Trails floating equity high-water mark tick-by-tick.",
  },
];

export const EXECUTION_BOOKS: readonly ExecutionBook[] = [
  "B-Book (Simulated)",
  "A-Book (STP Live)",
  "Hybrid Threshold",
];

export const DAILY_RESET_TIMEZONES = [
  "UTC+0 (GMT)",
  "UTC+2 (EET / Broker Server)",
  "UTC+3 (EEST / Summer Server)",
  "America/New_York (5PM EST)",
] as const;

export const LEVERAGE_OPTIONS = [
  "1:10",
  "1:20",
  "1:30",
  "1:50",
  "1:100",
  "1:200",
] as const;

export interface AccountConfigData {
  // Commercial & Schedule
  startDate: string;
  endDate: string; // "" -> no expiry limit
  profitSplit: number;
  payoutFrequency: string;
  firstWithdrawalDelay: string;
  order: string;
  nextWithdrawalDate: string;
  accountLabel: string;

  // Drawdown & Risk Rules
  drawdownModel: DrawdownModel;
  dailyLossLimitPct: number;
  maxDrawdownPct: number;
  profitTargetPct: number;
  dailyResetTimezone: string;
  hwmLockAtInitial: boolean;
  drawdownLocked: boolean;
  consistencyCapPct: number; // 0 = disabled
  minTradingDays: number;
  inactivityDays: number; // 0 = disabled
  maxOpenLots: number;
  maxOpenPositions: number;

  // Trading Policy & Execution
  allowNewsTrading: boolean;
  newsEmbargoMinutes: number;
  allowWeekendHolding: boolean;
  allowExpertAdvisors: boolean;
  minTradeDurationSec: number;
  swapFree: boolean;
  executionBook: ExecutionBook;

  // Broker & Routing
  brokerType: string;
  brokerServer: string;
  managerGroup: string;
  leverage: string;
  mtTradingAccount: string;
  matchTraderTradingAccount: string;

  // Status & Compliance
  statusReason: string;
  statusFinalisedAt: string;
  customStatusReason: string;
  copyTradingDetected: boolean;
  failedReviewReason: string;

  // Visibility Flags
  hideAccount: boolean;
  publicTrackRecord: boolean;
  publicBalance: boolean;
  publicTradeHistory: boolean;
  publicLots: boolean;
}

export interface ConfigFieldDiff {
  field: keyof AccountConfigData;
  label: string;
  section: string;
  from: string;
  to: string;
  sensitive: boolean;
}

export interface ConfigRevisionRecord {
  id: string;
  accountId: string;
  login: string;
  at: string;
  actor: string;
  reason: string;
  diffs: ConfigFieldDiff[];
}

export interface PersistedAccountConfigOverride {
  patch: Partial<AccountConfigData>;
  updatedAt: string;
  updatedBy: string;
  revisions: ConfigRevisionRecord[];
}

export interface AccountRiskHeadroom {
  dailyLimitUsd: number;
  dailyRemainingUsd: number;
  dailyUsedPct: number;
  maxLimitUsd: number;
  maxRemainingUsd: number;
  maxUsedPct: number;
  profitTargetUsd: number;
  profitRemainingUsd: number;
  healthGrade: "healthy" | "caution" | "critical";
}

export interface AccountConfigurationSnapshot {
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  userEmail: string;
  platform: TradingAccount["platform"];
  accountType: TradingAccount["type"];
  source: "Webhook" | "Manual";
  effectivePhase: string;
  effectiveStatus: string;
  initialBalance: number;
  effectiveBalance: number;
  effectiveEquity: number;
  effectivePnl: number;
  dailyStartingBalance: number;
  dailyDrawdownAmount: number;
  dailyDrawdownPct: number;
  globalDrawdownAmount: number;
  globalDrawdownPct: number;
  dailyDrawdownExpiry: string;
  daysRemaining: number | null; // null = no limit
  extendedDays: number;
  openPositionsCount: number;
  floatingPnlUsd: number;
  openLotsTotal: number;
  closeOnlyActive: boolean;
  ddResetAt: string | null;
  lastFlattenedAt: string | null;
  lastSyncedAt: string | null;
  credentialsResentAt: string | null;
  baselineConfig: AccountConfigData;
  config: AccountConfigData;
  hasCustomOverrides: boolean;
  revisions: ConfigRevisionRecord[];
  headroom: AccountRiskHeadroom;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_NOW_ISO = "2026-12-30T12:00:00.000Z";

interface FieldMeta {
  label: string;
  section: string;
  sensitive: boolean;
}

export const CONFIG_FIELD_META: Record<keyof AccountConfigData, FieldMeta> = {
  startDate: { label: "Start Date", section: "Commercial", sensitive: true },
  endDate: { label: "End Date", section: "Commercial", sensitive: true },
  profitSplit: { label: "Profit Split (%)", section: "Commercial", sensitive: true },
  payoutFrequency: { label: "Payout Frequency", section: "Commercial", sensitive: true },
  firstWithdrawalDelay: { label: "First Withdrawal Delay", section: "Commercial", sensitive: true },
  order: { label: "Linked Order", section: "Commercial", sensitive: false },
  nextWithdrawalDate: { label: "Next Withdrawal Date", section: "Commercial", sensitive: true },
  accountLabel: { label: "Account Label", section: "Commercial", sensitive: false },

  drawdownModel: { label: "Drawdown Model", section: "Risk Rules", sensitive: true },
  dailyLossLimitPct: { label: "Daily Loss Limit (%)", section: "Risk Rules", sensitive: true },
  maxDrawdownPct: { label: "Max Drawdown (%)", section: "Risk Rules", sensitive: true },
  profitTargetPct: { label: "Profit Target (%)", section: "Risk Rules", sensitive: true },
  dailyResetTimezone: { label: "Daily Reset Timezone", section: "Risk Rules", sensitive: true },
  hwmLockAtInitial: { label: "HWM Lock at Initial", section: "Risk Rules", sensitive: true },
  drawdownLocked: { label: "Drawdown Locked", section: "Risk Rules", sensitive: true },
  consistencyCapPct: { label: "Consistency Cap (%)", section: "Risk Rules", sensitive: true },
  minTradingDays: { label: "Min Trading Days", section: "Risk Rules", sensitive: true },
  inactivityDays: { label: "Inactivity Window (d)", section: "Risk Rules", sensitive: false },
  maxOpenLots: { label: "Max Open Lots", section: "Risk Rules", sensitive: true },
  maxOpenPositions: { label: "Max Open Positions", section: "Risk Rules", sensitive: true },

  allowNewsTrading: { label: "Allow News Trading", section: "Trading Policy", sensitive: true },
  newsEmbargoMinutes: { label: "News Embargo (min)", section: "Trading Policy", sensitive: true },
  allowWeekendHolding: { label: "Allow Weekend Holding", section: "Trading Policy", sensitive: true },
  allowExpertAdvisors: { label: "Allow EAs / Bots", section: "Trading Policy", sensitive: true },
  minTradeDurationSec: { label: "Min Trade Duration (s)", section: "Trading Policy", sensitive: true },
  swapFree: { label: "Swap-Free (Islamic)", section: "Trading Policy", sensitive: true },
  executionBook: { label: "Execution Book", section: "Trading Policy", sensitive: true },

  brokerType: { label: "Broker Type", section: "Broker", sensitive: true },
  brokerServer: { label: "Broker Server", section: "Broker", sensitive: true },
  managerGroup: { label: "Manager Group", section: "Broker", sensitive: true },
  leverage: { label: "Leverage", section: "Broker", sensitive: true },
  mtTradingAccount: { label: "MetaTrader Ref", section: "Broker", sensitive: false },
  matchTraderTradingAccount: { label: "MatchTrader Ref", section: "Broker", sensitive: false },

  statusReason: { label: "Status Reason", section: "Compliance", sensitive: false },
  statusFinalisedAt: { label: "Status Finalised At", section: "Compliance", sensitive: false },
  customStatusReason: { label: "Custom Status Reason", section: "Compliance", sensitive: false },
  copyTradingDetected: { label: "Copy Trading Flag", section: "Compliance", sensitive: true },
  failedReviewReason: { label: "Failed Review Reason", section: "Compliance", sensitive: false },

  hideAccount: { label: "HIDE_ACCOUNT", section: "Visibility", sensitive: false },
  publicTrackRecord: { label: "PUBLIC_TRACK_RECORD", section: "Visibility", sensitive: false },
  publicBalance: { label: "PUBLIC_BALANCE", section: "Visibility", sensitive: false },
  publicTradeHistory: { label: "PUBLIC_TRADE_HISTORY", section: "Visibility", sensitive: false },
  publicLots: { label: "PUBLIC_LOTS", section: "Visibility", sensitive: false },
};

export const SENSITIVE_CONFIG_FIELDS = new Set<keyof AccountConfigData>(
  (Object.keys(CONFIG_FIELD_META) as Array<keyof AccountConfigData>).filter(
    (k) => CONFIG_FIELD_META[k].sensitive,
  ),
);

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function toLocalInputValue(iso: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Date(ms).toISOString().slice(0, 16);
}

/**
 * Safely converts a `datetime-local` value to ISO without ever throwing RangeError.
 * Returns `""` when the input is cleared; falls back to `fallbackIso` when invalid.
 */
export function parseSafeLocalDatetime(value: string, fallbackIso: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return fallbackIso;
  return new Date(ms).toISOString();
}

function brokerTypeForPlatform(platform: TradingAccount["platform"]): string {
  if (platform === "DXTrade") return "DXTrade";
  if (platform === "MT4") return "MetaTrader4";
  return "MetaTrader5";
}

function defaultServerForPlatform(
  platform: TradingAccount["platform"],
  bridgeServers: BridgeServer[],
): string {
  const matched =
    bridgeServers.find((s) => s.platform === platform && s.status === "online") ??
    bridgeServers.find((s) => s.platform === platform);
  if (matched) return matched.name;
  if (platform === "DXTrade") return "DX-NY4-02";
  if (platform === "MT4") return "Terra-LD4-04";
  return "Terra-LD4-01";
}

function defaultManagerGroup(account: TradingAccount, effectivePhase: string): string {
  const prefix = account.platform === "DXTrade" ? "dx" : account.platform.toLowerCase();
  const tier =
    effectivePhase === "Funded"
      ? "funded\\stp"
      : `eval\\${effectivePhase.toLowerCase().replace(/\s+/g, "-")}`;
  return `${prefix}\\${tier}\\${Math.round(account.balance / 1000)}k`;
}

export function computeAccountRiskHeadroom(params: {
  initialBalance: number;
  dailyLossLimitPct: number;
  maxDrawdownPct: number;
  profitTargetPct: number;
  dailyDrawdownAmount: number;
  globalDrawdownAmount: number;
  effectivePnl: number;
}): AccountRiskHeadroom {
  const safeBase = Math.max(1, params.initialBalance);
  const dailyLimitUsd = Math.round((safeBase * params.dailyLossLimitPct) / 100);
  const maxLimitUsd = Math.round((safeBase * params.maxDrawdownPct) / 100);
  const profitTargetUsd = Math.round((safeBase * params.profitTargetPct) / 100);

  const dailyRemainingUsd = Math.max(0, Math.round(dailyLimitUsd - params.dailyDrawdownAmount));
  const maxRemainingUsd = Math.max(0, Math.round(maxLimitUsd - params.globalDrawdownAmount));
  const profitRemainingUsd = Math.max(
    0,
    Math.round(profitTargetUsd - Math.max(0, params.effectivePnl)),
  );

  const dailyUsedPct =
    dailyLimitUsd > 0
      ? Math.min(100, Math.round((params.dailyDrawdownAmount / dailyLimitUsd) * 1000) / 10)
      : 0;
  const maxUsedPct =
    maxLimitUsd > 0
      ? Math.min(100, Math.round((params.globalDrawdownAmount / maxLimitUsd) * 1000) / 10)
      : 0;

  const peakUsed = Math.max(dailyUsedPct, maxUsedPct);
  const healthGrade: AccountRiskHeadroom["healthGrade"] =
    peakUsed >= 80 ? "critical" : peakUsed >= 55 ? "caution" : "healthy";

  return {
    dailyLimitUsd,
    dailyRemainingUsd,
    dailyUsedPct,
    maxLimitUsd,
    maxRemainingUsd,
    maxUsedPct,
    profitTargetUsd,
    profitRemainingUsd,
    healthGrade,
  };
}

export interface BuildAccountConfigurationInput {
  account: TradingAccount;
  trader: Trader | undefined;
  bridgeServers: BridgeServer[];
  manualRecord: ManualProvisionedAccountRecord | undefined;
  interventionOverride: AccountOverrideState;
  persistedConfig: PersistedAccountConfigOverride | undefined;
  positions: Position[];
  nowIso?: string;
}

export function buildAccountConfigurationSnapshot(
  input: BuildAccountConfigurationInput,
): AccountConfigurationSnapshot {
  const { account, trader, bridgeServers, manualRecord, interventionOverride, persistedConfig } =
    input;
  const nowMs = Date.parse(input.nowIso ?? DEFAULT_NOW_ISO) || Date.now();
  const seed = hashStr(account.id) || 1;

  const basePhase =
    account.phase === "phase-1"
      ? "Phase 1"
      : account.phase === "phase-2"
        ? "Phase 2"
        : "Funded";
  const effectivePhase = interventionOverride.phaseOverride ?? basePhase;
  const effectiveStatus = interventionOverride.statusOverride ?? account.status;

  const initialBalance =
    typeof interventionOverride.resetBalanceToUsd === "number" &&
    interventionOverride.resetBalanceToUsd > 0
      ? interventionOverride.resetBalanceToUsd
      : account.balance;

  const effectiveBalance = Number(
    (initialBalance + (account.equity - account.balance) + interventionOverride.balanceDeltaUsd).toFixed(2),
  );
  const effectiveEquity = Number(
    (account.equity + interventionOverride.balanceDeltaUsd).toFixed(2),
  );
  const effectivePnl = Number((effectiveEquity - initialBalance).toFixed(2));

  const accountPositions = input.positions.filter((p) => p.accountId === account.id);
  const openPositionsCount = accountPositions.length;
  const floatingPnlUsd = Number(
    accountPositions.reduce((acc, p) => acc + p.pnl, 0).toFixed(2),
  );
  const openLotsTotal = Number(
    accountPositions.reduce((acc, p) => acc + p.volume, 0).toFixed(2),
  );

  const startDaysAgo = (seed % 60) + 5;
  const startDateIso = new Date(nowMs - startDaysAgo * DAY_MS).toISOString();
  const hasEnd = effectivePhase !== "Funded" && seed % 5 !== 0;
  const endDays = (seed % 30) + 30;
  const endDateIso = hasEnd ? new Date(nowMs + endDays * DAY_MS).toISOString() : "";

  const defaultProfitSplit =
    manualRecord?.traderSplitPct ??
    (effectivePhase === "Funded" ? 80 : 60 + (seed % 21));
  const defaultPayoutFrequency =
    manualRecord?.payoutFrequency ??
    PAYOUT_FREQUENCIES[seed % PAYOUT_FREQUENCIES.length]!;
  const defaultFirstWithdrawalDelay =
    effectivePhase === "Funded" ? "14 days" : `${7 + (seed % 21)} days`;
  const defaultOrder =
    manualRecord?.linkedOrderId ?? `ORD-${10000 + (seed % 9999)}`;
  const nextWithdrawalDateIso = new Date(
    nowMs + ((seed % 14) + 3) * DAY_MS,
  ).toISOString();

  const source: "Webhook" | "Manual" = manualRecord
    ? "Manual"
    : seed % 2 === 0
      ? "Webhook"
      : "Manual";
  const accountLabel = manualRecord
    ? manualRecord.origin === "comp-vip"
      ? "VIP Comp"
      : manualRecord.origin === "free-retry"
        ? "Free Retry"
        : manualRecord.origin === "giveaway-contest"
          ? "Giveaway"
          : "Paid"
    : ACCOUNT_LABELS[seed % ACCOUNT_LABELS.length]!;

  const dailyStartingBalance = initialBalance + Math.round(effectivePnl * 0.4);
  const dailyDrawdownAmount = interventionOverride.ddResetAt
    ? 0
    : Math.max(0, Math.round(initialBalance * 0.025 + (seed % 350)));
  const dailyDrawdownPct = Math.round((dailyDrawdownAmount / Math.max(1, initialBalance)) * 1000) / 10;
  const globalDrawdownAmount = interventionOverride.ddResetAt
    ? 0
    : Math.max(0, Math.round(initialBalance * 0.045 + (seed % 600)));
  const globalDrawdownPct = Math.round((globalDrawdownAmount / Math.max(1, initialBalance)) * 1000) / 10;
  const expiryMs = nowMs - ((seed % 8) + 1) * 3600_000;
  const dailyDrawdownExpiry = new Date(expiryMs).toISOString();

  const defaultLeverage =
    typeof interventionOverride.leverageOverride === "number" &&
    interventionOverride.leverageOverride > 0
      ? `1:${interventionOverride.leverageOverride}`
      : account.leverage || "1:100";

  const baselineConfig: AccountConfigData = {
    startDate: startDateIso,
    endDate: endDateIso,
    profitSplit: interventionOverride.profitSplitOverride ?? defaultProfitSplit,
    payoutFrequency: interventionOverride.payoutFrequencyOverride ?? defaultPayoutFrequency,
    firstWithdrawalDelay: defaultFirstWithdrawalDelay,
    order: defaultOrder,
    nextWithdrawalDate: nextWithdrawalDateIso,
    accountLabel,

    drawdownModel: manualRecord?.drawdownModel ?? (effectivePhase === "Funded" ? "static" : "eod_trailing"),
    dailyLossLimitPct: manualRecord?.dailyDrawdownPct ?? 5,
    maxDrawdownPct: manualRecord?.maxDrawdownPct ?? 10,
    profitTargetPct:
      manualRecord?.profitTargetPct ??
      (effectivePhase === "Phase 1" ? 8 : effectivePhase === "Phase 2" ? 5 : 0),
    dailyResetTimezone: DAILY_RESET_TIMEZONES[1],
    hwmLockAtInitial: effectivePhase === "Funded",
    drawdownLocked:
      interventionOverride.drawdownLockedOverride ?? (seed % 7 === 0),
    consistencyCapPct: effectivePhase === "Funded" ? 30 : 0,
    minTradingDays: effectivePhase === "Funded" ? 5 : 3,
    inactivityDays: 30,
    maxOpenLots: initialBalance >= 200_000 ? 40 : initialBalance >= 100_000 ? 20 : 10,
    maxOpenPositions: 15,

    allowNewsTrading: effectivePhase !== "Funded",
    newsEmbargoMinutes: 2,
    allowWeekendHolding: seed % 3 === 0,
    allowExpertAdvisors: true,
    minTradeDurationSec: 60,
    swapFree: seed % 5 === 0,
    executionBook:
      manualRecord?.executionBook ??
      (effectivePhase === "Funded" ? "A-Book (STP Live)" : "B-Book (Simulated)"),

    brokerType: manualRecord?.brokerPlatform ?? brokerTypeForPlatform(account.platform),
    brokerServer:
      manualRecord?.brokerServer ?? defaultServerForPlatform(account.platform, bridgeServers),
    managerGroup:
      interventionOverride.serverGroupOverride ??
      manualRecord?.managerGroup ??
      defaultManagerGroup(account, effectivePhase),
    leverage: defaultLeverage,
    mtTradingAccount: `${account.login}@mt5-pfaas`,
    matchTraderTradingAccount: `mt_${account.login}@matchtrader`,

    statusReason: STATUS_REASONS[seed % STATUS_REASONS.length]!,
    statusFinalisedAt: new Date(nowMs - ((seed % 24) + 1) * 3600_000).toISOString(),
    customStatusReason: seed % 3 === 0 ? "Trader requested manual review during KYC." : "",
    copyTradingDetected:
      interventionOverride.copyTradingDetectedOverride ?? (seed % 11 === 0),
    failedReviewReason:
      seed % 9 === 0
        ? "Risk team flagged for inverse-trading pattern with linked account."
        : "",

    hideAccount: seed % 5 === 0,
    publicTrackRecord: seed % 3 !== 0,
    publicBalance: seed % 4 !== 0,
    publicTradeHistory: seed % 6 !== 0,
    publicLots: seed % 7 !== 0,
  };

  const patch = persistedConfig?.patch ?? {};
  const config: AccountConfigData = {
    ...baselineConfig,
    ...patch,
    // Reflect live broker-swap interventions on top of stored config
    ...(interventionOverride.serverGroupOverride
      ? { managerGroup: interventionOverride.serverGroupOverride }
      : {}),
    ...(typeof interventionOverride.leverageOverride === "number" &&
    interventionOverride.leverageOverride > 0
      ? { leverage: `1:${interventionOverride.leverageOverride}` }
      : {}),
  };

  const hasCustomOverrides = Object.keys(patch).length > 0;

  let daysRemaining: number | null = null;
  if (config.endDate) {
    const endMs = Date.parse(config.endDate);
    if (!Number.isNaN(endMs)) {
      daysRemaining =
        Math.max(0, Math.ceil((endMs - nowMs) / DAY_MS)) +
        interventionOverride.extendedDays;
    }
  }

  const headroom = computeAccountRiskHeadroom({
    initialBalance,
    dailyLossLimitPct: config.dailyLossLimitPct,
    maxDrawdownPct: config.maxDrawdownPct,
    profitTargetPct: config.profitTargetPct,
    dailyDrawdownAmount,
    globalDrawdownAmount,
    effectivePnl,
  });

  const userEmail =
    trader?.email ??
    manualRecord?.traderEmail ??
    `${account.traderName.toLowerCase().replace(/\s+/g, ".")}@example.com`;

  return {
    accountId: account.id,
    login: account.login,
    traderId: account.traderId,
    traderName: account.traderName,
    userEmail,
    platform: account.platform,
    accountType: account.type,
    source,
    effectivePhase,
    effectiveStatus,
    initialBalance,
    effectiveBalance,
    effectiveEquity,
    effectivePnl,
    dailyStartingBalance,
    dailyDrawdownAmount,
    dailyDrawdownPct,
    globalDrawdownAmount,
    globalDrawdownPct,
    dailyDrawdownExpiry,
    daysRemaining,
    extendedDays: interventionOverride.extendedDays,
    openPositionsCount,
    floatingPnlUsd,
    openLotsTotal,
    closeOnlyActive: interventionOverride.closeOnlyOverride === true,
    ddResetAt: interventionOverride.ddResetAt ?? null,
    lastFlattenedAt: interventionOverride.lastFlattenedAt ?? null,
    lastSyncedAt: interventionOverride.lastSyncedAt ?? null,
    credentialsResentAt: interventionOverride.credentialsResentAt ?? null,
    baselineConfig,
    config,
    hasCustomOverrides,
    revisions: persistedConfig?.revisions ?? [],
    headroom,
  };
}

function formatDiffValue(val: unknown): string {
  if (typeof val === "boolean") return val ? "ON" : "OFF";
  if (val === "" || val === null || val === undefined) return "(none)";
  return String(val);
}

export function computeConfigFieldDiffs(
  baseline: AccountConfigData,
  draft: AccountConfigData,
): ConfigFieldDiff[] {
  const diffs: ConfigFieldDiff[] = [];
  for (const key of Object.keys(CONFIG_FIELD_META) as Array<keyof AccountConfigData>) {
    if (baseline[key] !== draft[key]) {
      const meta = CONFIG_FIELD_META[key];
      diffs.push({
        field: key,
        label: meta.label,
        section: meta.section,
        from: formatDiffValue(baseline[key]),
        to: formatDiffValue(draft[key]),
        sensitive: meta.sensitive,
      });
    }
  }
  return diffs;
}

export interface DraftValidationResult {
  valid: boolean;
  errors: string[];
  diffs: ConfigFieldDiff[];
  requiresReason: boolean;
}

export function validateAccountConfigurationDraft(
  draft: AccountConfigData,
  baseline: AccountConfigData,
  saveReason: string,
): DraftValidationResult {
  const errors: string[] = [];

  if (!Number.isFinite(draft.profitSplit) || draft.profitSplit < 0 || draft.profitSplit > 100) {
    errors.push("Profit split must be between 0% and 100%.");
  }
  if (!Number.isFinite(draft.dailyLossLimitPct) || draft.dailyLossLimitPct <= 0 || draft.dailyLossLimitPct > 50) {
    errors.push("Daily loss limit must be between 0.1% and 50%.");
  }
  if (!Number.isFinite(draft.maxDrawdownPct) || draft.maxDrawdownPct <= 0 || draft.maxDrawdownPct > 100) {
    errors.push("Max drawdown must be between 0.1% and 100%.");
  }
  if (draft.dailyLossLimitPct >= draft.maxDrawdownPct) {
    errors.push("Daily loss limit (%) must be strictly less than max drawdown (%).");
  }
  if (!Number.isFinite(draft.profitTargetPct) || draft.profitTargetPct < 0 || draft.profitTargetPct > 100) {
    errors.push("Profit target must be between 0% and 100%.");
  }
  if (!Number.isFinite(draft.consistencyCapPct) || draft.consistencyCapPct < 0 || draft.consistencyCapPct > 100) {
    errors.push("Consistency cap must be 0 (disabled) or between 1% and 100%.");
  }
  if (!Number.isFinite(draft.minTradingDays) || draft.minTradingDays < 0 || draft.minTradingDays > 365) {
    errors.push("Minimum trading days must be between 0 and 365.");
  }
  if (!Number.isFinite(draft.inactivityDays) || draft.inactivityDays < 0 || draft.inactivityDays > 365) {
    errors.push("Inactivity window must be between 0 and 365 days.");
  }
  if (!Number.isFinite(draft.maxOpenLots) || draft.maxOpenLots <= 0 || draft.maxOpenLots > 1000) {
    errors.push("Max open lots must be between 0.01 and 1000.");
  }
  if (!Number.isFinite(draft.maxOpenPositions) || draft.maxOpenPositions < 1 || draft.maxOpenPositions > 500) {
    errors.push("Max open positions must be between 1 and 500.");
  }
  if (!Number.isFinite(draft.newsEmbargoMinutes) || draft.newsEmbargoMinutes < 0 || draft.newsEmbargoMinutes > 60) {
    errors.push("News embargo window must be between 0 and 60 minutes.");
  }
  if (!Number.isFinite(draft.minTradeDurationSec) || draft.minTradeDurationSec < 0 || draft.minTradeDurationSec > 3600) {
    errors.push("Minimum trade duration must be between 0 and 3600 seconds.");
  }
  if (draft.endDate) {
    const startMs = Date.parse(draft.startDate);
    const endMs = Date.parse(draft.endDate);
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs <= startMs) {
      errors.push("End date must be later than start date.");
    }
  }
  if (!draft.managerGroup.trim()) {
    errors.push("Manager group cannot be empty.");
  }

  const diffs = computeConfigFieldDiffs(baseline, draft);
  const requiresReason = diffs.some((d) => d.sensitive);
  if (requiresReason && saveReason.trim().length < 5) {
    errors.push(
      "Provide an audit reason (minimum 5 characters) when modifying sensitive risk, commercial, or broker fields.",
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    diffs,
    requiresReason,
  };
}

export function validateInterventionPayload(
  type: AccountInterventionType,
  input: {
    reason: string;
    deltaUsd?: number;
    extendDays?: number;
    serverGroup?: string;
    leverage?: number;
    resetBalanceToUsd?: number;
  },
): { valid: boolean; error: string | null } {
  if (input.reason.trim().length < 5) {
    return {
      valid: false,
      error: "Provide a mandatory audit reason (minimum 5 characters).",
    };
  }
  if (type === "balance_adjust") {
    if (!Number.isFinite(input.deltaUsd) || input.deltaUsd === 0) {
      return { valid: false, error: "Enter a non-zero balance adjustment amount." };
    }
  }
  if (type === "extend_days") {
    if (!Number.isFinite(input.extendDays) || (input.extendDays ?? 0) <= 0) {
      return { valid: false, error: "Enter a positive number of days to extend." };
    }
  }
  if (type === "group_swap") {
    if (!input.serverGroup || input.serverGroup.trim().length < 2) {
      return { valid: false, error: "Specify a target server manager group." };
    }
  }
  if (type === "leverage_swap") {
    if (
      typeof input.leverage !== "number" ||
      !Number.isFinite(input.leverage) ||
      input.leverage < 1 ||
      input.leverage > 500
    ) {
      return { valid: false, error: "Leverage must be between 1 and 500." };
    }
  }
  if (type === "reset" && input.resetBalanceToUsd !== undefined) {
    if (!Number.isFinite(input.resetBalanceToUsd) || input.resetBalanceToUsd <= 0) {
      return { valid: false, error: "Reset target balance must be greater than zero." };
    }
  }
  return { valid: true, error: null };
}

export interface AccountConfigCsvRow {
  login: string;
  trader: string;
  platform: string;
  phase: string;
  status: string;
  closeOnly: string;
  initialBalance: number;
  effectiveBalance: number;
  effectiveEquity: number;
  effectivePnl: number;
  profitSplit: number;
  payoutFrequency: string;
  drawdownModel: string;
  dailyLossLimitPct: number;
  maxDrawdownPct: number;
  profitTargetPct: number;
  drawdownLocked: string;
  hwmLockAtInitial: string;
  consistencyCapPct: number;
  allowNewsTrading: string;
  allowWeekendHolding: string;
  allowExpertAdvisors: string;
  swapFree: string;
  executionBook: string;
  brokerType: string;
  brokerServer: string;
  managerGroup: string;
  leverage: string;
  accountLabel: string;
}

export function buildAccountConfigCsvRow(
  snapshot: AccountConfigurationSnapshot,
): AccountConfigCsvRow {
  const c = snapshot.config;
  return {
    login: snapshot.login,
    trader: snapshot.traderName,
    platform: snapshot.platform,
    phase: snapshot.effectivePhase,
    status: snapshot.effectiveStatus,
    closeOnly: snapshot.closeOnlyActive ? "Yes" : "No",
    initialBalance: snapshot.initialBalance,
    effectiveBalance: snapshot.effectiveBalance,
    effectiveEquity: snapshot.effectiveEquity,
    effectivePnl: snapshot.effectivePnl,
    profitSplit: c.profitSplit,
    payoutFrequency: c.payoutFrequency,
    drawdownModel: c.drawdownModel,
    dailyLossLimitPct: c.dailyLossLimitPct,
    maxDrawdownPct: c.maxDrawdownPct,
    profitTargetPct: c.profitTargetPct,
    drawdownLocked: c.drawdownLocked ? "Yes" : "No",
    hwmLockAtInitial: c.hwmLockAtInitial ? "Yes" : "No",
    consistencyCapPct: c.consistencyCapPct,
    allowNewsTrading: c.allowNewsTrading ? "Yes" : "No",
    allowWeekendHolding: c.allowWeekendHolding ? "Yes" : "No",
    allowExpertAdvisors: c.allowExpertAdvisors ? "Yes" : "No",
    swapFree: c.swapFree ? "Yes" : "No",
    executionBook: c.executionBook,
    brokerType: c.brokerType,
    brokerServer: c.brokerServer,
    managerGroup: c.managerGroup,
    leverage: c.leverage,
    accountLabel: c.accountLabel,
  };
}
