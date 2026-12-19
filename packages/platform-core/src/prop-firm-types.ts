/**
 * Canonical Multi-Archetype Prop Firm Domain Model & Cross-App Store.
 *
 * Lets Platform Super Admin, Prop Firm Admin, and Trader Portal share one
 * source of truth for the four supported prop firm business models:
 *   - fx_cfd           : Forex & Multi-Asset CFD Firms
 *   - futures          : Exchange-Traded Futures Prop Firms
 *   - equities_options : Equities & Options Prop Firms
 *   - crypto           : Crypto & Digital Asset Derivatives Firms
 */

export type PropFirmTypeId =
  | "fx_cfd"
  | "futures"
  | "equities_options"
  | "crypto";

export type DrawdownModelId =
  | "static"
  | "trailing_eod"
  | "trailing_intraday"
  | "margin_buying_power";

export interface PropFirmTypeSpec {
  id: PropFirmTypeId;
  label: string;
  shortLabel: string;
  description: string;
  assetClasses: string[];
  instrumentExamples: string[];
  supportedPlatforms: string[];
  defaultPlatforms: string[];
  dataFeeds: string[];
  defaultDataFeed: string;
  marketSchedule: string;
  is24x7: boolean;
  defaultDrawdownModel: DrawdownModelId;
  supportedDrawdownModels: DrawdownModelId[];
  supportsShortingMargin: boolean;
  supportsContractExpirations: boolean;
  supportsPerpetualFunding: boolean;
  defaultLeverage: number;
  regulatoryFocus: string[];
  governanceNotes: string;
}

export const DRAWDOWN_MODEL_LABELS: Record<DrawdownModelId, string> = {
  static: "Static drawdown",
  trailing_eod: "Trailing EOD drawdown",
  trailing_intraday: "Trailing intraday drawdown",
  margin_buying_power: "Margin & buying power",
};

export const PROP_FIRM_TYPE_ORDER: readonly PropFirmTypeId[] = [
  "fx_cfd",
  "futures",
  "equities_options",
  "crypto",
];

