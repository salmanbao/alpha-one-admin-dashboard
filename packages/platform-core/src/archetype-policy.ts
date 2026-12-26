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

export const PROP_FIRM_ARCHETYPE_ORDER: PropFirmArchetype[] = [
  "forex_cfd",
  "futures",
  "equities_options",
  "crypto",
];

export interface TenantArchetypeConfig {
  tenantId: string;
  /** Archetypes licensed/entitled for this firm by Platform Super Admin */
  enabledArchetypes: PropFirmArchetype[];
  /** Subset of enabledArchetypes published to the Trader Portal by Prop Firm Admin */
  traderVisibleArchetypes: PropFirmArchetype[];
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
      traderVisibleArchetypes: ["futures"],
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
      traderVisibleArchetypes: ["equities_options"],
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
      traderVisibleArchetypes: ["crypto"],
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
    traderVisibleArchetypes: ["forex_cfd", "crypto"],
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

  const enabledSet = new Set<PropFirmArchetype>(enabled);
  const traderVisible: PropFirmArchetype[] = Array.isArray(raw?.traderVisibleArchetypes)
    ? Array.from(
        new Set<PropFirmArchetype>([
          primary,
          ...raw.traderVisibleArchetypes.filter(
            (a): a is PropFirmArchetype => enabledSet.has(a),
          ),
        ]),
      )
    : [...enabled];

