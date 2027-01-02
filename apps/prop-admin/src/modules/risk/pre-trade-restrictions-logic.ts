/**
 * Pure SSR-safe domain logic for the Pre-Trade Restrictions Workbench
 * (`?view=pre-trade-restrictions`).
 *
 * Adds emergency kill-switch policy, order-sizing/SL caps, live Weekend
 * Trading Pass exemption checks, conflict detection (expired news windows,
 * allow/deny symbol collisions, leverage tier clashes, invalid session hours),
 * full 8-gate dry-run trace evaluation, blocked-trade filtering, validations,
 * and CSV export rows.
 */

import type {
  BlockedTrade,
  HolidayCalendar,
  LeverageTier,
  NewsWindow,
  SymbolRestriction,
  TradingHours,
} from "@/lib/pre-trade-restriction-store";

export interface PreTradeOrderGuardPolicy {
  killSwitchActive: boolean;
  killSwitchReason: string;
  killSwitchUpdatedBy: string;
  killSwitchUpdatedAt: string | null;
  maxLotFx: number;
  maxLotMetalsIndices: number;
  maxLotCrypto: number;
  maxOpenPositions: number;
  requireStopLossOnEntry: boolean;
  honorWeekendTradingPass: boolean;
}

export const DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY: PreTradeOrderGuardPolicy = {
  killSwitchActive: false,
  killSwitchReason: "",
  killSwitchUpdatedBy: "",
  killSwitchUpdatedAt: null,
  maxLotFx: 15,
  maxLotMetalsIndices: 5,
  maxLotCrypto: 2,
  maxOpenPositions: 10,
  requireStopLossOnEntry: false,
  honorWeekendTradingPass: true,
};

export interface PreTradeConflict {
  id: string;
  kind:
    | "expired_news_window"
    | "symbol_allow_deny_overlap"
    | "leverage_tier_overlap"
    | "invalid_hours_window";
  severity: "critical" | "warning";
  message: string;
}

export type DryRunGateKey =
  | "kill_switch"
  | "holiday"
  | "weekend"
  | "news"
  | "symbol"
  | "leverage"
  | "order_sizing"
  | "hours";

export interface DryRunGateTraceItem {
  gate: DryRunGateKey;
  label: string;
  passed: boolean;
  exemptNote?: string;
  detail: string;
}

export interface FullDryRunRequest {
  accountId: string;
  symbol: string;
  side: "buy" | "sell";
  volume: number;
  leverage: number;
  phase: string;
  programId?: string;
  at: Date;
  hasStopLoss: boolean;
  openPositionsCount: number;
  hasWeekendPass: boolean;
}

export interface FullDryRunEvaluation {
  allowed: boolean;
  primaryBlockGate: DryRunGateKey | null;
  primaryReason: string | null;
  gates: DryRunGateTraceItem[];
}

export function classifyOrderAssetBucket(
  symbol: string,
): "crypto" | "metals_indices" | "fx" {
  const upper = symbol.trim().toUpperCase();
  if (/^(BTC|ETH|SOL|XRP|LTC|DOGE)/.test(upper)) return "crypto";
  if (
    /^(XAU|XAG|XPT|XPD)/.test(upper) ||
    /(SP500|US500|NAS100|US100|NDX|US30|GER40|DAX|UK100|JP225)/.test(upper)
  ) {
    return "metals_indices";
  }
  return "fx";
}

function splitSymbols(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
}

function programListsOverlap(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return true;
  return a.some((p) => b.includes(p));
}

