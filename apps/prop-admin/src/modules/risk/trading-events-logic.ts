/**
 * Pure SSR-safe domain logic for Trading Event Rules & Surveillance
 * (`?view=trading-events`).
 *
 * Adds:
 * - Complete 5-category rule engine (`news`, `copy`, `inverse`, `weekend`, `tick-scalping`).
 * - Real prop-firm parameters: `phaseScope`, `enforcement`, `strikeThreshold`,
 *   `exemptAddonHolders`, and quantitative detection thresholds.
 * - Dry-run trade simulator (`simulateTradeAgainstRules`).
 * - Tenant-bound violations queue with persisted disposition overrides.
 */

import type {
  TradingAccount,
  TradingEventRule,
} from "@/lib/platform/mock-data";

export type EventRuleCategory =
  | "news"
  | "copy"
  | "inverse"
  | "weekend"
  | "tick-scalping";

export type PhaseScope = "all" | "funded-only" | "evaluation-only";

export type EnforcementAction =
  | "notify_warn"
  | "flag_review"
  | "soft_deduct"
  | "hard_breach";

export type ViolationStatus =
  | "pending"
  | "forgiven"
  | "profit_deducted"
  | "hard_breach";

export interface EnhancedTradingEventRule {
  id: string;
  type: EventRuleCategory;
  name: string;
  description: string;
  symbol: string;
  severity: "warning" | "critical";
  enforcement: EnforcementAction;
  phaseScope: PhaseScope;
  strikeThreshold: number;
  exemptAddonHolders: boolean;
  thresholdValue: number;
  thresholdUnit: string;
  active: boolean;
  isCustom?: boolean;
}

export interface ViolationOverride {
  status: ViolationStatus;
  note: string;
  actor: string;
  atIso: string;
  escalatedCaseId?: string;
}

export interface TradingViolationItem {
  id: string;
  category: EventRuleCategory;
  ruleId: string;
  accountId: string;
  traderId: string;
  login: string;
  traderName: string;
  phase: TradingAccount["phase"];
  eventName: string;
  symbol: string;
  filledAt: string;
  metricLabel: string;
  profitUsd: number;
  priorStrikes: number;
  hasAddonExemption: boolean;
  status: ViolationStatus;
  dispositionNote?: string;
  dispositionActor?: string;
  dispositionAt?: string;
  escalatedCaseId?: string;
}

export interface SimulationInput {
  category: EventRuleCategory;
  symbol: string;
  phase: TradingAccount["phase"];
  observedValue: number;
  profitUsd: number;
  priorStrikes: number;
  hasAddonExemption: boolean;
}

export interface SimulationVerdict {
  triggered: boolean;
  matchedRule: EnhancedTradingEventRule | null;
  verdict: "pass" | EnforcementAction;
  deductedUsd: number;
  summary: string;
}

export interface TradingEventsSummary {
  totalRules: number;
  activeRules: number;
  criticalRules: number;
  pendingViolations: number;
  pendingProfitAtRiskUsd: number;
  totalDeductedUsd: number;
  hardBreachesConfirmed: number;
  forgivenCount: number;
  byCategoryCount: Record<EventRuleCategory, number>;
}

export interface CategoryMeta {
  label: string;
  shortLabel: string;
  description: string;
  thresholdLabel: string;
  defaultThreshold: number;
  defaultUnit: string;
  relatedView: string;
  relatedViewLabel: string;
}

export const EVENT_RULE_CATEGORIES: EventRuleCategory[] = [
  "news",
  "copy",
  "inverse",
  "weekend",
  "tick-scalping",
];

