/**
 * Shared Multi-Archetype Policy Pack, Canonical Instrument & Margin Engine,
 * Multi-Bridge Symbol Normalization, and Operational State Store.
 */

import { publishCrossAppEvent } from "./cross-app-broadcast";
import { inferPropFirmType, type PropFirmTypeId } from "./prop-firm-types";

/* -------------------------------------------------------------------------- */
/* 1.1 Tenant Archetype Policy Pack                                           */
/* -------------------------------------------------------------------------- */

export type PropFirmArchetype = "forex_cfd" | "futures" | "equities_options" | "crypto";

export interface TenantArchetypeConfig {
  tenantId: string;
  enabledArchetypes: PropFirmArchetype[];
  primaryArchetype: PropFirmArchetype;
  terminology: {
    sizeUnit: "lots" | "contracts" | "shares" | "units";
    accountLabel: string;
    dailyResetTimezone: "America/New_York" | "UTC" | "Europe/London";
    dailyResetTime: string; // "17:00" FX, "17:00" CME, "16:00" US Equities, "00:00" Crypto
  };
  riskEngine: {
    drawdownMode: "static" | "eod_trailing" | "intraday_trailing" | "utc_rolling_24h";
    trailingLockAtStartingBalance: boolean;
    trailingLockBufferUsd: number; // e.g., $100 on futures funded accounts
    enforceSessionFlatten: boolean;
    flattenCutoffTimeEt?: string; // e.g., "16:59" for CME futures
    enforce0DteCutoffMinutes?: number; // e.g., 30 min before 16:00 ET for options
  };
  updatedAt?: string;
  updatedBy?: string;
}

export function mapPropFirmTypeToArchetype(firmType: PropFirmTypeId): PropFirmArchetype {
  if (firmType === "fx_cfd") return "forex_cfd";
  return firmType;
}

export function mapArchetypeToPropFirmType(archetype: PropFirmArchetype): PropFirmTypeId {
  if (archetype === "forex_cfd") return "fx_cfd";
  return archetype;
}

export const ARCHETYPE_LABELS: Record<PropFirmArchetype, string> = {
  forex_cfd: "Forex & Multi-Asset CFD",
  futures: "Futures (CME / Globex)",
  equities_options: "Equities & Options",
  crypto: "Crypto (24/7 Spot & Perps)",
};

export const ARCHETYPE_SHORT_LABELS: Record<PropFirmArchetype, string> = {
  forex_cfd: "Forex & CFD",
  futures: "Futures",
  equities_options: "Equities & Options",
  crypto: "Crypto 24/7",
};

export function buildDefaultArchetypeConfig(
  tenantId: string,
  primaryArchetype?: PropFirmArchetype,
): TenantArchetypeConfig {
  const inferred =
    primaryArchetype ?? mapPropFirmTypeToArchetype(inferPropFirmType({ id: tenantId }));

  if (inferred === "futures") {
    return {
      tenantId,
      enabledArchetypes: ["futures"],
      primaryArchetype: "futures",
      terminology: {
        sizeUnit: "contracts",
        accountLabel: "Futures Combine",
        dailyResetTimezone: "America/New_York",
        dailyResetTime: "17:00",
      },
      riskEngine: {
        drawdownMode: "eod_trailing",
        trailingLockAtStartingBalance: true,
        trailingLockBufferUsd: 100,
        enforceSessionFlatten: true,
        flattenCutoffTimeEt: "16:59",
      },
      updatedAt: "2026-12-01T00:00:00.000Z",
      updatedBy: "System",
    };
  }

  if (inferred === "equities_options") {
    return {
      tenantId,
      enabledArchetypes: ["equities_options"],
      primaryArchetype: "equities_options",
      terminology: {
        sizeUnit: "shares",
        accountLabel: "Equities & Options Desk",
        dailyResetTimezone: "America/New_York",
        dailyResetTime: "16:00",
      },
      riskEngine: {
        drawdownMode: "static",
        trailingLockAtStartingBalance: false,
        trailingLockBufferUsd: 0,
        enforceSessionFlatten: true,
        flattenCutoffTimeEt: "15:55",
        enforce0DteCutoffMinutes: 30,
      },
      updatedAt: "2026-12-01T00:00:00.000Z",
      updatedBy: "System",
    };
  }

  if (inferred === "crypto") {
    return {
      tenantId,
      enabledArchetypes: ["crypto"],
      primaryArchetype: "crypto",
      terminology: {
        sizeUnit: "units",
        accountLabel: "24/7 Perps Account",
        dailyResetTimezone: "UTC",
        dailyResetTime: "00:00",
      },
      riskEngine: {
        drawdownMode: "utc_rolling_24h",
        trailingLockAtStartingBalance: false,
        trailingLockBufferUsd: 0,
        enforceSessionFlatten: false,
      },
      updatedAt: "2026-12-01T00:00:00.000Z",
      updatedBy: "System",
    };
  }

  // Default forex_cfd (can operate hybrid with crypto on tenant-alpha if enabled)
  return {
    tenantId,
    enabledArchetypes: ["forex_cfd", "crypto"],
    primaryArchetype: "forex_cfd",
    terminology: {
      sizeUnit: "lots",
      accountLabel: "Challenge Account",
      dailyResetTimezone: "America/New_York",
      dailyResetTime: "17:00",
    },
    riskEngine: {
      drawdownMode: "static",
      trailingLockAtStartingBalance: false,
      trailingLockBufferUsd: 0,
      enforceSessionFlatten: false,
    },
    updatedAt: "2026-12-01T00:00:00.000Z",
    updatedBy: "System",
  };
}