export const PROP_FIRM_TYPE_CATALOG: Record<PropFirmTypeId, PropFirmTypeSpec> = {
  fx_cfd: {
    id: "fx_cfd",
    label: "Forex & Multi-Asset CFD",
    shortLabel: "Forex & CFD",
    description:
      "Currency pairs, indices, metals, energies, and CFDs across retail and institutional execution platforms.",
    assetClasses: ["FX", "Indices", "Metals", "Energies", "CFDs"],
    instrumentExamples: ["EURUSD", "GBPUSD", "XAUUSD", "NAS100", "USOIL"],
    supportedPlatforms: [
      "MetaTrader 4",
      "MetaTrader 5",
      "cTrader",
      "TradeLocker",
      "DXtrade",
      "Match-Trader",
    ],
    defaultPlatforms: ["MetaTrader 5", "cTrader", "TradeLocker"],
    dataFeeds: ["oneZero Hub", "PrimeXM XCore", "Spotware LP", "Currenex FIX"],
    defaultDataFeed: "oneZero Hub",
    marketSchedule: "24/5 (Sun 22:00 – Fri 22:00 UTC)",
    is24x7: false,
    defaultDrawdownModel: "static",
    supportedDrawdownModels: ["static", "trailing_eod"],
    supportsShortingMargin: true,
    supportsContractExpirations: false,
    supportsPerpetualFunding: false,
    defaultLeverage: 100,
    regulatoryFocus: ["CFD jurisdiction blocks", "News embargo windows", "Weekend holding rules"],
    governanceNotes: "Manage MT4/MT5/cTrader/TradeLocker server shards, LP bridges, and swap/spread markups.",
  },
  futures: {
    id: "futures",
    label: "Futures Prop Firm",
    shortLabel: "Futures",
    description:
      "Exchange-traded equity index, rate, commodity, and energy futures with contract data feeds and trailing/static drawdown.",
    assetClasses: ["Futures", "Indices", "Rates", "Commodities", "Energies"],
    instrumentExamples: ["ES", "NQ", "MES", "MNQ", "YM", "ZB", "CL", "GC"],
    supportedPlatforms: ["Rithmic", "Tradovate", "CQG", "NinjaTrader"],
    defaultPlatforms: ["Rithmic", "Tradovate", "CQG"],
    dataFeeds: ["CME Group (Rithmic)", "CME / CBOT (CQG)", "Tradovate Market Data", "ICE Futures"],
    defaultDataFeed: "CME Group (Rithmic)",
    marketSchedule: "CME Globex (Sun 23:00 – Fri 22:00 UTC, daily 1h break)",
    is24x7: false,
    defaultDrawdownModel: "trailing_intraday",
    supportedDrawdownModels: ["trailing_intraday", "trailing_eod", "static"],
    supportsShortingMargin: false,
    supportsContractExpirations: true,
    supportsPerpetualFunding: false,
    defaultLeverage: 20,
    regulatoryFocus: ["CME non-pro / pro attestations", "Contract rollovers", "Consistency caps"],
    governanceNotes: "Track exchange seat billing, intraday vs EOD trailing floors, and contract size scaling ladders.",
  },
  equities_options: {
    id: "equities_options",
    label: "Equities & Options",
    shortLabel: "Equities & Options",
    description:
      "Exchange-listed stocks, ETFs, and options with shorting, margin buying power, locate rules, and contract expirations.",
    assetClasses: ["Equities", "Options", "ETFs"],
    instrumentExamples: ["AAPL", "NVDA", "MSFT", "SPY", "QQQ", "SPY 520C"],
    supportedPlatforms: ["DAS Trader", "Sterling Trader", "DXtrade", "TradeLocker"],
    defaultPlatforms: ["DAS Trader", "Sterling Trader"],
    dataFeeds: ["OPRA Options", "CTA/UTP SIP", "Nasdaq TotalView", "Cboe One"],
    defaultDataFeed: "OPRA Options",
    marketSchedule: "US RTH 09:30–16:00 ET (pre/post-market optional)",
    is24x7: false,
    defaultDrawdownModel: "margin_buying_power",
    supportedDrawdownModels: ["margin_buying_power", "static", "trailing_eod"],
    supportsShortingMargin: true,
    supportsContractExpirations: true,
    supportsPerpetualFunding: false,
    defaultLeverage: 4,
    regulatoryFocus: ["Pattern Day Trader / Reg-T rules", "Short-locate availability", "Option expiration assignment"],
    governanceNotes: "Enforce margin buying-power caps, hard-to-borrow short restrictions, and expiration close-out policies.",
  },
  crypto: {
    id: "crypto",
    label: "Crypto Prop Firm",
    shortLabel: "Crypto",
    description:
      "Spot digital assets, perpetual swaps, and crypto derivatives with continuous 24/7 market access.",
    assetClasses: ["Crypto", "Perpetuals", "Crypto Futures", "Crypto Options"],
    instrumentExamples: ["BTCUSD", "ETHUSD", "SOLUSD", "BTC-PERP", "ETH-PERP"],
    supportedPlatforms: [
      "Bybit Institutional",
      "DXtrade",
      "TradeLocker",
      "MetaTrader 5",
      "cTrader",
    ],
    defaultPlatforms: ["Bybit Institutional", "DXtrade"],
    dataFeeds: ["Bybit Institutional Feed", "Binance Institutional", "Coinbase Prime", "Deribit Options"],
    defaultDataFeed: "Bybit Institutional Feed",
    marketSchedule: "24/7/365 continuous",
    is24x7: true,
    defaultDrawdownModel: "static",
    supportedDrawdownModels: ["static", "trailing_eod"],
    supportsShortingMargin: true,
    supportsContractExpirations: true,
    supportsPerpetualFunding: true,
    defaultLeverage: 25,
    regulatoryFocus: ["24/7 funding rate accounting", "Crypto jurisdiction restrictions", "Stablecoin payout rails"],
    governanceNotes: "Monitor weekend liquidity spikes, perpetual funding charges, and exchange custody failover.",
  },
};

export interface TenantFirmProfileConfig {
  tenantId: string;
  firmType: PropFirmTypeId;
  supportedPlatforms: string[];
  primaryPlatform: string;
  dataFeeds: string[];
  primaryDataFeed: string;
  drawdownModel: DrawdownModelId;
  marketSchedule: string;
  is24x7: boolean;
  supportsShortingMargin: boolean;
  supportsContractExpirations: boolean;
  supportsPerpetualFunding: boolean;
  defaultLeverage: number;
  updatedAt: string;
  updatedBy: string;
}