export const CATEGORY_META: Record<EventRuleCategory, CategoryMeta> = {
  news: {
    label: "News Trading",
    shortLabel: "News",
    description:
      "Flag, deduct profits, or block trades executed within ±N minutes of high-impact economic releases.",
    thresholdLabel: "Embargo Window (± min)",
    defaultThreshold: 2,
    defaultUnit: "min",
    relatedView: "news-embargo-control",
    relatedViewLabel: "News Embargo Control",
  },
  copy: {
    label: "Copy Trading",
    shortLabel: "Copy",
    description:
      "Detect synchronized entries or exits across distinct accounts within millisecond latency tolerances.",
    thresholdLabel: "Entry Delta Tolerance (ms)",
    defaultThreshold: 500,
    defaultUnit: "ms",
    relatedView: "copy-trading-events",
    relatedViewLabel: "Copy Trading Events",
  },
  inverse: {
    label: "Inverse Trading",
    shortLabel: "Inverse",
    description:
      "Identify opposite-side hedging between correlated evaluation or funded accounts.",
    thresholdLabel: "Hedge Pairing Window (sec)",
    defaultThreshold: 30,
    defaultUnit: "sec",
    relatedView: "inverse-trading-events",
    relatedViewLabel: "Inverse Trading Events",
  },
  weekend: {
    label: "Weekend Hold",
    shortLabel: "Weekend",
    description:
      "Enforce market-close flattening rules ahead of Friday close to prevent Sunday gap risk.",
    thresholdLabel: "Pre-Close Cutoff (min)",
    defaultThreshold: 15,
    defaultUnit: "min-pre-close",
    relatedView: "weekend-trades",
    relatedViewLabel: "Weekend Trades",
  },
  "tick-scalping": {
    label: "Tick-Scalping / HFT",
    shortLabel: "Tick-Scalp",
    description:
      "Detect ultra-short duration trades and latency-arbitrage bursts exploiting stale LP quotes.",
    thresholdLabel: "Min Hold Duration (sec)",
    defaultThreshold: 3,
    defaultUnit: "sec-hold",
    relatedView: "execution-forensics",
    relatedViewLabel: "Execution Forensics",
  },
};

export const ENFORCEMENT_META: Record<
  EnforcementAction,
  { label: string; shortLabel: string; tone: "info" | "warning" | "danger" }
> = {
  notify_warn: { label: "Notify & Warn Trader", shortLabel: "Notify", tone: "info" },
  flag_review: { label: "Flag for Risk Review", shortLabel: "Flag", tone: "warning" },
  soft_deduct: { label: "Soft Breach — Deduct Profit", shortLabel: "Deduct", tone: "warning" },
  hard_breach: { label: "Hard Breach — Fail Account", shortLabel: "Hard Breach", tone: "danger" },
};

function mapLegacyAction(action: TradingEventRule["action"]): EnforcementAction {
  switch (action) {
    case "block":
      return "soft_deduct";
    case "flag":
      return "flag_review";
    case "notify":
    default:
      return "notify_warn";
  }
}

export function hydrateBaseRules(
  seedRules: TradingEventRule[],
): EnhancedTradingEventRule[] {
  const hydrated: EnhancedTradingEventRule[] = seedRules.map((r) => {
    const meta = CATEGORY_META[r.type];
    return {
      id: r.id,
      type: r.type,
      name: r.name,
      description: r.description,
      symbol: r.symbol,
      severity: r.severity,
      enforcement:
        r.type === "copy" && r.action === "block"
          ? "hard_breach"
          : mapLegacyAction(r.action),
      phaseScope: r.type === "weekend" ? "evaluation-only" : "funded-only",
      strikeThreshold: r.type === "copy" ? 1 : 2,
      exemptAddonHolders: r.type === "weekend" || r.type === "news",
      thresholdValue: meta.defaultThreshold,
      thresholdUnit: meta.defaultUnit,
      active: r.active,
      isCustom: false,
    };
  });

  // Add realistic default CPI news + Tick-Scalping rules so all 5 categories are populated.
  const extras: EnhancedTradingEventRule[] = [
    {
      id: "te-news-cpi",
      type: "news",
      name: "CPI / PCE High-Impact Window",
      description:
        "Deduct profits generated from positions opened or closed within ±2m of US CPI or Core PCE prints.",
      symbol: "XAUUSD, EURUSD, NAS100",
      severity: "critical",
      enforcement: "soft_deduct",
      phaseScope: "funded-only",
      strikeThreshold: 2,
      exemptAddonHolders: true,
      thresholdValue: 2,
      thresholdUnit: "min",
      active: true,
      isCustom: false,
    },
    {
      id: "te-ts-1",
      type: "tick-scalping",
      name: "Ultra-Short Tick Scalping (< 3s)",
      description:
        "Flag and deduct profits on trades held under 3 seconds exploiting simulated bridge fill latency.",
      symbol: "All",
      severity: "critical",
      enforcement: "soft_deduct",
      phaseScope: "all",
      strikeThreshold: 2,
      exemptAddonHolders: false,
      thresholdValue: 3,
      thresholdUnit: "sec-hold",
      active: true,
      isCustom: false,
    },
    {
      id: "te-ts-2",
      type: "tick-scalping",
      name: "Rapid Latency Burst (< 10s)",
      description:
        "Warn and queue execution-forensics review when winning XAUUSD/NAS100 fills close inside 10 seconds.",
      symbol: "XAUUSD, NAS100",
      severity: "warning",
      enforcement: "flag_review",
      phaseScope: "funded-only",
      strikeThreshold: 3,
      exemptAddonHolders: false,
      thresholdValue: 10,
      thresholdUnit: "sec-hold",
      active: true,
      isCustom: false,
    },
  ];

  const existingIds = new Set(hydrated.map((r) => r.id));
  for (const e of extras) {
    if (!existingIds.has(e.id)) hydrated.push(e);
  }
  return hydrated;
}