export function normalizeArchetypeConfig(
  raw: Partial<TenantArchetypeConfig> | undefined,
  tenantId: string,
): TenantArchetypeConfig {
  const primary: PropFirmArchetype =
    raw?.primaryArchetype &&
    (["forex_cfd", "futures", "equities_options", "crypto"] as const).includes(raw.primaryArchetype)
      ? raw.primaryArchetype
      : mapPropFirmTypeToArchetype(inferPropFirmType({ id: tenantId }));
  const base = buildDefaultArchetypeConfig(tenantId, primary);

  const enabled =
    Array.isArray(raw?.enabledArchetypes) && raw.enabledArchetypes.length > 0
      ? Array.from(
          new Set([
            primary,
            ...raw.enabledArchetypes.filter((a): a is PropFirmArchetype =>
              (["forex_cfd", "futures", "equities_options", "crypto"] as const).includes(a),
            ),
          ]),
        )
      : base.enabledArchetypes;

  return {
    tenantId,
    enabledArchetypes: enabled,
    primaryArchetype: primary,
    terminology: {
      sizeUnit: raw?.terminology?.sizeUnit ?? base.terminology.sizeUnit,
      accountLabel: raw?.terminology?.accountLabel?.trim() || base.terminology.accountLabel,
      dailyResetTimezone:
        raw?.terminology?.dailyResetTimezone ?? base.terminology.dailyResetTimezone,
      dailyResetTime: raw?.terminology?.dailyResetTime?.trim() || base.terminology.dailyResetTime,
    },
    riskEngine: {
      drawdownMode: raw?.riskEngine?.drawdownMode ?? base.riskEngine.drawdownMode,
      trailingLockAtStartingBalance:
        typeof raw?.riskEngine?.trailingLockAtStartingBalance === "boolean"
          ? raw.riskEngine.trailingLockAtStartingBalance
          : base.riskEngine.trailingLockAtStartingBalance,
      trailingLockBufferUsd:
        typeof raw?.riskEngine?.trailingLockBufferUsd === "number" &&
        Number.isFinite(raw.riskEngine.trailingLockBufferUsd)
          ? Math.max(0, raw.riskEngine.trailingLockBufferUsd)
          : base.riskEngine.trailingLockBufferUsd,
      enforceSessionFlatten:
        typeof raw?.riskEngine?.enforceSessionFlatten === "boolean"
          ? raw.riskEngine.enforceSessionFlatten
          : base.riskEngine.enforceSessionFlatten,
      flattenCutoffTimeEt:
        raw?.riskEngine?.flattenCutoffTimeEt ?? base.riskEngine.flattenCutoffTimeEt,
      enforce0DteCutoffMinutes:
        typeof raw?.riskEngine?.enforce0DteCutoffMinutes === "number"
          ? raw.riskEngine.enforce0DteCutoffMinutes
          : base.riskEngine.enforce0DteCutoffMinutes,
    },
    updatedAt: raw?.updatedAt ?? base.updatedAt,
    updatedBy: raw?.updatedBy ?? base.updatedBy,
  };
}

export const TENANT_ARCHETYPE_STORAGE_KEY = "pfaas:shared:tenant-archetypes:v1";
export const TENANT_ARCHETYPE_EVENT = "pfaas:tenant-archetypes:updated";

let archetypeMem: Record<string, TenantArchetypeConfig> = {};
let archetypeVersion = 0;
const archetypeListeners = new Set<() => void>();
let archetypeStorageBound = false;

function bindArchetypeStorage() {
  if (archetypeStorageBound || typeof window === "undefined") return;
  archetypeStorageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === TENANT_ARCHETYPE_STORAGE_KEY || e.key === null) {
      archetypeVersion += 1;
      archetypeListeners.forEach((fn) => fn());
    }
  });
}