export interface FirmTypeMixSummary {
  total: number;
  byType: Record<PropFirmTypeId, number>;
}

export const TENANT_FIRM_PROFILES_STORAGE_KEY =
  "pfaas:shared:tenant-firm-profiles:v1";
export const TENANT_FIRM_PROFILES_EVENT = "pfaas:tenant-firm-profiles:updated";

const DEFAULT_TENANT_FIRM_TYPES: Record<string, PropFirmTypeId> = {
  "tenant-alpha": "fx_cfd",
  "tenant-beta": "crypto",
  "tenant-gamma": "futures",
  "tenant-delta": "equities_options",
};

export function getPropFirmTypeSpec(firmType: PropFirmTypeId): PropFirmTypeSpec {
  return PROP_FIRM_TYPE_CATALOG[firmType] ?? PROP_FIRM_TYPE_CATALOG.fx_cfd;
}

export function isValidPropFirmType(value: unknown): value is PropFirmTypeId {
  return (
    value === "fx_cfd" ||
    value === "futures" ||
    value === "equities_options" ||
    value === "crypto"
  );
}

export function isValidDrawdownModel(value: unknown): value is DrawdownModelId {
  return (
    value === "static" ||
    value === "trailing_eod" ||
    value === "trailing_intraday" ||
    value === "margin_buying_power"
  );
}

export function inferPropFirmType(input: {
  id?: string;
  name?: string;
  slug?: string;
  firmType?: string;
}): PropFirmTypeId {
  if (isValidPropFirmType(input.firmType)) return input.firmType;
  if (input.id && input.id in DEFAULT_TENANT_FIRM_TYPES) {
    return DEFAULT_TENANT_FIRM_TYPES[input.id];
  }
  const hay = `${input.id ?? ""} ${input.slug ?? ""} ${input.name ?? ""}`.toLowerCase();
  if (hay.includes("future") || hay.includes("cme") || hay.includes("gamma")) {
    return "futures";
  }
  if (
    hay.includes("equit") ||
    hay.includes("stock") ||
    hay.includes("option") ||
    hay.includes("delta")
  ) {
    return "equities_options";
  }
  if (
    hay.includes("crypto") ||
    hay.includes("digital") ||
    hay.includes("perp") ||
    hay.includes("coin")
  ) {
    return "crypto";
  }
  return "fx_cfd";
}

export function isPlatformCompatibleWithFirmType(
  platform: string,
  firmType: PropFirmTypeId,
): boolean {
  const normalized = platform.trim().toLowerCase();
  return PROP_FIRM_TYPE_CATALOG[firmType].supportedPlatforms.some(
    (p) => p.toLowerCase() === normalized,
  );
}

/** Normalizes broker cluster engine names to canonical display names. */
export function mapEngineToPlatformName(engine: string): string {
  const lower = engine.trim().toLowerCase();
  if (lower === "mt4") return "MetaTrader 4";
  if (lower === "mt5") return "MetaTrader 5";
  if (lower === "dxtrade") return "DXtrade";
  if (lower === "ctrader") return "cTrader";
  if (lower === "match-trader") return "Match-Trader";
  if (lower === "tradelocker") return "TradeLocker";
  if (lower === "rithmic") return "Rithmic";
  if (lower === "tradovate") return "Tradovate";
  if (lower === "cqg") return "CQG";
  if (lower === "ninjatrader") return "NinjaTrader";
  if (lower === "das trader") return "DAS Trader";
  if (lower === "sterling trader") return "Sterling Trader";
  if (lower === "bybit institutional") return "Bybit Institutional";
  return engine;
}

export function getCompatibleFirmTypesForEngine(engine: string): PropFirmTypeId[] {
  const platformName = mapEngineToPlatformName(engine);
  return PROP_FIRM_TYPE_ORDER.filter((typeId) =>
    isPlatformCompatibleWithFirmType(platformName, typeId),
  );
}