export function mergeEventRules(
  baseRules: EnhancedTradingEventRule[],
  overridesById: Record<string, Partial<EnhancedTradingEventRule>>,
  customRules: EnhancedTradingEventRule[],
  deletedIds: string[],
): EnhancedTradingEventRule[] {
  const deleted = new Set(deletedIds);
  const mergedBase = baseRules
    .filter((r) => !deleted.has(r.id))
    .map((r) => ({
      ...r,
      ...(overridesById[r.id] ?? {}),
    }));
  const mergedCustom = customRules
    .filter((r) => !deleted.has(r.id))
    .map((r) => ({
      ...r,
      ...(overridesById[r.id] ?? {}),
      isCustom: true,
    }));
  return [...mergedBase, ...mergedCustom];
}

export function symbolMatchesRule(
  ruleSymbol: string,
  candidateSymbol: string,
): boolean {
  const norm = ruleSymbol.trim().toLowerCase();
  if (!norm || norm === "all" || norm === "*") return true;
  const cand = candidateSymbol.trim().toLowerCase();
  return norm
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(cand);
}

function phaseMatchesScope(
  scope: PhaseScope,
  phase: TradingAccount["phase"],
): boolean {
  if (scope === "all") return true;
  if (scope === "funded-only") return phase === "funded";
  return phase !== "funded";
}

export function simulateTradeAgainstRules(
  rules: EnhancedTradingEventRule[],
  input: SimulationInput,
): SimulationVerdict {
  const candidates = rules.filter(
    (r) =>
      r.active &&
      r.type === input.category &&
      phaseMatchesScope(r.phaseScope, input.phase) &&
      symbolMatchesRule(r.symbol, input.symbol),
  );

  if (candidates.length === 0) {
    return {
      triggered: false,
      matchedRule: null,
      verdict: "pass",
      deductedUsd: 0,
      summary: "No active rule applies to this category, phase, and symbol.",
    };
  }

  // Evaluate highest-severity / strictest threshold first.
  const ordered = [...candidates].sort((a, b) => {
    const sevDiff =
      (b.severity === "critical" ? 1 : 0) - (a.severity === "critical" ? 1 : 0);
    if (sevDiff !== 0) return sevDiff;
    return b.thresholdValue - a.thresholdValue;
  });

  for (const rule of ordered) {
    if (input.observedValue > rule.thresholdValue) continue;

    if (rule.exemptAddonHolders && input.hasAddonExemption) {
      return {
        triggered: false,
        matchedRule: rule,
        verdict: "pass",
        deductedUsd: 0,
        summary: `Matched "${rule.name}" (${input.observedValue} ≤ ${rule.thresholdValue} ${rule.thresholdUnit}), but bypassed by paid add-on exemption.`,
      };
    }

    const nextStrikeCount = input.priorStrikes + 1;
    const escalated =
      nextStrikeCount >= rule.strikeThreshold &&
      rule.enforcement !== "hard_breach";
    const verdict: EnforcementAction = escalated
      ? "hard_breach"
      : rule.enforcement;
    const deductedUsd =
      verdict === "soft_deduct" ? Math.max(0, input.profitUsd) : 0;

    return {
      triggered: true,
      matchedRule: rule,
      verdict,
      deductedUsd,
      summary: escalated
        ? `Triggered "${rule.name}" (${input.observedValue} ≤ ${rule.thresholdValue} ${rule.thresholdUnit}). Strike #${nextStrikeCount} meets limit (${rule.strikeThreshold}) → escalated to Hard Breach.`
        : `Triggered "${rule.name}" (${input.observedValue} ≤ ${rule.thresholdValue} ${rule.thresholdUnit}) → ${ENFORCEMENT_META[verdict].label}${deductedUsd > 0 ? ` ($${deductedUsd.toLocaleString()})` : ""}.`,
    };
  }

  return {
    triggered: false,
    matchedRule: null,
    verdict: "pass",
    deductedUsd: 0,
    summary: `Cleared ${candidates.length} active rule(s): observed ${input.observedValue} is outside restricted threshold.`,
  };
}