function readArchetypeMap(): Record<string, Partial<TenantArchetypeConfig>> {
  if (typeof window === "undefined") return archetypeMem;
  try {
    const raw = window.localStorage.getItem(TENANT_ARCHETYPE_STORAGE_KEY);
    if (!raw) return archetypeMem;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, Partial<TenantArchetypeConfig>>;
    }
  } catch {
    // ignore storage read failures
  }
  return archetypeMem;
}

function writeArchetypeMap(next: Record<string, TenantArchetypeConfig>): void {
  archetypeMem = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(TENANT_ARCHETYPE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota failures
    }
    try {
      window.dispatchEvent(new CustomEvent(TENANT_ARCHETYPE_EVENT));
    } catch {
      // ignore
    }
  }
  archetypeVersion += 1;
  archetypeListeners.forEach((fn) => fn());
}

export function subscribeTenantArchetypeConfig(listener: () => void): () => void {
  bindArchetypeStorage();
  archetypeListeners.add(listener);
  return () => {
    archetypeListeners.delete(listener);
  };
}

export function getTenantArchetypeVersion(): number {
  return archetypeVersion;
}

export function readTenantArchetypeConfig(
  tenantId = "tenant-alpha",
  primaryFallback?: PropFirmArchetype,
): TenantArchetypeConfig {
  const map = readArchetypeMap();
  if (map[tenantId]) {
    return normalizeArchetypeConfig(map[tenantId], tenantId);
  }
  return buildDefaultArchetypeConfig(tenantId, primaryFallback);
}

export function updateTenantArchetypeConfig(
  tenantId: string,
  patch: Partial<Omit<TenantArchetypeConfig, "tenantId">>,
  updatedBy = "Super Admin",
): TenantArchetypeConfig {
  const current = readTenantArchetypeConfig(tenantId);
  const switchedPrimary =
    patch.primaryArchetype && patch.primaryArchetype !== current.primaryArchetype;
  const base = switchedPrimary
    ? buildDefaultArchetypeConfig(tenantId, patch.primaryArchetype)
    : current;
  const merged = normalizeArchetypeConfig(
    {
      ...base,
      ...patch,
      terminology: { ...base.terminology, ...(patch.terminology ?? {}) },
      riskEngine: { ...base.riskEngine, ...(patch.riskEngine ?? {}) },
      updatedAt: new Date().toISOString(),
      updatedBy,
    },
    tenantId,
  );
  const existing = readArchetypeMap();
  const nextAll: Record<string, TenantArchetypeConfig> = {};
  for (const key of Object.keys(existing)) {
    nextAll[key] = normalizeArchetypeConfig(existing[key], key);
  }
  nextAll[tenantId] = merged;
  writeArchetypeMap(nextAll);

  publishCrossAppEvent({
    type: "risk.rule-updated",
    source: "platform-admin",
    tenantId,
    actor: updatedBy,
    title: `Archetype Policy Updated (${ARCHETYPE_SHORT_LABELS[merged.primaryArchetype]})`,
    detail: `Unit: ${merged.terminology.sizeUnit} · Drawdown: ${merged.riskEngine.drawdownMode} · Reset: ${merged.terminology.dailyResetTime} ${merged.terminology.dailyResetTimezone}`,
    severity: "info",
    targetView: "risk",
  });

  return merged;
}