export function buildDefaultFirmProfileConfig(
  tenantId: string,
  firmType: PropFirmTypeId,
  updatedBy = "System",
): TenantFirmProfileConfig {
  const spec = getPropFirmTypeSpec(firmType);
  return {
    tenantId,
    firmType,
    supportedPlatforms: [...spec.defaultPlatforms],
    primaryPlatform: spec.defaultPlatforms[0],
    dataFeeds: [spec.defaultDataFeed],
    primaryDataFeed: spec.defaultDataFeed,
    drawdownModel: spec.defaultDrawdownModel,
    marketSchedule: spec.marketSchedule,
    is24x7: spec.is24x7,
    supportsShortingMargin: spec.supportsShortingMargin,
    supportsContractExpirations: spec.supportsContractExpirations,
    supportsPerpetualFunding: spec.supportsPerpetualFunding,
    defaultLeverage: spec.defaultLeverage,
    updatedAt: "2026-01-01T00:00:00.000Z",
    updatedBy,
  };
}

export function normalizeFirmProfileConfig(
  raw: Partial<TenantFirmProfileConfig> | undefined,
  tenantId: string,
  fallbackType?: PropFirmTypeId,
): TenantFirmProfileConfig {
  const firmType = isValidPropFirmType(raw?.firmType)
    ? raw.firmType
    : fallbackType ?? inferPropFirmType({ id: tenantId });
  const spec = getPropFirmTypeSpec(firmType);
  const validPlatforms = Array.isArray(raw?.supportedPlatforms)
    ? raw.supportedPlatforms.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    : [];
  const supportedPlatforms =
    validPlatforms.length > 0 ? Array.from(new Set(validPlatforms)) : [...spec.defaultPlatforms];
  const primaryPlatform =
    typeof raw?.primaryPlatform === "string" && supportedPlatforms.includes(raw.primaryPlatform)
      ? raw.primaryPlatform
      : supportedPlatforms[0];

  const validFeeds = Array.isArray(raw?.dataFeeds)
    ? raw.dataFeeds.filter((f): f is string => typeof f === "string" && f.trim().length > 0)
    : [];
  const dataFeeds =
    validFeeds.length > 0 ? Array.from(new Set(validFeeds)) : [spec.defaultDataFeed];
  const primaryDataFeed =
    typeof raw?.primaryDataFeed === "string" && dataFeeds.includes(raw.primaryDataFeed)
      ? raw.primaryDataFeed
      : dataFeeds[0];

  const drawdownModel = isValidDrawdownModel(raw?.drawdownModel)
    ? raw.drawdownModel
    : spec.defaultDrawdownModel;

  const defaultLeverage =
    typeof raw?.defaultLeverage === "number" && Number.isFinite(raw.defaultLeverage) && raw.defaultLeverage >= 1
      ? Math.round(raw.defaultLeverage)
      : spec.defaultLeverage;

  return {
    tenantId,
    firmType,
    supportedPlatforms,
    primaryPlatform,
    dataFeeds,
    primaryDataFeed,
    drawdownModel,
    marketSchedule:
      typeof raw?.marketSchedule === "string" && raw.marketSchedule.trim().length > 0
        ? raw.marketSchedule.trim()
        : spec.marketSchedule,
    is24x7: typeof raw?.is24x7 === "boolean" ? raw.is24x7 : spec.is24x7,
    supportsShortingMargin:
      typeof raw?.supportsShortingMargin === "boolean"
        ? raw.supportsShortingMargin
        : spec.supportsShortingMargin,
    supportsContractExpirations:
      typeof raw?.supportsContractExpirations === "boolean"
        ? raw.supportsContractExpirations
        : spec.supportsContractExpirations,
    supportsPerpetualFunding:
      typeof raw?.supportsPerpetualFunding === "boolean"
        ? raw.supportsPerpetualFunding
        : spec.supportsPerpetualFunding,
    defaultLeverage,
    updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : "2026-01-01T00:00:00.000Z",
    updatedBy: typeof raw?.updatedBy === "string" ? raw.updatedBy : "System",
  };
}

export function summarizeFirmTypeMix(
  items: ReadonlyArray<{ id?: string; name?: string; slug?: string; firmType?: string }>,
): FirmTypeMixSummary {
  const byType: Record<PropFirmTypeId, number> = {
    fx_cfd: 0,
    futures: 0,
    equities_options: 0,
    crypto: 0,
  };
  for (const item of items) {
    const t = inferPropFirmType(item);
    byType[t] += 1;
  }
  return {
    total: items.length,
    byType,
  };
}