export function buildTenantViolations(
  accounts: TradingAccount[],
  overridesByViolationId: Record<string, ViolationOverride> = {},
): TradingViolationItem[] {
  const funded = accounts.filter((a) => a.phase === "funded");
  const evals = accounts.filter((a) => a.phase !== "funded");
  const pick = (idx: number, preferFunded: boolean): TradingAccount => {
    const pool = preferFunded
      ? funded.length > 0
        ? funded
        : accounts
      : evals.length > 0
        ? evals
        : accounts;
    return (
      pool[idx % Math.max(1, pool.length)] ?? {
        id: `fallback-${idx}`,
        tenantId: "platform",
        traderId: `trader-${idx}`,
        traderName: `Trader ${idx + 1}`,
        login: `MT5-8820${idx + 1}0`,
        platform: "MT5",
        type: preferFunded ? "funded" : "challenge",
        phase: preferFunded ? "funded" : "phase-1",
        balance: 100_000,
        equity: 100_000,
        leverage: "1:100",
        currency: "USD",
        status: "active",
        createdAt: new Date().toISOString(),
      }
    );
  };

  const raw: Array<Omit<TradingViolationItem, "status">> = [
    {
      id: "NV-401",
      category: "news",
      ruleId: "te-1",
      ...(() => {
        const a = pick(0, true);
        return {
          accountId: a.id,
          traderId: a.traderId,
          login: a.login,
          traderName: a.traderName,
          phase: a.phase,
        };
      })(),
      eventName: "US Non-Farm Payrolls (NFP)",
      symbol: "XAUUSD",
      filledAt: "2026-12-04 13:30:18 UTC",
      metricLabel: "+18s post-release",
      profitUsd: 1_840,
      priorStrikes: 1,
      hasAddonExemption: false,
    },
    {
      id: "NV-402",
      category: "news",
      ruleId: "te-news-cpi",
      ...(() => {
        const a = pick(1, true);
        return {
          accountId: a.id,
          traderId: a.traderId,
          login: a.login,
          traderName: a.traderName,
          phase: a.phase,
        };
      })(),
      eventName: "US Core CPI YoY",
      symbol: "EURUSD",
      filledAt: "2026-12-10 13:29:12 UTC",
      metricLabel: "-48s pre-release",
      profitUsd: 920,
      priorStrikes: 0,
      hasAddonExemption: true,
    },
    {
      id: "CP-403",
      category: "copy",
      ruleId: "te-3",
      ...(() => {
        const a = pick(2, true);
        return {
          accountId: a.id,
          traderId: a.traderId,
          login: a.login,
          traderName: a.traderName,
          phase: a.phase,
        };
      })(),
      eventName: "Cross-Account Synchronized Copy",
      symbol: "NAS100",
      filledAt: "2026-12-11 19:01:05 UTC",
      metricLabel: "140ms Δ fill",
      profitUsd: 2_450,
      priorStrikes: 0,
      hasAddonExemption: false,
    },
    {
      id: "INV-404",
      category: "inverse",
      ruleId: "te-4",
      ...(() => {
        const a = pick(0, false);
        return {
          accountId: a.id,
          traderId: a.traderId,
          login: a.login,
          traderName: a.traderName,
          phase: a.phase,
        };
      })(),
      eventName: "Opposite-Side Hedge Pair Detected",
      symbol: "EURUSD",
      filledAt: "2026-12-11 15:42:09 UTC",
      metricLabel: "9s hedge gap",
      profitUsd: 1_560,
      priorStrikes: 1,
      hasAddonExemption: false,
    },
    {
      id: "WK-405",
      category: "weekend",
      ruleId: "te-5",
      ...(() => {
        const a = pick(1, false);
        return {
          accountId: a.id,
          traderId: a.traderId,
          login: a.login,
          traderName: a.traderName,
          phase: a.phase,
        };
      })(),
      eventName: "Friday Market Close Rollover Hold",
      symbol: "GBPUSD",
      filledAt: "2026-12-11 21:58:40 UTC",
      metricLabel: "2m pre-close",
      profitUsd: 640,
      priorStrikes: 0,
      hasAddonExemption: false,
    },
    {
      id: "TS-406",
      category: "tick-scalping",
      ruleId: "te-ts-1",
      ...(() => {
        const a = pick(3, true);
        return {
          accountId: a.id,
          traderId: a.traderId,
          login: a.login,
          traderName: a.traderName,
          phase: a.phase,
        };
      })(),
      eventName: "Ultra-Short Tick Scalp",
      symbol: "XAUUSD",
      filledAt: "2026-12-12 14:12:03 UTC",
      metricLabel: "1.2s hold",
      profitUsd: 1_120,
      priorStrikes: 1,
      hasAddonExemption: false,
    },
  ];

  return raw.map((item) => {
    const ov = overridesByViolationId[item.id];
    if (!ov) return { ...item, status: "pending" };
    return {
      ...item,
      status: ov.status,
      dispositionNote: ov.note,
      dispositionActor: ov.actor,
      dispositionAt: ov.atIso,
      escalatedCaseId: ov.escalatedCaseId,
    };
  });
}