export function resetTenantArchetypeStore(): void {
  archetypeMem = {};
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(TENANT_ARCHETYPE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  archetypeVersion += 1;
  archetypeListeners.forEach((fn) => fn());
}

/* -------------------------------------------------------------------------- */
/* 1.2 Unified Canonical Instrument & Margin Schema                           */
/* -------------------------------------------------------------------------- */

export interface CanonicalInstrument {
  symbol: string;
  archetype: PropFirmArchetype;
  exchangeOrVenue: string;
  tickSize: number;
  tickValueUsd: number;
  contractMultiplier: number;
  marginModel:
    | "leverage_ratio"
    | "intraday_exchange_margin"
    | "reg_t"
    | "portfolio_margin"
    | "tiered_crypto_oi";
  defaultLeverage: number;
  intradayMarginPerUnitUsd?: number;
  futuresSpec?: {
    rootSymbol: string;
    microEquivalent?: string;
    expirationDate: string;
    rthCloseEt: string;
  };
  equityOptionSpec?: {
    underlying: string;
    borrowStatus: "ETB" | "HTB" | "RESTRICTED";
    locateFeePerShare?: number;
    optionType?: "CALL" | "PUT";
    strike?: number;
    expiry?: string;
  };
  cryptoSpec?: {
    settlementAsset: "USDT" | "USDC";
    fundingIntervalHours: 1 | 4 | 8;
    priceSource: "mark" | "index" | "last";
  };
}

export const CANONICAL_INSTRUMENTS: CanonicalInstrument[] = [
  {
    symbol: "EURUSD",
    archetype: "forex_cfd",
    exchangeOrVenue: "MT5-LP",
    tickSize: 0.00001,
    tickValueUsd: 1.0,
    contractMultiplier: 100000,
    marginModel: "leverage_ratio",
    defaultLeverage: 100,
  },
  {
    symbol: "XAUUSD",
    archetype: "forex_cfd",
    exchangeOrVenue: "MT5-LP",
    tickSize: 0.01,
    tickValueUsd: 1.0,
    contractMultiplier: 100,
    marginModel: "leverage_ratio",
    defaultLeverage: 30,
  },
  {
    symbol: "NAS100",
    archetype: "forex_cfd",
    exchangeOrVenue: "cTrader-LP",
    tickSize: 0.1,
    tickValueUsd: 0.1,
    contractMultiplier: 1,
    marginModel: "leverage_ratio",
    defaultLeverage: 20,
  },
  {
    symbol: "NQH27",
    archetype: "futures",
    exchangeOrVenue: "CME",
    tickSize: 0.25,
    tickValueUsd: 5.0,
    contractMultiplier: 20,
    marginModel: "intraday_exchange_margin",
    defaultLeverage: 20,
    intradayMarginPerUnitUsd: 1000,
    futuresSpec: {
      rootSymbol: "NQ",
      microEquivalent: "MNQH27",
      expirationDate: "2027-03-19",
      rthCloseEt: "16:00",
    },
  },
  {
    symbol: "ESH27",
    archetype: "futures",
    exchangeOrVenue: "CME",
    tickSize: 0.25,
    tickValueUsd: 12.5,
    contractMultiplier: 50,
    marginModel: "intraday_exchange_margin",
    defaultLeverage: 20,
    intradayMarginPerUnitUsd: 500,
    futuresSpec: {
      rootSymbol: "ES",
      microEquivalent: "MESH27",
      expirationDate: "2027-03-19",
      rthCloseEt: "16:00",
    },
  },
  {
    symbol: "MNQH27",
    archetype: "futures",
    exchangeOrVenue: "CME",
    tickSize: 0.25,
    tickValueUsd: 0.5,
    contractMultiplier: 2,
    marginModel: "intraday_exchange_margin",
    defaultLeverage: 20,
    intradayMarginPerUnitUsd: 100,
    futuresSpec: {
      rootSymbol: "MNQ",
      expirationDate: "2027-03-19",
      rthCloseEt: "16:00",
    },
  },
  {
    symbol: "CLG27",
    archetype: "futures",
    exchangeOrVenue: "NYMEX",
    tickSize: 0.01,
    tickValueUsd: 10.0,
    contractMultiplier: 1000,
    marginModel: "intraday_exchange_margin",
    defaultLeverage: 15,
    intradayMarginPerUnitUsd: 1250,
    futuresSpec: {
      rootSymbol: "CL",
      microEquivalent: "MCLG27",
      expirationDate: "2027-01-20",
      rthCloseEt: "14:30",
    },
  },
  {
    symbol: "AAPL",
    archetype: "equities_options",
    exchangeOrVenue: "NASDAQ",
    tickSize: 0.01,
    tickValueUsd: 0.01,
    contractMultiplier: 1,
    marginModel: "reg_t",
    defaultLeverage: 4,
    equityOptionSpec: {
      underlying: "AAPL",
      borrowStatus: "ETB",
      locateFeePerShare: 0,
    },
  },
  {
    symbol: "NVDA",
    archetype: "equities_options",
    exchangeOrVenue: "NASDAQ",
    tickSize: 0.01,
    tickValueUsd: 0.01,
    contractMultiplier: 1,
    marginModel: "reg_t",
    defaultLeverage: 4,
    equityOptionSpec: {
      underlying: "NVDA",
      borrowStatus: "HTB",
      locateFeePerShare: 0.018,
    },
  },
  {
    symbol: "AAPL270115C00250000",
    archetype: "equities_options",
    exchangeOrVenue: "OPRA",
    tickSize: 0.01,
    tickValueUsd: 1.0,
    contractMultiplier: 100,
    marginModel: "portfolio_margin",
    defaultLeverage: 1,
    equityOptionSpec: {
      underlying: "AAPL",
      borrowStatus: "ETB",
      optionType: "CALL",
      strike: 250,
      expiry: "2027-01-15",
    },
  },
  {
    symbol: "BTCUSDT-PERP",
    archetype: "crypto",
    exchangeOrVenue: "BYBIT",
    tickSize: 0.1,
    tickValueUsd: 0.1,
    contractMultiplier: 1,
    marginModel: "tiered_crypto_oi",
    defaultLeverage: 20,
    cryptoSpec: {
      settlementAsset: "USDT",
      fundingIntervalHours: 8,
      priceSource: "mark",
    },
  },
  {
    symbol: "ETHUSDT-PERP",
    archetype: "crypto",
    exchangeOrVenue: "BINANCE",
    tickSize: 0.01,
    tickValueUsd: 0.01,
    contractMultiplier: 1,
    marginModel: "tiered_crypto_oi",
    defaultLeverage: 20,
    cryptoSpec: {
      settlementAsset: "USDT",
      fundingIntervalHours: 8,
      priceSource: "mark",
    },
  },
  {
    symbol: "SOLUSDT-PERP",
    archetype: "crypto",
    exchangeOrVenue: "HYPERLIQUID",
    tickSize: 0.001,
    tickValueUsd: 0.001,
    contractMultiplier: 1,
    marginModel: "tiered_crypto_oi",
    defaultLeverage: 10,
    cryptoSpec: {
      settlementAsset: "USDC",
      fundingIntervalHours: 1,
      priceSource: "mark",
    },
  },
];

export interface CanonicalMarginCalculation {
  symbol: string;
  archetype: PropFirmArchetype;
  sizeUnit: "lots" | "contracts" | "shares" | "units";
  notionalUsd: number;
  requiredMarginUsd: number;
  dollarPerTick: number;
  stopRiskUsd: number;
  effectiveLeverage: number;
  locateFeeUsd: number;
}

export function computeCanonicalMarginAndRisk(
  instrument: CanonicalInstrument,
  size: number,
  entryPrice: number,
  stopDistanceTicks = 20,
  leverageOverride?: number,
): CanonicalMarginCalculation {
  const safeSize = Math.max(0, Number.isFinite(size) ? size : 0);
  const safePrice = Math.max(0, Number.isFinite(entryPrice) ? entryPrice : 0);
  const safeTicks = Math.max(0, Number.isFinite(stopDistanceTicks) ? stopDistanceTicks : 0);
  const leverage = Math.max(1, leverageOverride ?? instrument.defaultLeverage);

  const sizeUnit: CanonicalMarginCalculation["sizeUnit"] =
    instrument.archetype === "forex_cfd"
      ? "lots"
      : instrument.archetype === "futures"
        ? "contracts"
        : instrument.archetype === "equities_options"
          ? instrument.equityOptionSpec?.optionType
            ? "contracts"
            : "shares"
          : "units";

  const notionalUsd = safeSize * safePrice * instrument.contractMultiplier;
  let requiredMarginUsd = 0;

  if (instrument.marginModel === "intraday_exchange_margin") {
    requiredMarginUsd = safeSize * (instrument.intradayMarginPerUnitUsd ?? 1000);
  } else if (instrument.marginModel === "portfolio_margin") {
    requiredMarginUsd = notionalUsd;
  } else {
    requiredMarginUsd = notionalUsd / leverage;
  }

  const dollarPerTick = safeSize * instrument.tickValueUsd;
  const stopRiskUsd = dollarPerTick * safeTicks;
  const locateFeeUsd =
    instrument.equityOptionSpec?.borrowStatus === "HTB"
      ? safeSize * (instrument.equityOptionSpec.locateFeePerShare ?? 0)
      : 0;

  return {
    symbol: instrument.symbol,
    archetype: instrument.archetype,
    sizeUnit,
    notionalUsd: Number(notionalUsd.toFixed(2)),
    requiredMarginUsd: Number(requiredMarginUsd.toFixed(2)),
    dollarPerTick: Number(dollarPerTick.toFixed(4)),
    stopRiskUsd: Number(stopRiskUsd.toFixed(2)),
    effectiveLeverage:
      requiredMarginUsd > 0 ? Number((notionalUsd / requiredMarginUsd).toFixed(2)) : 0,
    locateFeeUsd: Number(locateFeeUsd.toFixed(2)),
  };
}

/* -------------------------------------------------------------------------- */
/* 1.3 Multi-Bridge Symbol Normalization                                      */
/* -------------------------------------------------------------------------- */

export interface BridgeSymbolMapping {
  id: string;
  canonicalSymbol: string;
  brokerPlatform: "MT5" | "MT4" | "cTrader" | "TradeLocker" | "DXtrade" | "Match-Trader";
  brokerSymbol: string;
  swapFreeEligible: boolean;
  commissionPerLotUsd: number;
  maxLotPerOrder: number;
}

export const DEFAULT_BRIDGE_SYMBOL_MAPPINGS: BridgeSymbolMapping[] = [
  {
    id: "map-xau-mt5",
    canonicalSymbol: "XAUUSD",
    brokerPlatform: "MT5",
    brokerSymbol: "XAUUSD.raw",
    swapFreeEligible: true,
    commissionPerLotUsd: 7.0,
    maxLotPerOrder: 25,
  },
  {
    id: "map-xau-ctrader",
    canonicalSymbol: "XAUUSD",
    brokerPlatform: "cTrader",
    brokerSymbol: "GOLD",
    swapFreeEligible: true,
    commissionPerLotUsd: 6.5,
    maxLotPerOrder: 25,
  },
  {
    id: "map-xau-tl",
    canonicalSymbol: "XAUUSD",
    brokerPlatform: "TradeLocker",
    brokerSymbol: "XAUUSDm",
    swapFreeEligible: false,
    commissionPerLotUsd: 7.5,
    maxLotPerOrder: 20,
  },
  {
    id: "map-eur-mt5",
    canonicalSymbol: "EURUSD",
    brokerPlatform: "MT5",
    brokerSymbol: "EURUSD.i",
    swapFreeEligible: true,
    commissionPerLotUsd: 5.0,
    maxLotPerOrder: 50,
  },
  {
    id: "map-nas-tl",
    canonicalSymbol: "NAS100",
    brokerPlatform: "TradeLocker",
    brokerSymbol: "USTEC.cash",
    swapFreeEligible: false,
    commissionPerLotUsd: 2.5,
    maxLotPerOrder: 40,
  },
];

export function normalizeBrokerFillSymbol(
  brokerSymbol: string,
  brokerPlatform?: BridgeSymbolMapping["brokerPlatform"],
  mappings: BridgeSymbolMapping[] = DEFAULT_BRIDGE_SYMBOL_MAPPINGS,
): { canonicalSymbol: string; matchedRule: BridgeSymbolMapping | null } {
  const cleaned = brokerSymbol.trim();
  const upper = cleaned.toUpperCase();
  const exact = mappings.find(
    (m) =>
      m.brokerSymbol.toUpperCase() === upper &&
      (!brokerPlatform || m.brokerPlatform === brokerPlatform),
  );
  if (exact) return { canonicalSymbol: exact.canonicalSymbol, matchedRule: exact };

  // Strip common suffixes like .raw, .i, .cash, _ecn, or trailing lowercase 'm'
  const stripped = cleaned
    .replace(/\.(raw|pro|ecn|cash|i|std)$/i, "")
    .replace(/m$/i, "")
    .toUpperCase();
  return { canonicalSymbol: stripped || upper, matchedRule: null };
}

/* -------------------------------------------------------------------------- */
/* 1.4 Cross-App Archetype Operational Store (News, Ladders, Locates, Crypto) */
/* -------------------------------------------------------------------------- */

export interface NewsEmbargoRule {
  id: string;
  planName: string;
  windowMinutesBefore: number;
  windowMinutesAfter: number;
  action: "flag_only" | "deduct_profit" | "hard_breach";
  active: boolean;
}

export interface ScheduledNewsEvent {
  id: string;
  title: string;
  currencyOrAsset: string;
  impact: "high" | "medium";
  minutesFromNow: number;
  affectedSymbols: string[];
}

export interface FuturesScalingStep {
  step: number;
  minProfitUsd: number;
  maxMiniContracts: number;
  maxMicroContracts: number;
  unlocked: boolean;
}

export interface ShortLocateEntry {
  id: string;
  symbol: string;
  borrowStatus: "ETB" | "HTB" | "RESTRICTED";
  availableShares: number;
  feePerShareUsd: number;
  requestedShares: number;
  status: "available" | "allocated" | "rejected";
  requestedBy: string;
}

export interface CryptoWhitelistWallet {
  id: string;
  label: string;
  chain: "TRC20" | "ERC20" | "SOL" | "ARB" | "BASE";
  address: string;
  status: "active" | "cooldown" | "blocked";
  kytScore: number;
  addedAtIso: string;
  cooldownEndsAtIso?: string;
}

export interface CorporateActionItem {
  id: string;
  symbol: string;
  actionType: "split" | "dividend" | "ticker_change" | "halt";
  effectiveDate: string;
  ratioOrAmount: string;
  autoAdjustOpenOrders: boolean;
  status: "scheduled" | "applied";
}

export interface ArchetypeOpsState {
  bridgeMappings: BridgeSymbolMapping[];
  newsEmbargoRules: NewsEmbargoRule[];
  newsEvents: ScheduledNewsEvent[];
  futuresLadder: FuturesScalingStep[];
  futuresSessionConfig: {
    rthFlattenEt: string;
    halfDayFlattenEt: string;
    autoFlattenEnabled: boolean;
    breachPenaltyUsd: number;
  };
  locateInventory: ShortLocateEntry[];
  equityMarginPolicy: {
    intradayBuyingPowerMultiplier: number;
    overnightBuyingPowerMultiplier: number;
    autoCutPreMarket: boolean;
    enforce0DteCutoffMinutes: number;
    maxDeltaExposure: number;
  };
  cryptoRiskConfig: {
    drawdownBasis: "mark_price" | "last_price";
    utcResetHour: 0;
    spreadCircuitBreakerBps: number;
    weekendLeverageCap: number;
    fundingAttributionMode: "gross_and_net" | "net_only";
    whitelistedCooldownHours: 24;
  };
  cryptoWallets: CryptoWhitelistWallet[];
  corporateActions: CorporateActionItem[];
}

export const DEFAULT_ARCHETYPE_OPS_STATE: ArchetypeOpsState = {
  bridgeMappings: DEFAULT_BRIDGE_SYMBOL_MAPPINGS,
  newsEmbargoRules: [
    {
      id: "news-phase1",
      planName: "Phase 1 & Phase 2 Evaluation",
      windowMinutesBefore: 2,
      windowMinutesAfter: 2,
      action: "flag_only",
      active: true,
    },
    {
      id: "news-funded",
      planName: "Funded Pro Accounts",
      windowMinutesBefore: 5,
      windowMinutesAfter: 5,
      action: "deduct_profit",
      active: true,
    },
    {
      id: "news-instant",
      planName: "Instant Funding Direct",
      windowMinutesBefore: 5,
      windowMinutesAfter: 5,
      action: "hard_breach",
      active: true,
    },
  ],
  newsEvents: [
    {
      id: "ev-us-cpi",
      title: "US Core CPI (MoM)",
      currencyOrAsset: "USD",
      impact: "high",
      minutesFromNow: 18,
      affectedSymbols: ["EURUSD", "XAUUSD", "NAS100", "NQH27", "ESH27"],
    },
    {
      id: "ev-fomc",
      title: "FOMC Rate Statement",
      currencyOrAsset: "USD",
      impact: "high",
      minutesFromNow: 110,
      affectedSymbols: ["EURUSD", "XAUUSD", "USOIL", "BTCUSDT-PERP"],
    },
    {
      id: "ev-ecb",
      title: "ECB Press Conference",
      currencyOrAsset: "EUR",
      impact: "medium",
      minutesFromNow: 245,
      affectedSymbols: ["EURUSD"],
    },
  ],
  futuresLadder: [
    { step: 1, minProfitUsd: 0, maxMiniContracts: 2, maxMicroContracts: 20, unlocked: true },
    { step: 2, minProfitUsd: 1500, maxMiniContracts: 4, maxMicroContracts: 40, unlocked: true },
    { step: 3, minProfitUsd: 3000, maxMiniContracts: 6, maxMicroContracts: 60, unlocked: false },
    { step: 4, minProfitUsd: 6000, maxMiniContracts: 10, maxMicroContracts: 100, unlocked: false },
  ],
  futuresSessionConfig: {
    rthFlattenEt: "16:59",
    halfDayFlattenEt: "14:30",
    autoFlattenEnabled: true,
    breachPenaltyUsd: 0,
  },
  locateInventory: [
    {
      id: "loc-nvda",
      symbol: "NVDA",
      borrowStatus: "HTB",
      availableShares: 12500,
      feePerShareUsd: 0.018,
      requestedShares: 500,
      status: "allocated",
      requestedBy: "Marcus Vance",
    },
    {
      id: "loc-gme",
      symbol: "GME",
      borrowStatus: "HTB",
      availableShares: 4200,
      feePerShareUsd: 0.045,
      requestedShares: 0,
      status: "available",
      requestedBy: "Unassigned",
    },
    {
      id: "loc-aapl",
      symbol: "AAPL",
      borrowStatus: "ETB",
      availableShares: 250000,
      feePerShareUsd: 0,
      requestedShares: 0,
      status: "available",
      requestedBy: "Pool ETB",
    },
  ],
  equityMarginPolicy: {
    intradayBuyingPowerMultiplier: 4,
    overnightBuyingPowerMultiplier: 2,
    autoCutPreMarket: true,
    enforce0DteCutoffMinutes: 30,
    maxDeltaExposure: 2500,
  },
  cryptoRiskConfig: {
    drawdownBasis: "mark_price",
    utcResetHour: 0,
    spreadCircuitBreakerBps: 45,
    weekendLeverageCap: 10,
    fundingAttributionMode: "gross_and_net",
    whitelistedCooldownHours: 24,
  },
  cryptoWallets: [
    {
      id: "wal-usdc-arb",
      label: "Primary Treasury ColdSafe (Arbitrum)",
      chain: "ARB",
      address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
      status: "active",
      kytScore: 8,
      addedAtIso: "2026-11-12T10:00:00.000Z",
    },
    {
      id: "wal-usdt-trc20",
      label: "Binance Custody Deposit (TRC20)",
      chain: "TRC20",
      address: "TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL",
      status: "cooldown",
      kytScore: 14,
      addedAtIso: "2026-12-19T14:20:00.000Z",
      cooldownEndsAtIso: "2026-12-20T14:20:00.000Z",
    },
  ],
  corporateActions: [
    {
      id: "ca-nvda-div",
      symbol: "NVDA",
      actionType: "dividend",
      effectiveDate: "2026-12-24",
      ratioOrAmount: "$0.04 / share",
      autoAdjustOpenOrders: true,
      status: "scheduled",
    },
    {
      id: "ca-tsla-split",
      symbol: "SMCI",
      actionType: "split",
      effectiveDate: "2026-12-28",
      ratioOrAmount: "4:1 Forward Split",
      autoAdjustOpenOrders: true,
      status: "scheduled",
    },
  ],
};

export const ARCHETYPE_OPS_STORAGE_KEY = "pfaas:shared:archetype-ops:v1";
export const ARCHETYPE_OPS_EVENT = "pfaas:archetype-ops:updated";

let opsMem: ArchetypeOpsState = DEFAULT_ARCHETYPE_OPS_STATE;
let opsVersion = 0;
const opsListeners = new Set<() => void>();
let opsStorageBound = false;

function bindOpsStorage() {
  if (opsStorageBound || typeof window === "undefined") return;
  opsStorageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === ARCHETYPE_OPS_STORAGE_KEY || e.key === null) {
      opsVersion += 1;
      opsListeners.forEach((fn) => fn());
    }
  });
}