export function detectPreTradeConflicts(input: {
  newsWindows: NewsWindow[];
  symbolRestrictions: SymbolRestriction[];
  leverageTiers: LeverageTier[];
  tradingHours: TradingHours[];
  referenceNowMs?: number;
}): PreTradeConflict[] {
  const {
    newsWindows,
    symbolRestrictions,
    leverageTiers,
    tradingHours,
    referenceNowMs = Date.now(),
  } = input;

  const conflicts: PreTradeConflict[] = [];

  // 1. Enabled news windows that already expired.
  for (const nw of newsWindows) {
    if (!nw.enabled) continue;
    const endMs = new Date(nw.endTime).getTime();
    if (Number.isFinite(endMs) && endMs < referenceNowMs) {
      conflicts.push({
        id: `exp-nw-${nw.id}`,
        kind: "expired_news_window",
        severity: "warning",
        message: `Enabled news window "${nw.name}" (${nw.symbol}) has already expired.`,
      });
    }
  }

  // 2. Explicit symbols appearing in both enabled allow and deny rules.
  const denyRules = symbolRestrictions.filter((r) => r.enabled && r.action === "deny");
  const allowRules = symbolRestrictions.filter((r) => r.enabled && r.action === "allow");
  for (const deny of denyRules) {
    const denySyms = splitSymbols(deny.symbols).filter((s) => s !== "*");
    for (const allow of allowRules) {
      if (!programListsOverlap(deny.appliesToPrograms, allow.appliesToPrograms)) {
        continue;
      }
      const allowSyms = splitSymbols(allow.symbols);
      const overlap = denySyms.filter((s) => allowSyms.includes(s));
      if (overlap.length > 0) {
        conflicts.push({
          id: `sym-ov-${deny.id}-${allow.id}`,
          kind: "symbol_allow_deny_overlap",
          severity: "critical",
          message: `Symbol conflict (${overlap.join(", ")}): denied by "${deny.name}" and allowed by "${allow.name}". Deny takes precedence.`,
        });
      }
    }
  }

  // 3. Enabled leverage tiers targeting same phase with overlapping program scope and different cap.
  const enabledTiers = leverageTiers.filter((t) => t.enabled);
  for (let i = 0; i < enabledTiers.length; i += 1) {
    for (let j = i + 1; j < enabledTiers.length; j += 1) {
      const a = enabledTiers[i];
      const b = enabledTiers[j];
      if (!programListsOverlap(a.appliesToPrograms, b.appliesToPrograms)) {
        continue;
      }
      const sharedPhases = a.appliesToPhases.filter((p) =>
        b.appliesToPhases.includes(p),
      );
      if (
        sharedPhases.length > 0 &&
        a.maxLeverage !== b.maxLeverage
      ) {
        conflicts.push({
          id: `lev-ov-${a.id}-${b.id}`,
          kind: "leverage_tier_overlap",
          severity: "warning",
          message: `Leverage tier overlap on ${sharedPhases.join(", ")}: "${a.name}" (1:${a.maxLeverage}) vs "${b.name}" (1:${b.maxLeverage}).`,
        });
      }
    }
  }

  // 4. Invalid trading hours windows (start >= end or no active days).
  for (const h of tradingHours) {
    if (!h.enabled) continue;
    if (h.days.length === 0 || h.startTime >= h.endTime) {
      conflicts.push({
        id: `hrs-inv-${h.id}`,
        kind: "invalid_hours_window",
        severity: "critical",
        message: `Trading session "${h.name}" has an invalid window (${h.startTime}–${h.endTime}, ${h.days.length} day(s)).`,
      });
    }
  }

  return conflicts;
}