/* ------------------------------------------------------------------ */
/* Browser / Cross-App Reactive Store (localStorage + CustomEvent)     */
/* ------------------------------------------------------------------ */

type Listener = () => void;
const listeners = new Set<Listener>();
let storeVersion = 0;
let memoryFallback: Record<string, TenantFirmProfileConfig> = {};

function hasWindow(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readRawMap(): Record<string, Partial<TenantFirmProfileConfig>> {
  if (!hasWindow()) return memoryFallback;
  try {
    const raw = window.localStorage.getItem(TENANT_FIRM_PROFILES_STORAGE_KEY);
    if (!raw) return memoryFallback;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, Partial<TenantFirmProfileConfig>>;
    }
  } catch {
    // Ignore storage read errors in restricted environments.
  }
  return memoryFallback;
}

function writeRawMap(map: Record<string, TenantFirmProfileConfig>): void {
  memoryFallback = map;
  if (hasWindow()) {
    try {
      window.localStorage.setItem(TENANT_FIRM_PROFILES_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore quota / security errors.
    }
    try {
      window.dispatchEvent(new CustomEvent(TENANT_FIRM_PROFILES_EVENT));
    } catch {
      // Ignore event errors.
    }
  }
  storeVersion += 1;
  listeners.forEach((l) => l());
}

export function getAllTenantFirmProfiles(): Record<string, TenantFirmProfileConfig> {
  const rawMap = readRawMap();
  const result: Record<string, TenantFirmProfileConfig> = {};
  const allIds = new Set<string>([
    ...Object.keys(DEFAULT_TENANT_FIRM_TYPES),
    ...Object.keys(rawMap),
  ]);
  for (const id of allIds) {
    result[id] = normalizeFirmProfileConfig(rawMap[id], id, DEFAULT_TENANT_FIRM_TYPES[id]);
  }
  return result;
}

export function readTenantFirmProfile(
  tenantId: string,
  fallbackFirmType?: PropFirmTypeId,
): TenantFirmProfileConfig {
  const rawMap = readRawMap();
  const fallback = fallbackFirmType ?? DEFAULT_TENANT_FIRM_TYPES[tenantId] ?? inferPropFirmType({ id: tenantId });
  return normalizeFirmProfileConfig(rawMap[tenantId], tenantId, fallback);
}

export function updateTenantFirmProfile(
  tenantId: string,
  patch: Partial<Omit<TenantFirmProfileConfig, "tenantId">>,
  updatedBy = "Super Admin",
): TenantFirmProfileConfig {
  const current = readTenantFirmProfile(tenantId);
  const firmTypeChanged =
    isValidPropFirmType(patch.firmType) && patch.firmType !== current.firmType;
  const nextBase = firmTypeChanged
    ? buildDefaultFirmProfileConfig(tenantId, patch.firmType!, updatedBy)
    : current;
  const merged = normalizeFirmProfileConfig(
    {
      ...nextBase,
      ...patch,
      updatedAt: new Date().toISOString(),
      updatedBy,
    },
    tenantId,
    nextBase.firmType,
  );
  const all = getAllTenantFirmProfiles();
  all[tenantId] = merged;
  writeRawMap(all);
  return merged;
}

export function subscribeTenantFirmProfiles(listener: Listener): () => void {
  listeners.add(listener);
  if (hasWindow()) {
    const onStorage = (e: StorageEvent) => {
      if (e.key === TENANT_FIRM_PROFILES_STORAGE_KEY) {
        storeVersion += 1;
        listener();
      }
    };
    const onCustom = () => {
      listener();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(TENANT_FIRM_PROFILES_EVENT, onCustom);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(TENANT_FIRM_PROFILES_EVENT, onCustom);
    };
  }
  return () => {
    listeners.delete(listener);
  };
}

export function getTenantFirmProfilesVersion(): number {
  return storeVersion;
}

export function resetTenantFirmProfilesStore(): void {
  memoryFallback = {};
  if (hasWindow()) {
    try {
      window.localStorage.removeItem(TENANT_FIRM_PROFILES_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  storeVersion += 1;
  listeners.forEach((l) => l());
}