export function subscribeArchetypeOps(listener: () => void): () => void {
  bindOpsStorage();
  opsListeners.add(listener);
  return () => {
    opsListeners.delete(listener);
  };
}

export function getArchetypeOpsVersion(): number {
  return opsVersion;
}

export function readArchetypeOpsState(): ArchetypeOpsState {
  if (typeof window === "undefined") return opsMem;
  try {
    const raw = window.localStorage.getItem(ARCHETYPE_OPS_STORAGE_KEY);
    if (!raw) return opsMem;
    const parsed = JSON.parse(raw) as Partial<ArchetypeOpsState>;
    return {
      ...DEFAULT_ARCHETYPE_OPS_STATE,
      ...parsed,
      futuresSessionConfig: {
        ...DEFAULT_ARCHETYPE_OPS_STATE.futuresSessionConfig,
        ...(parsed.futuresSessionConfig ?? {}),
      },
      equityMarginPolicy: {
        ...DEFAULT_ARCHETYPE_OPS_STATE.equityMarginPolicy,
        ...(parsed.equityMarginPolicy ?? {}),
      },
      cryptoRiskConfig: {
        ...DEFAULT_ARCHETYPE_OPS_STATE.cryptoRiskConfig,
        ...(parsed.cryptoRiskConfig ?? {}),
      },
    };
  } catch {
    return opsMem;
  }
}

export function writeArchetypeOpsState(
  updater: (prev: ArchetypeOpsState) => ArchetypeOpsState,
  eventTitle = "Archetype Operations Updated",
  eventDetail = "Policy parameters synced across apps",
  actor = "Prop Operator",
): ArchetypeOpsState {
  const prev = readArchetypeOpsState();
  const next = updater(prev);
  opsMem = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ARCHETYPE_OPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    try {
      window.dispatchEvent(new CustomEvent(ARCHETYPE_OPS_EVENT));
    } catch {
      // ignore
    }
  }
  opsVersion += 1;
  opsListeners.forEach((fn) => fn());

  publishCrossAppEvent({
    type: "archetype.ops-updated",
    source: "prop-admin",
    actor,
    title: eventTitle,
    detail: eventDetail,
    severity: "info",
  });

  return next;
}

export function resetArchetypeOpsState(): void {
  opsMem = DEFAULT_ARCHETYPE_OPS_STATE;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(ARCHETYPE_OPS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  opsVersion += 1;
  opsListeners.forEach((fn) => fn());
}