export function evaluateAllPreTradeGates(input: {
  request: FullDryRunRequest;
  newsWindows: NewsWindow[];
  symbolRestrictions: SymbolRestriction[];
  leverageTiers: LeverageTier[];
  tradingHours: TradingHours[];
  holidays: HolidayCalendar[];
  orderGuard: PreTradeOrderGuardPolicy;
}): FullDryRunEvaluation {
  const {
    request,
    newsWindows,
    symbolRestrictions,
    leverageTiers,
    tradingHours,
    holidays,
    orderGuard,
  } = input;

  const symbol = request.symbol.trim().toUpperCase();
  const bucket = classifyOrderAssetBucket(symbol);
  const now = request.at;
  const gates: DryRunGateTraceItem[] = [];

  // Gate 1: Emergency Kill-Switch
  if (orderGuard.killSwitchActive) {
    gates.push({
      gate: "kill_switch",
      label: "Emergency Kill-Switch",
      passed: false,
      detail: `Close-only mode active: ${orderGuard.killSwitchReason || "Global halt triggered"}`,
    });
  } else {
    gates.push({
      gate: "kill_switch",
      label: "Emergency Kill-Switch",
      passed: true,
      detail: "Global order flow is live.",
    });
  }

  // Gate 2: Holiday Calendar
  const dayIso = now.toISOString().slice(0, 10);
  const holiday = holidays.find((h) => h.enabled && h.date === dayIso);
  if (holiday) {
    gates.push({
      gate: "holiday",
      label: "Holiday Calendar",
      passed: false,
      detail: `Market halted for ${holiday.name} (${holiday.region}).`,
    });
  } else {
    gates.push({
      gate: "holiday",
      label: "Holiday Calendar",
      passed: true,
      detail: `No active halt scheduled on ${dayIso}.`,
    });
  }

  // Gate 3: Weekend / Weekend Pass Exemption
  const dow = now.getUTCDay();
  const isWeekend = dow === 0 || dow === 6;
  if (isWeekend && bucket !== "crypto") {
    if (orderGuard.honorWeekendTradingPass && request.hasWeekendPass) {
      gates.push({
        gate: "weekend",
        label: "Weekend Session",
        passed: true,
        exemptNote: "Weekend Trading Pass",
        detail: "Order allowed via active Weekend Trading Pass entitlement.",
      });
    } else {
      gates.push({
        gate: "weekend",
        label: "Weekend Session",
        passed: false,
        detail: `Weekend trading closed for ${symbol} (no active Weekend Pass).`,
      });
    }
  } else if (isWeekend && bucket === "crypto") {
    gates.push({
      gate: "weekend",
      label: "Weekend Session",
      passed: true,
      exemptNote: "24/7 Crypto",
      detail: "Crypto asset trades continuously across weekends.",
    });
  } else {
    gates.push({
      gate: "weekend",
      label: "Weekend Session",
      passed: true,
      detail: "Regular weekday session.",
    });
  }

  // Gate 4: News Blackout Windows
  const hitNews = newsWindows.find((nw) => {
    if (!nw.enabled) return false;
    const nwSym = nw.symbol.trim().toUpperCase();
    if (nwSym !== "*" && nwSym !== symbol) return false;
    const start = new Date(nw.startTime).getTime();
    const end = new Date(nw.endTime).getTime();
    const ts = now.getTime();
    return ts >= start && ts <= end;
  });
  if (hitNews) {
    gates.push({
      gate: "news",
      label: "News Blackout",
      passed: false,
      detail: `Blocked during "${hitNews.name}" (${hitNews.severity} impact).`,
    });
  } else {
    gates.push({
      gate: "news",
      label: "News Blackout",
      passed: true,
      detail: `No active news embargo on ${symbol} at selected timestamp.`,
    });
  }

  // Gate 5: Symbol Allow / Deny
  const denyHit = symbolRestrictions.find((r) => {
    if (!r.enabled || r.action !== "deny") return false;
    if (
      request.programId &&
      r.appliesToPrograms.length > 0 &&
      !r.appliesToPrograms.includes(request.programId)
    ) {
      return false;
    }
    const syms = splitSymbols(r.symbols);
    return syms.includes("*") || syms.includes(symbol);
  });
  const activeAllowLists = symbolRestrictions.filter(
    (r) =>
      r.enabled &&
      r.action === "allow" &&
      (!request.programId ||
        r.appliesToPrograms.length === 0 ||
        r.appliesToPrograms.includes(request.programId)),
  );
  if (denyHit) {
    gates.push({
      gate: "symbol",
      label: "Symbol Rules",
      passed: false,
      detail: `${symbol} denied by "${denyHit.name}": ${denyHit.reason}`,
    });
  } else if (activeAllowLists.length > 0) {
    const allowed = activeAllowLists.some((r) => {
      const syms = splitSymbols(r.symbols);
      return syms.includes("*") || syms.includes(symbol);
    });
    gates.push({
      gate: "symbol",
      label: "Symbol Rules",
      passed: allowed,
      detail: allowed
        ? `${symbol} is present on active allow-list.`
        : `${symbol} is not on the active symbol allow-list.`,
    });
  } else {
    gates.push({
      gate: "symbol",
      label: "Symbol Rules",
      passed: true,
      detail: `${symbol} permitted by symbol policy.`,
    });
  }

  // Gate 6: Leverage Tier Cap
  const hitTier = leverageTiers.find((tier) => {
    if (!tier.enabled) return false;
    if (
      request.programId &&
      tier.appliesToPrograms.length > 0 &&
      !tier.appliesToPrograms.includes(request.programId)
    ) {
      return false;
    }
    if (
      tier.appliesToPhases.length > 0 &&
      !tier.appliesToPhases.includes(request.phase)
    ) {
      return false;
    }
    return request.leverage > tier.maxLeverage;
  });
  if (hitTier) {
    gates.push({
      gate: "leverage",
      label: "Leverage Cap",
      passed: false,
      detail: `Requested 1:${request.leverage} exceeds 1:${hitTier.maxLeverage} (${hitTier.name}).`,
    });
  } else {
    gates.push({
      gate: "leverage",
      label: "Leverage Cap",
      passed: true,
      detail: `1:${request.leverage} within phase tier limit (${request.phase}).`,
    });
  }

  // Gate 7: Order-Sizing, Max Open Positions & Mandatory SL
  const maxLot =
    bucket === "crypto"
      ? orderGuard.maxLotCrypto
      : bucket === "metals_indices"
        ? orderGuard.maxLotMetalsIndices
        : orderGuard.maxLotFx;

  if (request.volume > maxLot) {
    gates.push({
      gate: "order_sizing",
      label: "Order Sizing & SL",
      passed: false,
      detail: `Volume ${request.volume} lots exceeds ${bucket} cap of ${maxLot} lots.`,
    });
  } else if (request.openPositionsCount >= orderGuard.maxOpenPositions) {
    gates.push({
      gate: "order_sizing",
      label: "Order Sizing & SL",
      passed: false,
      detail: `Open positions (${request.openPositionsCount}) reached max cap (${orderGuard.maxOpenPositions}).`,
    });
  } else if (orderGuard.requireStopLossOnEntry && !request.hasStopLoss) {
    gates.push({
      gate: "order_sizing",
      label: "Order Sizing & SL",
      passed: false,
      detail: "Mandatory Stop-Loss policy requires an SL price on entry.",
    });
  } else {
    gates.push({
      gate: "order_sizing",
      label: "Order Sizing & SL",
      passed: true,
      detail: `${request.volume} / ${maxLot} max lots · ${request.openPositionsCount}/${orderGuard.maxOpenPositions} pos · SL ${request.hasStopLoss ? "attached" : "optional"}.`,
    });
  }

  // Gate 8: Trading Hours
  const relevantHours = tradingHours.filter((h) => {
    if (!h.enabled) return false;
    return bucket === "crypto" ? h.id === "hours-crypto" : h.id === "hours-forex";
  });
  if (relevantHours.length === 0) {
    gates.push({
      gate: "hours",
      label: "Session Hours",
      passed: true,
      detail: "No session hour restriction active for this asset class.",
    });
  } else {
    const inside = relevantHours.some((h) => {
      if (!h.days.includes(dow)) return false;
      try {
        const hm = new Intl.DateTimeFormat("en-GB", {
          timeZone: h.timezone,
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(now);
        return hm >= h.startTime && hm <= h.endTime;
      } catch {
        const hm = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
        return hm >= h.startTime && hm <= h.endTime;
      }
    });
    const ref = relevantHours[0];
    gates.push({
      gate: "hours",
      label: "Session Hours",
      passed: inside,
      detail: inside
        ? `Inside ${ref.name} (${ref.startTime}–${ref.endTime} ${ref.timezone}).`
        : `Outside ${ref.name} (${ref.startTime}–${ref.endTime} ${ref.timezone}).`,
    });
  }

  const firstFailed = gates.find((g) => !g.passed) ?? null;
  return {
    allowed: firstFailed === null,
    primaryBlockGate: firstFailed?.gate ?? null,
    primaryReason: firstFailed?.detail ?? null,
    gates,
  };
}

export function validateOrderGuardPolicy(
  policy: PreTradeOrderGuardPolicy,
): string | null {
  if (policy.killSwitchActive && policy.killSwitchReason.trim().length < 8) {
    return "Provide a kill-switch halt rationale (min 8 characters).";
  }
  const caps = [
    policy.maxLotFx,
    policy.maxLotMetalsIndices,
    policy.maxLotCrypto,
  ];
  if (caps.some((c) => !Number.isFinite(c) || c < 0.1 || c > 500)) {
    return "Max lot caps must be between 0.1 and 500 lots.";
  }
  if (
    !Number.isInteger(policy.maxOpenPositions) ||
    policy.maxOpenPositions < 1 ||
    policy.maxOpenPositions > 200
  ) {
    return "Max open positions must be an integer between 1 and 200.";
  }
  return null;
}

export function validateTradingHoursInput(input: {
  startTime: string;
  endTime: string;
  days: number[];
  timezone: string;
}): string | null {
  const re = /^([01]\d|2[0-3]):([0-5]\d)$/;
  if (!re.test(input.startTime.trim()) || !re.test(input.endTime.trim())) {
    return "Start and end times must use 24-hour HH:MM format.";
  }
  if (input.startTime >= input.endTime) {
    return "Session end time must be strictly after start time.";
  }
  if (input.days.length === 0) {
    return "Select at least one active trading day.";
  }
  if (!input.timezone.trim()) {
    return "Enter an IANA timezone (e.g. UTC or America/New_York).";
  }
  return null;
}

export function filterBlockedTrades(
  trades: BlockedTrade[],
  filters: {
    search: string;
    gate: "all" | BlockedTrade["restrictionType"];
  },
): BlockedTrade[] {
  const q = filters.search.trim().toLowerCase();
  return trades.filter((b) => {
    if (filters.gate !== "all" && b.restrictionType !== filters.gate) {
      return false;
    }
    if (q) {
      const hay = `${b.accountId} ${b.accountLogin ?? ""} ${b.symbol} ${b.side} ${b.restrictionType} ${b.reason}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function buildBlockedTradesCsvRows(
  trades: BlockedTrade[],
): Record<string, string | number>[] {
  return trades.map((b) => ({
    ID: b.id,
    Timestamp: b.timestamp,
    AccountID: b.accountId,
    AccountLogin: b.accountLogin ?? "",
    Symbol: b.symbol,
    Side: b.side,
    Volume: b.volume,
    RestrictionGate: b.restrictionType,
    RestrictionID: b.restrictionId,
    Reason: b.reason,
  }));
}