export function computeTradingEventsSummary(
  rules: EnhancedTradingEventRule[],
  violations: TradingViolationItem[],
): TradingEventsSummary {
  const byCategoryCount: Record<EventRuleCategory, number> = {
    news: 0,
    copy: 0,
    inverse: 0,
    weekend: 0,
    "tick-scalping": 0,
  };
  for (const r of rules) {
    byCategoryCount[r.type] = (byCategoryCount[r.type] ?? 0) + 1;
  }
  const pending = violations.filter((v) => v.status === "pending");
  const deducted = violations.filter((v) => v.status === "profit_deducted");
  return {
    totalRules: rules.length,
    activeRules: rules.filter((r) => r.active).length,
    criticalRules: rules.filter((r) => r.severity === "critical").length,
    pendingViolations: pending.length,
    pendingProfitAtRiskUsd: pending.reduce((s, v) => s + v.profitUsd, 0),
    totalDeductedUsd: deducted.reduce((s, v) => s + v.profitUsd, 0),
    hardBreachesConfirmed: violations.filter((v) => v.status === "hard_breach")
      .length,
    forgivenCount: violations.filter((v) => v.status === "forgiven").length,
    byCategoryCount,
  };
}

export function validateEventRule(
  rule: Pick<
    EnhancedTradingEventRule,
    "name" | "symbol" | "thresholdValue" | "strikeThreshold"
  >,
): string | null {
  if (rule.name.trim().length < 3) {
    return "Rule name must be at least 3 characters.";
  }
  if (!rule.symbol.trim()) {
    return "Specify at least one symbol or 'All'.";
  }
  if (!Number.isFinite(rule.thresholdValue) || rule.thresholdValue <= 0) {
    return "Detection threshold must be greater than 0.";
  }
  if (
    !Number.isInteger(rule.strikeThreshold) ||
    rule.strikeThreshold < 1 ||
    rule.strikeThreshold > 5
  ) {
    return "Strike threshold must be an integer between 1 and 5.";
  }
  return null;
}

export function validateDispositionReason(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide a compliance rationale of at least 8 characters.";
  }
  return null;
}

export function buildRulesCsvRows(
  rules: EnhancedTradingEventRule[],
): Record<string, string | number>[] {
  return rules.map((r) => ({
    id: r.id,
    category: r.type,
    name: r.name,
    symbol: r.symbol,
    phaseScope: r.phaseScope,
    threshold: `${r.thresholdValue} ${r.thresholdUnit}`,
    strikeThreshold: r.strikeThreshold,
    exemptAddonHolders: r.exemptAddonHolders ? "yes" : "no",
    severity: r.severity,
    enforcement: r.enforcement,
    active: r.active ? "yes" : "no",
    isCustom: r.isCustom ? "yes" : "no",
  }));
}

export function buildViolationsCsvRows(
  violations: TradingViolationItem[],
): Record<string, string | number>[] {
  return violations.map((v) => ({
    id: v.id,
    category: v.category,
    ruleId: v.ruleId,
    accountId: v.accountId,
    login: v.login,
    traderName: v.traderName,
    phase: v.phase,
    eventName: v.eventName,
    symbol: v.symbol,
    metric: v.metricLabel,
    filledAt: v.filledAt,
    profitUsd: v.profitUsd,
    priorStrikes: v.priorStrikes,
    addonExemption: v.hasAddonExemption ? "yes" : "no",
    status: v.status,
    dispositionActor: v.dispositionActor ?? "",
    dispositionNote: v.dispositionNote ?? "",
    escalatedCaseId: v.escalatedCaseId ?? "",
  }));
}