  return {
    tenantId,
    enabledArchetypes: enabled,
    traderVisibleArchetypes: traderVisible,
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

  // If Super Admin enabled brand-new archetypes and didn't explicitly pass
  // traderVisibleArchetypes, auto-publish the newly entitled archetypes so
  // Prop Admin and Trader Portal see them immediately.
  let nextTraderVisible = patch.traderVisibleArchetypes;
  if (!nextTraderVisible && Array.isArray(patch.enabledArchetypes)) {
    const newlyAdded = patch.enabledArchetypes.filter(
      (a) => !current.enabledArchetypes.includes(a),
    );
    const baseVisible = switchedPrimary
      ? base.traderVisibleArchetypes
      : current.traderVisibleArchetypes;
    nextTraderVisible = Array.from(new Set([...baseVisible, ...newlyAdded]));
  }

  const merged = normalizeArchetypeConfig(
    {
      ...base,
      ...patch,
      ...(nextTraderVisible ? { traderVisibleArchetypes: nextTraderVisible } : {}),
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
    detail: `Enabled: ${merged.enabledArchetypes.map((a) => ARCHETYPE_SHORT_LABELS[a]).join(", ")} · Unit: ${merged.terminology.sizeUnit} · Drawdown: ${merged.riskEngine.drawdownMode}`,
    severity: "info",
    targetView: "risk",
  });

  return merged;
}

/**
 * Prop Firm Admin action: publish or pause a Super-Admin-entitled archetype
 * in the Trader Portal. Cannot enable an archetype not entitled by Super Admin,
 * and cannot hide the firm's primary archetype.
 */
export function setPropAdminTraderVisibility(
  tenantId: string,
  archetype: PropFirmArchetype,
  visible: boolean,
  actor = "Prop Firm Admin",
): { ok: boolean; config: TenantArchetypeConfig; reason?: string } {
  const current = readTenantArchetypeConfig(tenantId);
  if (!current.enabledArchetypes.includes(archetype)) {
    return {
      ok: false,
      config: current,
      reason: `${ARCHETYPE_LABELS[archetype]} is not entitled by Platform Super Admin for this firm.`,
    };
  }
  if (!visible && archetype === current.primaryArchetype) {
    return {
      ok: false,
      config: current,
      reason: `Primary archetype (${ARCHETYPE_SHORT_LABELS[archetype]}) must remain live for traders.`,
    };
  }
  const nextVisible = visible
    ? Array.from(new Set([...current.traderVisibleArchetypes, archetype]))
    : current.traderVisibleArchetypes.filter((a) => a !== archetype);

  const merged = normalizeArchetypeConfig(
    {
      ...current,
      traderVisibleArchetypes: nextVisible,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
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
    type: "archetype.ops-updated",
    source: "prop-admin",
    tenantId,
    actor,
    title: `${ARCHETYPE_SHORT_LABELS[archetype]} ${visible ? "Published to Traders" : "Paused for Traders"}`,
    detail: visible
      ? `${ARCHETYPE_LABELS[archetype]} tools & routes are now visible in the Trader Portal.`
      : `${ARCHETYPE_LABELS[archetype]} tools paused in the Trader Portal while operational desks remain accessible to firm staff.`,
    severity: "info",
  });

  return { ok: true, config: merged };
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
/* 1.1b 3-Tier Feature Catalog & Route/View Entitlement Resolvers             */
/* -------------------------------------------------------------------------- */

export interface ArchetypeDeskLink {
  viewId: string;
  label: string;
  summary: string;
}

export interface ArchetypeTraderRouteLink {
  href: string;
  label: string;
  summary: string;
}

export interface ArchetypeFeatureCatalogEntry {
  id: PropFirmArchetype;
  label: string;
  shortLabel: string;
  tagline: string;
  sizeUnit: TenantArchetypeConfig["terminology"]["sizeUnit"];
  drawdownSummary: string;
  resetSummary: string;
  platforms: string[];
  superAdminViews: ArchetypeDeskLink[];
  propAdminDesks: ArchetypeDeskLink[];
  traderRoutes: ArchetypeTraderRouteLink[];
}

export const ARCHETYPE_FEATURE_CATALOG: Record<PropFirmArchetype, ArchetypeFeatureCatalogEntry> = {
  forex_cfd: {
    id: "forex_cfd",
    label: "Forex & Multi-Asset CFD",
    shortLabel: "Forex & CFD",
    tagline: "FX majors, metals, indices & energies across MT4/MT5, cTrader, TradeLocker, and Match-Trader.",
    sizeUnit: "lots",
    drawdownSummary: "Static balance/equity floor",
    resetSummary: "17:00 America/New_York",
    platforms: ["MT5", "MT4", "cTrader", "TradeLocker", "Match-Trader", "DXtrade"],
    superAdminViews: [
      { viewId: "bridge-cluster-telemetry", label: "Bridge Cluster Telemetry", summary: "MT5/cTrader/TradeLocker pool health & seat metering" },
      { viewId: "broker-servers", label: "Trading Servers & Bridges", summary: "Multi-bridge liquidity & server sharding" },
    ],
    propAdminDesks: [
      { viewId: "bridge-symbol-mapping", label: "Bridge Symbol Mapping", summary: "Normalize broker suffixes (.raw, GOLD, .i) & swap-free flags" },
      { viewId: "news-embargo-control", label: "News Embargo Control", summary: "Red-folder ±2/5m embargo windows & profit deduction rules" },
      { viewId: "execution-forensics", label: "Execution Forensics", summary: "Tick slippage, <30s scalping distribution & payout deductions" },
    ],
    traderRoutes: [
      { href: "/economic-calendar", label: "News & Embargo Calendar", summary: "Live high-impact news countdowns & blackout windows" },
      { href: "/risk-calculator", label: "Lot Size & Risk Guard", summary: "Multi-asset pip & lot sizing calculator" },
    ],
  },
  futures: {
    id: "futures",
    label: "Futures (CME / Globex)",
    shortLabel: "Futures",
    tagline: "Exchange-traded CME/NYMEX/COMEX contracts via Rithmic, Tradovate, CQG, and ProjectX.",
    sizeUnit: "contracts",
    drawdownSummary: "EOD or Intraday trailing (locks at start + $100)",
    resetSummary: "17:00 ET (16:59 ET auto-flatten)",
    platforms: ["Rithmic", "Tradovate", "CQG", "ProjectX"],
    superAdminViews: [
      { viewId: "exchange-data-metering", label: "Exchange Data Metering", summary: "CME Non-Pro vs. Pro vendor seat metering" },
      { viewId: "exchange-data-compliance", label: "CME Exchange Audits", summary: "Redistribution audits & subscriber attestations" },
    ],
    propAdminDesks: [
      { viewId: "futures-risk-flatten", label: "Futures Risk & Auto-Flatten", summary: "16:59 ET RTH & 14:30 ET half-day auto-flatten + EOD vs intraday DD" },
      { viewId: "futures-economics", label: "Futures Economics & Scaling", summary: "Recurring eval MRR, activation fees & mini/micro contract ladders" },
      { viewId: "futures-billing", label: "Futures Billing & CME Seats", summary: "Monthly combine subscriptions & CME data attestations" },
    ],
    traderRoutes: [
      { href: "/futures-hub", label: "Futures Prop Hub", summary: "Contract limit gauge, scaling ladder & session flatten countdown" },
      { href: "/exchange-data-onboarding", label: "CME Data Onboarding", summary: "Non-Pro vs. Pro CME attestation & Rithmic/Tradovate bundle" },
      { href: "/futures-flatten-log", label: "Futures Flatten & EOD Log", summary: "Historical 16:59 ET auto-flattens & trailing HWM audit" },
    ],
  },
  equities_options: {
    id: "equities_options",
    label: "Equities & Options",
    shortLabel: "Equities & Options",
    tagline: "US stocks & OPRA options with 4:1 intraday / 2:1 overnight Reg-T BP, HTB locates & 0DTE guards.",
    sizeUnit: "shares",
    drawdownSummary: "Static equity floor + Reg-T buying-power caps",
    resetSummary: "16:00 ET (15:30 ET 0DTE cutoff)",
    platforms: ["DAS Trader", "Sterling", "IBKR", "Alpaca"],
    superAdminViews: [
      { viewId: "clearing-opra-console", label: "Clearing & OPRA Console", summary: "Clearing broker routing & OPRA market-data licensing" },
      { viewId: "corporate-actions-feed", label: "Corporate Actions Feed", summary: "Master splits, dividends & symbol halt broadcast feed" },
    ],
    propAdminDesks: [
      { viewId: "equity-margin-rules", label: "Equity Reg-T Margin Rules", summary: "4:1 intraday vs. 2:1 overnight BP & 15:55 ET carry cuts" },
      { viewId: "locate-desk", label: "HTB Short-Locate Desk", summary: "Hard-to-Borrow share inventory & per-share fee pass-through" },
      { viewId: "options-risk-guard", label: "Options Greeks & 0DTE Guard", summary: "Portfolio Delta caps & automated 0DTE close before 16:00 ET" },
    ],
    traderRoutes: [
      { href: "/equities-margin", label: "Equities Buying-Power", summary: "Live 4:1 intraday & 2:1 overnight Reg-T buying-power gauges" },
      { href: "/short-locates", label: "Short Locates (HTB)", summary: "Reserve Hard-to-Borrow share locates & inspect borrow fees" },
      { href: "/options-greeks", label: "Options Greeks & 0DTE", summary: "OPRA Delta/Gamma/Theta/Vega monitor & 15:30 ET cutoff guard" },
      { href: "/corporate-actions", label: "Corporate Actions", summary: "Upcoming stock splits, ex-dividends & order adjustments" },
    ],
  },
  crypto: {
    id: "crypto",
    label: "Crypto (24/7 Spot & Perps)",
    shortLabel: "Crypto 24/7",
    tagline: "24/7 digital assets & perpetuals on Bybit, Binance, OKX, Bitget & Hyperliquid with KYT payouts.",
    sizeUnit: "units",
    drawdownSummary: "24/7 00:00 UTC rolling snapshot (mark-price basis)",
    resetSummary: "00:00 UTC (zero close pause)",
    platforms: ["Bybit", "Binance", "OKX", "Bitget", "Hyperliquid"],
    superAdminViews: [
      { viewId: "crypto-treasury-monitor", label: "Crypto Treasury Monitor", summary: "Fireblocks MPC omnibus balances & multi-chain liquidity" },
      { viewId: "crypto-kyt-governance", label: "Crypto KYT Governance", summary: "Chainalysis/TRM risk thresholds & wallet quarantine policy" },
    ],
    propAdminDesks: [
      { viewId: "crypto-risk-breaker", label: "24/7 Crypto Risk & Breakers", summary: "Mark vs. last drawdown basis, spread breakers & weekend caps" },
      { viewId: "crypto-funding-wash-audit", label: "Funding & Wash-Trade Audit", summary: "Perpetual funding attribution & cross-exchange wash detection" },
      { viewId: "crypto-kyt-payout-desk", label: "Crypto KYT Payout Desk", summary: "Chainalysis/TRM wallet screening & 24h whitelist cooldowns" },
    ],
    traderRoutes: [
      { href: "/crypto-risk", label: "24/7 Crypto Risk", summary: "Live 00:00 UTC countdown, mark-price DD & weekend leverage cap" },
      { href: "/crypto-funding", label: "Funding-Rate Ledger", summary: "1h/4h/8h perpetual funding accrual vs. gross trading P&L" },
      { href: "/crypto-wallets", label: "Crypto Wallet Whitelist", summary: "TRC20/ERC20/SOL/ARB/BASE payout whitelist with 24h cooldown" },
    ],
  },
};

const PROP_ADMIN_VIEW_ARCHETYPE_MAP: Record<string, PropFirmArchetype> = {
  "bridge-symbol-mapping": "forex_cfd",
  "futures-risk-flatten": "futures",
  "futures-economics": "futures",
  "futures-billing": "futures",
  "equity-margin-rules": "equities_options",
  "locate-desk": "equities_options",
  "options-risk-guard": "equities_options",
  "crypto-risk-breaker": "crypto",
  "crypto-funding-wash-audit": "crypto",
  "crypto-kyt-payout-desk": "crypto",
};

const TRADER_ROUTE_ARCHETYPE_MAP: Record<string, PropFirmArchetype> = {
  "/futures-hub": "futures",
  "/exchange-data-onboarding": "futures",
  "/futures-flatten-log": "futures",
  "/equities-margin": "equities_options",
  "/short-locates": "equities_options",
  "/options-greeks": "equities_options",
  "/corporate-actions": "equities_options",
  "/crypto-risk": "crypto",
  "/crypto-funding": "crypto",
  "/crypto-wallets": "crypto",
};

export function getEffectiveTraderArchetypes(
  config: TenantArchetypeConfig,
): PropFirmArchetype[] {
  const entitled = new Set<PropFirmArchetype>(config.enabledArchetypes);
  const visible = (config.traderVisibleArchetypes ?? config.enabledArchetypes).filter((a) =>
    entitled.has(a),
  );
  if (!visible.includes(config.primaryArchetype) && entitled.has(config.primaryArchetype)) {
    return [config.primaryArchetype, ...visible];
  }
  return visible;
}

export function resolvePropAdminViewArchetype(viewId: string): PropFirmArchetype | null {
  const clean = viewId.split("?")[0];
  return PROP_ADMIN_VIEW_ARCHETYPE_MAP[clean] ?? null;
}

export function isPropAdminViewEnabledForTenant(
  viewId: string,
  config: TenantArchetypeConfig,
): boolean {
  const required = resolvePropAdminViewArchetype(viewId);
  if (!required) return true;
  return config.enabledArchetypes.includes(required);
}

export function resolveTraderRouteArchetype(pathname: string): PropFirmArchetype | null {
  const normalized = pathname.replace(/\/+$/, "") || "/dashboard";
  for (const [route, archetype] of Object.entries(TRADER_ROUTE_ARCHETYPE_MAP)) {
    if (normalized === route || normalized.startsWith(`${route}/`)) {
      return archetype;
    }
  }
  return null;
}

export function isTraderRouteEnabledForTenant(
  pathname: string,
  config: TenantArchetypeConfig,
): boolean {
  const required = resolveTraderRouteArchetype(pathname);
  if (!required) return true;
  return getEffectiveTraderArchetypes(config).includes(required);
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
  status: "scheduled" | "applied" | "cancelled";
  notes?: string;
  appliedAtIso?: string;
  appliedBy?: string;
  rolledBackAtIso?: string;
  affectedTenantIds?: string[];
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
    whitelistedCooldownHours: number;
    maxKytRiskScore?: number;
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
    maxKytRiskScore: 70,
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
      id: "ca-smci-split",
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
  options?: { source?: "prop-admin" | "platform-admin" },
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
    source: options?.source ?? "prop-admin",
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
