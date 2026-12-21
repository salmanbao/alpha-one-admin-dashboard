export type UiLocale = "en" | "ar" | "es" | "pt-BR" | "zh" | "fr";
export type UiCurrency = "USD" | "EUR" | "GBP" | "AED";
export type WorkspaceMode = "prop_challenges" | "live_brokerage";

export interface UiLocaleSpec {
  code: UiLocale;
  label: string;
  nativeLabel: string;
  shortTag: string;
  dir: "ltr" | "rtl";
}

export interface UiCurrencySpec {
  code: UiCurrency;
  symbol: string;
  label: string;
  rateFromUsd: number;
}

export interface UiPreferencesState {
  locale: UiLocale;
  currency: UiCurrency;
  workspaceMode: WorkspaceMode;
}

export const UI_LOCALE_ORDER: UiLocale[] = ["en", "ar", "es", "pt-BR", "zh", "fr"];

export const UI_LOCALE_SPECS: Record<UiLocale, UiLocaleSpec> = {
  en: { code: "en", label: "English", nativeLabel: "English", shortTag: "EN", dir: "ltr" },
  ar: { code: "ar", label: "Arabic (RTL)", nativeLabel: "العربية", shortTag: "AR", dir: "rtl" },
  es: { code: "es", label: "Spanish", nativeLabel: "Español", shortTag: "ES", dir: "ltr" },
  "pt-BR": { code: "pt-BR", label: "Portuguese (BR)", nativeLabel: "Português (BR)", shortTag: "PT-BR", dir: "ltr" },
  zh: { code: "zh", label: "Chinese (Simplified)", nativeLabel: "简体中文", shortTag: "ZH", dir: "ltr" },
  fr: { code: "fr", label: "French", nativeLabel: "Français", shortTag: "FR", dir: "ltr" },
};

export const UI_CURRENCY_ORDER: UiCurrency[] = ["USD", "EUR", "GBP", "AED"];

export const UI_CURRENCY_SPECS: Record<UiCurrency, UiCurrencySpec> = {
  USD: { code: "USD", symbol: "$", label: "US Dollar", rateFromUsd: 1 },
  EUR: { code: "EUR", symbol: "€", label: "Euro", rateFromUsd: 0.92 },
  GBP: { code: "GBP", symbol: "£", label: "British Pound", rateFromUsd: 0.79 },
  AED: { code: "AED", symbol: "AED ", label: "UAE Dirham", rateFromUsd: 3.67 },
};

export const SUPPORTED_LOCALES: UiLocaleSpec[] = UI_LOCALE_ORDER.map(
  (code) => UI_LOCALE_SPECS[code],
);

export const SUPPORTED_CURRENCIES: UiCurrencySpec[] = UI_CURRENCY_ORDER.map(
  (code) => UI_CURRENCY_SPECS[code],
);

export const UI_PREFERENCES_STORAGE_KEY = "pfaas.ui.preferences.v1";
export const UI_PREFERENCES_EVENT = "pfaas:ui-preferences-changed";

export const DEFAULT_UI_PREFERENCES: UiPreferencesState = {
  locale: "en",
  currency: "USD",
  workspaceMode: "prop_challenges",
};

export function getLocaleDirection(locale: UiLocale): "ltr" | "rtl" {
  return UI_LOCALE_SPECS[locale]?.dir ?? "ltr";
}

export function applyDocumentLocaleAttributes(locale: UiLocale): void {
  if (typeof document === "undefined") return;
  const dir = getLocaleDirection(locale);
  if (document.documentElement.lang !== locale) {
    document.documentElement.lang = locale;
  }
  if (document.documentElement.dir !== dir) {
    document.documentElement.dir = dir;
  }
}

export function formatDisplayCurrency(
  usdAmount: number,
  currency: UiCurrency = "USD",
  options?: { signed?: boolean; compact?: boolean; decimals?: number },
): string {
  const spec = UI_CURRENCY_SPECS[currency] ?? UI_CURRENCY_SPECS.USD;
  const converted = usdAmount * spec.rateFromUsd;
  const abs = Math.abs(converted);
  const sign = converted < 0 ? "-" : options?.signed && converted > 0 ? "+" : "";

  if (options?.compact && abs >= 1_000_000) {
    return `${sign}${spec.symbol}${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (options?.compact && abs >= 1_000) {
    return `${sign}${spec.symbol}${(abs / 1_000).toFixed(1)}K`;
  }

  const decimals = options?.decimals ?? 2;
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${spec.symbol}${formatted}`;
}

let uiPrefsMemory: UiPreferencesState = { ...DEFAULT_UI_PREFERENCES };
let uiPrefsVersion = 0;

function readStorageJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeStorageJson(key: string, eventName: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(eventName));
  } catch {
    // Ignore storage quota or SSR errors
  }
}

export function readUiPreferences(): UiPreferencesState {
  const stored = readStorageJson<Partial<UiPreferencesState>>(UI_PREFERENCES_STORAGE_KEY);
  const base = stored ? { ...DEFAULT_UI_PREFERENCES, ...stored } : uiPrefsMemory;
  const locale = UI_LOCALE_ORDER.includes(base.locale) ? base.locale : "en";
  const currency = UI_CURRENCY_ORDER.includes(base.currency) ? base.currency : "USD";
  const workspaceMode =
    base.workspaceMode === "live_brokerage" ? "live_brokerage" : "prop_challenges";
  return { locale, currency, workspaceMode };
}

export function updateUiPreferences(
  patch: Partial<UiPreferencesState>,
): UiPreferencesState {
  const next: UiPreferencesState = {
    ...readUiPreferences(),
    ...patch,
  };
  uiPrefsMemory = next;
  uiPrefsVersion += 1;
  applyDocumentLocaleAttributes(next.locale);
  writeStorageJson(UI_PREFERENCES_STORAGE_KEY, UI_PREFERENCES_EVENT, next);
  return next;
}

export function resetUiPreferences(): UiPreferencesState {
  uiPrefsMemory = { ...DEFAULT_UI_PREFERENCES };
  uiPrefsVersion += 1;
  applyDocumentLocaleAttributes("en");
  writeStorageJson(UI_PREFERENCES_STORAGE_KEY, UI_PREFERENCES_EVENT, uiPrefsMemory);
  return uiPrefsMemory;
}

export function getUiPreferencesVersion(): number {
  return uiPrefsVersion;
}

export function subscribeUiPreferences(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => {
    uiPrefsVersion += 1;
    listener();
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === UI_PREFERENCES_STORAGE_KEY) handler();
  };
  window.addEventListener(UI_PREFERENCES_EVENT, handler);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(UI_PREFERENCES_EVENT, handler);
    window.removeEventListener("storage", onStorage);
  };
}

// ============================================================================
// Pending-Payout Account Lock (Synced between Prop Admin Payouts & Trader Portal)
// ============================================================================

export interface AccountPayoutLockRecord {
  accountId: string;
  locked: boolean;
  payoutId: string;
  requestedAmountUsd: number;
  reason: string;
  lockedAtIso: string;
  lockedBy: string;
}

export const PAYOUT_LOCKS_STORAGE_KEY = "pfaas.payout.account-locks.v1";
export const PAYOUT_LOCKS_EVENT = "pfaas:payout-account-locks-changed";

let payoutLocksMemory: Record<string, AccountPayoutLockRecord> = {};
let payoutLocksVersion = 0;

export function readAccountPayoutLocks(): Record<string, AccountPayoutLockRecord> {
  const stored = readStorageJson<Record<string, AccountPayoutLockRecord>>(
    PAYOUT_LOCKS_STORAGE_KEY,
  );
  return stored ?? payoutLocksMemory;
}

export function getAccountPayoutLock(accountId: string): AccountPayoutLockRecord | null {
  const lock = readAccountPayoutLocks()[accountId];
  return lock && lock.locked ? lock : null;
}

export function isAccountPayoutLocked(accountId: string): boolean {
  return getAccountPayoutLock(accountId) !== null;
}

export function setAccountPayoutLock(
  record: Omit<AccountPayoutLockRecord, "locked" | "lockedAtIso"> & {
    lockedAtIso?: string;
  },
): AccountPayoutLockRecord {
  const current = { ...readAccountPayoutLocks() };
  const entry: AccountPayoutLockRecord = {
    ...record,
    locked: true,
    lockedAtIso: record.lockedAtIso ?? new Date().toISOString(),
  };
  current[record.accountId] = entry;
  payoutLocksMemory = current;
  payoutLocksVersion += 1;
  writeStorageJson(PAYOUT_LOCKS_STORAGE_KEY, PAYOUT_LOCKS_EVENT, current);
  return entry;
}

export function releaseAccountPayoutLock(accountId: string): void {
  const current = { ...readAccountPayoutLocks() };
  if (current[accountId]) {
    delete current[accountId];
  }
  payoutLocksMemory = current;
  payoutLocksVersion += 1;
  writeStorageJson(PAYOUT_LOCKS_STORAGE_KEY, PAYOUT_LOCKS_EVENT, current);
}

export function resetAccountPayoutLocks(): void {
  payoutLocksMemory = {};
  payoutLocksVersion += 1;
  writeStorageJson(PAYOUT_LOCKS_STORAGE_KEY, PAYOUT_LOCKS_EVENT, {});
}

export function getAccountPayoutLocksVersion(): number {
  return payoutLocksVersion;
}

export function subscribeAccountPayoutLocks(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => {
    payoutLocksVersion += 1;
    listener();
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === PAYOUT_LOCKS_STORAGE_KEY) handler();
  };
  window.addEventListener(PAYOUT_LOCKS_EVENT, handler);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(PAYOUT_LOCKS_EVENT, handler);
    window.removeEventListener("storage", onStorage);
  };
}

// ============================================================================
// A-Book Copy-Mirroring Studio (Prop Admin & Platform Super Admin Oversight)
// ============================================================================

export interface CopyMirrorTraderRule {
  id: string;
  traderName: string;
  accountId: string;
  tenantName: string;
  primaryStyle: string;
  accountSizeUsd: number;
  sharpe: number;
  winRatePct: number;
  simulatedPnlUsd: number;
  projectedDailyPnlUsd: number;
  multiplier: number;
  maxDailyRiskUsd: number;
  slippageCapPips: number;
  lpTarget: "PrimeXM-LD4" | "LMAX-NY4" | "OneZero-TY3" | "Finalto-LD4";
  enabled: boolean;
}

export interface MirroredRiskPreview {
  projectedDailyPnlUsd: number;
  mirroredExposureUsd: number;
  riskUtilizationPct: number;
  status: "Optimal" | "Elevated" | "Capped";
}

export const COPY_MIRROR_STORAGE_KEY = "pfaas.abook.copy-mirror.v1";
export const COPY_MIRROR_EVENT = "pfaas:abook-copy-mirror-changed";

export const DEFAULT_COPY_MIRROR_RULES: CopyMirrorTraderRule[] = [
  {
    id: "cm-01",
    traderName: "Alex Rivera",
    accountId: "ACC-90210",
    tenantName: "Apex Markets",
    primaryStyle: "London FX Breakout",
    accountSizeUsd: 200_000,
    sharpe: 2.64,
    winRatePct: 66.7,
    simulatedPnlUsd: 28_420,
    projectedDailyPnlUsd: 1_180,
    multiplier: 1.5,
    maxDailyRiskUsd: 6_000,
    slippageCapPips: 0.6,
    lpTarget: "PrimeXM-LD4",
    enabled: true,
  },
  {
    id: "cm-02",
    traderName: "Elena Rostova",
    accountId: "ACC-88412",
    tenantName: "Apex Markets",
    primaryStyle: "Gold & Index Momentum",
    accountSizeUsd: 200_000,
    sharpe: 2.31,
    winRatePct: 61.4,
    simulatedPnlUsd: 41_900,
    projectedDailyPnlUsd: 1_640,
    multiplier: 2.0,
    maxDailyRiskUsd: 8_500,
    slippageCapPips: 0.8,
    lpTarget: "LMAX-NY4",
    enabled: true,
  },
  {
    id: "cm-03",
    traderName: "Kenji Takahashi",
    accountId: "ACC-74105",
    tenantName: "Nova Funding",
    primaryStyle: "Tokyo JPY Mean Reversion",
    accountSizeUsd: 100_000,
    sharpe: 2.18,
    winRatePct: 69.2,
    simulatedPnlUsd: 19_250,
    projectedDailyPnlUsd: 820,
    multiplier: 1.0,
    maxDailyRiskUsd: 4_000,
    slippageCapPips: 0.5,
    lpTarget: "OneZero-TY3",
    enabled: true,
  },
  {
    id: "cm-04",
    traderName: "Marcus Vance",
    accountId: "ACC-66201",
    tenantName: "Quantum Futures",
    primaryStyle: "CME NQ Opening Range",
    accountSizeUsd: 150_000,
    sharpe: 1.94,
    winRatePct: 58.1,
    simulatedPnlUsd: 22_800,
    projectedDailyPnlUsd: 950,
    multiplier: 0.75,
    maxDailyRiskUsd: 5_000,
    slippageCapPips: 1.0,
    lpTarget: "LMAX-NY4",
    enabled: false,
  },
  {
    id: "cm-05",
    traderName: "Nadia Al-Mansoor",
    accountId: "ACC-91044",
    tenantName: "Apex Markets",
    primaryStyle: "BTC/ETH Perp Basis",
    accountSizeUsd: 100_000,
    sharpe: 2.48,
    winRatePct: 64.0,
    simulatedPnlUsd: 31_100,
    projectedDailyPnlUsd: 1_290,
    multiplier: 1.25,
    maxDailyRiskUsd: 5_500,
    slippageCapPips: 0.7,
    lpTarget: "Finalto-LD4",
    enabled: true,
  },
];

let copyMirrorMemory: CopyMirrorTraderRule[] = DEFAULT_COPY_MIRROR_RULES.map((r) => ({ ...r }));
let copyMirrorVersion = 0;

export function computeMirroredRiskPreview(
  rule: Pick<CopyMirrorTraderRule, "accountSizeUsd" | "multiplier" | "maxDailyRiskUsd" | "projectedDailyPnlUsd" | "enabled">,
): MirroredRiskPreview {
  if (!rule.enabled || rule.multiplier <= 0) {
    return {
      projectedDailyPnlUsd: 0,
      mirroredExposureUsd: 0,
      riskUtilizationPct: 0,
      status: "Optimal",
    };
  }
  const mirroredExposureUsd = Math.round(rule.accountSizeUsd * rule.multiplier);
  const projectedDailyPnlUsd = Math.round(rule.projectedDailyPnlUsd * rule.multiplier);
  const estimatedDailyVar = mirroredExposureUsd * 0.018;
  const riskUtilizationPct =
    rule.maxDailyRiskUsd > 0
      ? Math.min(100, Math.round((estimatedDailyVar / rule.maxDailyRiskUsd) * 100))
      : 100;
  const status: MirroredRiskPreview["status"] =
    riskUtilizationPct >= 95 ? "Capped" : riskUtilizationPct >= 75 ? "Elevated" : "Optimal";
  return {
    projectedDailyPnlUsd,
    mirroredExposureUsd,
    riskUtilizationPct,
    status,
  };
}

export function readCopyMirrorRules(): CopyMirrorTraderRule[] {
  const stored = readStorageJson<CopyMirrorTraderRule[]>(COPY_MIRROR_STORAGE_KEY);
  return Array.isArray(stored) && stored.length > 0 ? stored : copyMirrorMemory;
}

export function updateCopyMirrorRule(
  id: string,
  patch: Partial<CopyMirrorTraderRule>,
): CopyMirrorTraderRule[] {
  const next = readCopyMirrorRules().map((rule) =>
    rule.id === id ? { ...rule, ...patch } : rule,
  );
  copyMirrorMemory = next;
  copyMirrorVersion += 1;
  writeStorageJson(COPY_MIRROR_STORAGE_KEY, COPY_MIRROR_EVENT, next);
  return next;
}

export function resetCopyMirrorRules(): CopyMirrorTraderRule[] {
  copyMirrorMemory = DEFAULT_COPY_MIRROR_RULES.map((r) => ({ ...r }));
  copyMirrorVersion += 1;
  writeStorageJson(COPY_MIRROR_STORAGE_KEY, COPY_MIRROR_EVENT, copyMirrorMemory);
  return copyMirrorMemory;
}

export function getCopyMirrorRulesVersion(): number {
  return copyMirrorVersion;
}

export function subscribeCopyMirrorRules(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => {
    copyMirrorVersion += 1;
    listener();
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === COPY_MIRROR_STORAGE_KEY) handler();
  };
  window.addEventListener(COPY_MIRROR_EVENT, handler);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(COPY_MIRROR_EVENT, handler);
    window.removeEventListener("storage", onStorage);
  };
}

// ============================================================================
// Embeddable Widget Customizer (Prop Admin Marketing Studio)
// ============================================================================

export type EmbedWidgetType = "challenge_table" | "payout_ticker" | "leaderboard";

export interface EmbedWidgetConfig {
  tenantId: string;
  widgetType: EmbedWidgetType;
  accentColor: string;
  surfaceTheme: "light" | "dark";
  borderRadiusPx: number;
  compactMode: boolean;
  showPoweredBy: boolean;
  currency: UiCurrency;
  locale: UiLocale;
  customHeading: string;
  maxRows: number;
}

export const EMBED_WIDGET_STORAGE_KEY = "pfaas.marketing.embed-widget.v1";
export const EMBED_WIDGET_EVENT = "pfaas:marketing-embed-widget-changed";

export const DEFAULT_EMBED_WIDGET_CONFIG: EmbedWidgetConfig = {
  tenantId: "apex-markets",
  widgetType: "challenge_table",
  accentColor: "#1B5E3F",
  surfaceTheme: "light",
  borderRadiusPx: 12,
  compactMode: false,
  showPoweredBy: true,
  currency: "USD",
  locale: "en",
  customHeading: "Apex Markets — Live Funded Programs",
  maxRows: 4,
};

let embedWidgetMemory: Record<string, EmbedWidgetConfig> = {
  [DEFAULT_EMBED_WIDGET_CONFIG.tenantId]: { ...DEFAULT_EMBED_WIDGET_CONFIG },
};
let embedWidgetVersion = 0;

export function readEmbedWidgetConfig(tenantId = "apex-markets"): EmbedWidgetConfig {
  const stored = readStorageJson<Record<string, EmbedWidgetConfig>>(EMBED_WIDGET_STORAGE_KEY);
  const map = stored ?? embedWidgetMemory;
  return map[tenantId]
    ? { ...DEFAULT_EMBED_WIDGET_CONFIG, ...map[tenantId], tenantId }
    : { ...DEFAULT_EMBED_WIDGET_CONFIG, tenantId };
}

export function updateEmbedWidgetConfig(
  tenantId: string,
  patch: Partial<EmbedWidgetConfig>,
): EmbedWidgetConfig {
  const stored = readStorageJson<Record<string, EmbedWidgetConfig>>(EMBED_WIDGET_STORAGE_KEY);
  const map = { ...(stored ?? embedWidgetMemory) };
  const next: EmbedWidgetConfig = {
    ...readEmbedWidgetConfig(tenantId),
    ...patch,
    tenantId,
  };
  map[tenantId] = next;
  embedWidgetMemory = map;
  embedWidgetVersion += 1;
  writeStorageJson(EMBED_WIDGET_STORAGE_KEY, EMBED_WIDGET_EVENT, map);
  return next;
}

export function generateWidgetEmbedSnippet(config: EmbedWidgetConfig): {
  scriptTag: string;
  iframeTag: string;
} {
  const params = new URLSearchParams({
    tenant: config.tenantId,
    widget: config.widgetType,
    theme: config.surfaceTheme,
    accent: config.accentColor.replace("#", ""),
    radius: String(config.borderRadiusPx),
    currency: config.currency,
    locale: config.locale,
    rows: String(config.maxRows),
    compact: config.compactMode ? "1" : "0",
    branding: config.showPoweredBy ? "1" : "0",
  });
  const src = `https://widgets.pfaas.io/v1/embed.js?${params.toString()}`;
  const iframeSrc = `https://widgets.pfaas.io/v1/frame?${params.toString()}`;
  return {
    scriptTag: `<div data-pfaas-widget="${config.widgetType}" data-tenant="${config.tenantId}"></div>\n<script async src="${src}"></script>`,
    iframeTag: `<iframe src="${iframeSrc}" title="${config.customHeading}" style="width:100%;min-height:420px;border:0;border-radius:${config.borderRadiusPx}px;" loading="lazy"></iframe>`,
  };
}

export function getEmbedWidgetConfigVersion(): number {
  return embedWidgetVersion;
}

export function subscribeEmbedWidgetConfig(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => {
    embedWidgetVersion += 1;
    listener();
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === EMBED_WIDGET_STORAGE_KEY) handler();
  };
  window.addEventListener(EMBED_WIDGET_EVENT, handler);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EMBED_WIDGET_EVENT, handler);
    window.removeEventListener("storage", onStorage);
  };
}

// ============================================================================
// Prediction Markets / Event Contracts (Trader Ticket & Prop Admin Risk Desk)
// ============================================================================

export type PredictionEventStatus = "open" | "paused" | "settled";

export interface PredictionEventContract {
  id: string;
  ticker: string;
  question: string;
  category: "Macro & Rates" | "Crypto" | "Commodities" | "FX & Indices";
  yesPriceCents: number;
  volumeUsd: number;
  liquidityUsd: number;
  resolvesAtIso: string;
  status: PredictionEventStatus;
  firmExposureUsd: number;
  maxExposureUsd: number;
  resolutionSource: string;
}

export interface PredictionOrderPosition {
  id: string;
  eventId: string;
  ticker: string;
  question: string;
  side: "YES" | "NO";
  stakeUsd: number;
  entryPriceCents: number;
  contractsCount: number;
  maxPayoutUsd: number;
  placedAtIso: string;
}

export interface PredictionMarketsState {
  events: PredictionEventContract[];
  positions: PredictionOrderPosition[];
}

export interface PredictionPayoffCalculation {
  contractPriceCents: number;
  impliedProbabilityPct: number;
  contractsCount: number;
  maxPayoutUsd: number;
  netProfitUsd: number;
  returnMultiple: number;
}

export const PREDICTION_MARKETS_STORAGE_KEY = "pfaas.prediction.markets.v1";
export const PREDICTION_MARKETS_EVENT = "pfaas:prediction-markets-changed";

export const DEFAULT_PREDICTION_EVENTS: PredictionEventContract[] = [
  {
    id: "pm-fed-cut",
    ticker: "FOMC-25BPS",
    question: "Will the Federal Reserve cut rates by ≥ 25 bps at the next FOMC meeting?",
    category: "Macro & Rates",
    yesPriceCents: 64,
    volumeUsd: 1_420_000,
    liquidityUsd: 380_000,
    resolvesAtIso: "2027-01-29T19:00:00Z",
    status: "open",
    firmExposureUsd: 42_500,
    maxExposureUsd: 150_000,
    resolutionSource: "Federal Reserve Board Official Statement",
  },
  {
    id: "pm-btc-115k",
    ticker: "BTC-115K",
    question: "Will BTC/USD settle above $115,000 before month-end (UTC)?",
    category: "Crypto",
    yesPriceCents: 48,
    volumeUsd: 2_180_000,
    liquidityUsd: 520_000,
    resolvesAtIso: "2026-12-31T23:59:00Z",
    status: "open",
    firmExposureUsd: 78_200,
    maxExposureUsd: 200_000,
    resolutionSource: "CME CF Bitcoin Reference Rate",
  },
  {
    id: "pm-gold-2950",
    ticker: "XAU-2950",
    question: "Will Spot Gold (XAU/USD) print above $2,950/oz this quarter?",
    category: "Commodities",
    yesPriceCents: 57,
    volumeUsd: 890_000,
    liquidityUsd: 260_000,
    resolvesAtIso: "2026-12-31T21:00:00Z",
    status: "open",
    firmExposureUsd: 31_400,
    maxExposureUsd: 120_000,
    resolutionSource: "LBMA PM Gold Fix",
  },
  {
    id: "pm-eur-112",
    ticker: "EURUSD-112",
    question: "Will EUR/USD close above 1.1200 on Friday NY 17:00 ET?",
    category: "FX & Indices",
    yesPriceCents: 31,
    volumeUsd: 645_000,
    liquidityUsd: 195_000,
    resolvesAtIso: "2026-12-26T22:00:00Z",
    status: "open",
    firmExposureUsd: 18_900,
    maxExposureUsd: 100_000,
    resolutionSource: "WM/Refinitiv 17:00 ET Spot Fix",
  },
  {
    id: "pm-spx-6400",
    ticker: "SPX-6400",
    question: "Will S&P 500 Cash Index finish above 6,400 at year-end close?",
    category: "FX & Indices",
    yesPriceCents: 72,
    volumeUsd: 1_760_000,
    liquidityUsd: 440_000,
    resolvesAtIso: "2026-12-31T21:00:00Z",
    status: "open",
    firmExposureUsd: 54_000,
    maxExposureUsd: 180_000,
    resolutionSource: "S&P Dow Jones Indices Official Close",
  },
];

const DEFAULT_PREDICTION_STATE: PredictionMarketsState = {
  events: DEFAULT_PREDICTION_EVENTS,
  positions: [
    {
      id: "pos-pm-101",
      eventId: "pm-fed-cut",
      ticker: "FOMC-25BPS",
      question: DEFAULT_PREDICTION_EVENTS[0].question,
      side: "YES",
      stakeUsd: 500,
      entryPriceCents: 64,
      contractsCount: 781.25,
      maxPayoutUsd: 781.25,
      placedAtIso: "2026-12-20T14:22:00Z",
    },
  ],
};

let predictionMemory: PredictionMarketsState = {
  events: DEFAULT_PREDICTION_EVENTS.map((e) => ({ ...e })),
  positions: DEFAULT_PREDICTION_STATE.positions.map((p) => ({ ...p })),
};
let predictionVersion = 0;

export function computePredictionPayoff(
  side: "YES" | "NO",
  stakeUsd: number,
  yesPriceCents: number,
): PredictionPayoffCalculation {
  const clampedYes = Math.max(1, Math.min(99, Math.round(yesPriceCents)));
  const contractPriceCents = side === "YES" ? clampedYes : 100 - clampedYes;
  const safeStake = Math.max(0, stakeUsd);
  const priceDollars = contractPriceCents / 100;
  const contractsCount = Number((safeStake / priceDollars).toFixed(2));
  const maxPayoutUsd = Number(contractsCount.toFixed(2));
  const netProfitUsd = Number(Math.max(0, maxPayoutUsd - safeStake).toFixed(2));
  const returnMultiple = safeStake > 0 ? Number((maxPayoutUsd / safeStake).toFixed(2)) : 0;
  return {
    contractPriceCents,
    impliedProbabilityPct: contractPriceCents,
    contractsCount,
    maxPayoutUsd,
    netProfitUsd,
    returnMultiple,
  };
}

export function readPredictionMarketsState(): PredictionMarketsState {
  const stored = readStorageJson<PredictionMarketsState>(PREDICTION_MARKETS_STORAGE_KEY);
  if (stored && Array.isArray(stored.events) && stored.events.length > 0) {
    return stored;
  }
  return predictionMemory;
}

export function placePredictionOrder(input: {
  eventId: string;
  side: "YES" | "NO";
  stakeUsd: number;
}): { ok: boolean; error?: string; state: PredictionMarketsState; position?: PredictionOrderPosition } {
  const current = readPredictionMarketsState();
  const target = current.events.find((e) => e.id === input.eventId);
  if (!target) {
    return { ok: false, error: "Event contract not found.", state: current };
  }
  if (target.status !== "open") {
    return { ok: false, error: "Trading is currently paused on this contract.", state: current };
  }
  if (!Number.isFinite(input.stakeUsd) || input.stakeUsd < 10) {
    return { ok: false, error: "Minimum stake is $10.", state: current };
  }
  const payoff = computePredictionPayoff(input.side, input.stakeUsd, target.yesPriceCents);
  const position: PredictionOrderPosition = {
    id: `pos-pm-${Date.now().toString(36)}`,
    eventId: target.id,
    ticker: target.ticker,
    question: target.question,
    side: input.side,
    stakeUsd: input.stakeUsd,
    entryPriceCents: payoff.contractPriceCents,
    contractsCount: payoff.contractsCount,
    maxPayoutUsd: payoff.maxPayoutUsd,
    placedAtIso: new Date().toISOString(),
  };

  const nextEvents = current.events.map((ev) => {
    if (ev.id !== target.id) return ev;
    const nudge = input.side === "YES" ? 1 : -1;
    return {
      ...ev,
      yesPriceCents: Math.max(2, Math.min(98, ev.yesPriceCents + nudge)),
      volumeUsd: ev.volumeUsd + input.stakeUsd,
      firmExposureUsd: ev.firmExposureUsd + input.stakeUsd,
    };
  });

  const nextState: PredictionMarketsState = {
    events: nextEvents,
    positions: [position, ...current.positions],
  };
  predictionMemory = nextState;
  predictionVersion += 1;
  writeStorageJson(PREDICTION_MARKETS_STORAGE_KEY, PREDICTION_MARKETS_EVENT, nextState);
  return { ok: true, state: nextState, position };
}

export function updatePredictionEventStatus(
  eventId: string,
  patch: Partial<Pick<PredictionEventContract, "status" | "maxExposureUsd" | "yesPriceCents">>,
): PredictionMarketsState {
  const current = readPredictionMarketsState();
  const nextState: PredictionMarketsState = {
    ...current,
    events: current.events.map((ev) => (ev.id === eventId ? { ...ev, ...patch } : ev)),
  };
  predictionMemory = nextState;
  predictionVersion += 1;
  writeStorageJson(PREDICTION_MARKETS_STORAGE_KEY, PREDICTION_MARKETS_EVENT, nextState);
  return nextState;
}

export function resetPredictionMarkets(): PredictionMarketsState {
  predictionMemory = {
    events: DEFAULT_PREDICTION_EVENTS.map((e) => ({ ...e })),
    positions: DEFAULT_PREDICTION_STATE.positions.map((p) => ({ ...p })),
  };
  predictionVersion += 1;
  writeStorageJson(PREDICTION_MARKETS_STORAGE_KEY, PREDICTION_MARKETS_EVENT, predictionMemory);
  return predictionMemory;
}

export function getPredictionMarketsVersion(): number {
  return predictionVersion;
}

export function subscribePredictionMarkets(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => {
    predictionVersion += 1;
    listener();
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === PREDICTION_MARKETS_STORAGE_KEY) handler();
  };
  window.addEventListener(PREDICTION_MARKETS_EVENT, handler);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(PREDICTION_MARKETS_EVENT, handler);
    window.removeEventListener("storage", onStorage);
  };
}

// ============================================================================
// Core Trader Portal Localization Dictionary (EN, AR, ES, PT-BR, ZH, FR)
// Covers Top 20+ Trader Routes, KPIs, and Primary Actions
// ============================================================================

export type UiTranslationMap = Record<UiLocale, string>;

export const TRADER_UI_TRANSLATIONS: Record<string, UiTranslationMap> = {
  "nav.dashboard": {
    en: "Dashboard",
    ar: "لوحة التحكم",
    es: "Panel Principal",
    "pt-BR": "Painel",
    zh: "仪表盘",
    fr: "Tableau de bord",
  },
  "nav.accounts": {
    en: "My Accounts",
    ar: "حساباتي",
    es: "Mis Cuentas",
    "pt-BR": "Minhas Contas",
    zh: "我的账户",
    fr: "Mes Comptes",
  },
  "nav.marketplace": {
    en: "Challenge Marketplace",
    ar: "متجر التحديات",
    es: "Mercado de Desafíos",
    "pt-BR": "Loja de Desafios",
    zh: "挑战市场",
    fr: "Boutique Challenges",
  },
  "nav.checkout": {
    en: "Challenge Checkout",
    ar: "إتمام الشراء",
    es: "Finalizar Compra",
    "pt-BR": "Finalizar Compra",
    zh: "结账",
    fr: "Paiement",
  },
  "nav.objectives": {
    en: "Trading Objectives",
    ar: "أهداف التداول",
    es: "Objetivos de Trading",
    "pt-BR": "Objetivos de Trading",
    zh: "交易目标",
    fr: "Objectifs de Trading",
  },
  "nav.payouts": {
    en: "Payouts & Withdrawals",
    ar: "المدفوعات والسحب",
    es: "Pagos y Retiros",
    "pt-BR": "Saques e Pagamentos",
    zh: "出金与提现",
    fr: "Paiements & Retraits",
  },
  "nav.web_terminal": {
    en: "Web Terminal",
    ar: "منصة التداول",
    es: "Terminal Web",
    "pt-BR": "Terminal Web",
    zh: "网页交易终端",
    fr: "Terminal Web",
  },
  "nav.open_positions": {
    en: "Open Positions & Working Orders",
    ar: "الصفقات المفتوحة والأوامر المعلقة",
    es: "Posiciones Abiertas y Órdenes",
    "pt-BR": "Posições Abertas e Ordens",
    zh: "持仓与挂单",
    fr: "Positions Ouvertes",
  },
  "nav.closed_positions": {
    en: "Closed Positions",
    ar: "الصفقات المغلقة",
    es: "Posiciones Cerradas",
    "pt-BR": "Posições Fechadas",
    zh: "已平仓记录",
    fr: "Positions Fermées",
  },
  "nav.trade_history": {
    en: "Trade History",
    ar: "سجل الصفقات",
    es: "Historial de Operaciones",
    "pt-BR": "Histórico de Operações",
    zh: "交易历史",
    fr: "Historique des Trades",
  },
  "nav.performance_analytics": {
    en: "Performance Analytics",
    ar: "تحليلات الأداء",
    es: "Analítica de Rendimiento",
    "pt-BR": "Análise de Desempenho",
    zh: "绩效分析",
    fr: "Analytique de Performance",
  },
  "nav.risk_dashboard": {
    en: "Risk & Exposure Monitor",
    ar: "مراقب المخاطر والتعرض",
    es: "Monitor de Riesgo y Exposición",
    "pt-BR": "Monitor de Risco e Exposição",
    zh: "风险与敞口监控",
    fr: "Moniteur de Risque",
  },
  "nav.risk_calculator": {
    en: "Position Size & Drawdown Risk Calculator",
    ar: "حاسبة حجم الصفقة والمخاطر",
    es: "Calculadora de Riesgo y Lote",
    "pt-BR": "Calculadora de Risco e Lote",
    zh: "仓位与回撤风险计算器",
    fr: "Calculateur de Risque",
  },
  "nav.trade_replay": {
    en: "Trade Replay",
    ar: "إعادة عرض الصفقة",
    es: "Repetición de Operación",
    "pt-BR": "Replay de Operação",
    zh: "交易回放",
    fr: "Replay de Trade",
  },
  "nav.options_greeks": {
    en: "Options Greeks Monitor & 0DTE Auto-Close Guard",
    ar: "مراقب يونانيات الخيارات وحماية الإغلاق التلقائي",
    es: "Monitor de Griegas y Cierre 0DTE",
    "pt-BR": "Monitor de Gregas e Proteção 0DTE",
    zh: "期权希腊字母与0DTE风控",
    fr: "Grecques d'Options & 0DTE",
  },
  "nav.trading_journal": {
    en: "Trading Journal",
    ar: "مفكرة التداول",
    es: "Diario de Trading",
    "pt-BR": "Diário de Trading",
    zh: "交易日志",
    fr: "Journal de Trading",
  },
  "nav.trading_calendar": {
    en: "Trading Calendar",
    ar: "تقويم التداول",
    es: "Calendario de Trading",
    "pt-BR": "Calendário de Trading",
    zh: "交易日历",
    fr: "Calendrier de Trading",
  },
  "nav.economic_calendar": {
    en: "Economic Calendar & News Guard",
    ar: "التقويم الاقتصادي وحماية الأخبار",
    es: "Calendario Económico",
    "pt-BR": "Calendário Econômico",
    zh: "财经日历与新闻限制",
    fr: "Calendrier Économique",
  },
  "nav.certificates": {
    en: "Certificates & Achievements",
    ar: "الشهادات والإنجازات",
    es: "Certificados y Logros",
    "pt-BR": "Certificados e Conquistas",
    zh: "证书与成就",
    fr: "Certificats",
  },
  "nav.documents": {
    en: "Documents & Tax Forms",
    ar: "المستندات والنماذج الضريبية",
    es: "Documentos y Formularios Fiscales",
    "pt-BR": "Documentos e Impostos",
    zh: "文件与税务表格",
    fr: "Documents & Fiscalité",
  },
  "nav.support": {
    en: "Support & Dispute Center",
    ar: "مركز الدعم والنزاعات",
    es: "Centro de Soporte y Disputas",
    "pt-BR": "Suporte e Contestações",
    zh: "客服与申诉中心",
    fr: "Support & Litiges",
  },
  "nav.settings": {
    en: "Profile & Security Settings",
    ar: "إعدادات الحساب والأمان",
    es: "Configuración de Perfil y Seguridad",
    "pt-BR": "Configurações de Perfil e Segurança",
    zh: "账户与安全设置",
    fr: "Paramètres & Sécurité",
  },
  "nav.prediction_markets": {
    en: "Prediction Markets & Event Contracts",
    ar: "أسواق التوقعات وعقود الأحداث",
    es: "Mercados de Predicción",
    "pt-BR": "Mercados de Previsão",
    zh: "预测市场与事件合约",
    fr: "Marchés Prédictifs",
  },
  "nav.futures_hub": {
    en: "Futures Desk & CME Rules",
    ar: "منصة العقود الآجلة وقواعد CME",
    es: "Mesa de Futuros y Reglas CME",
    "pt-BR": "Mesa de Futuros e Regras CME",
    zh: "期货中心与CME规则",
    fr: "Bureau Futures & CME",
  },
  "nav.crypto_funding": {
    en: "Crypto Funding & Margin",
    ar: "تمويل العملات الرقمية والهامش",
    es: "Financiación Cripto y Margen",
    "pt-BR": "Financiamento Cripto e Margem",
    zh: "加密资金费率与保证金",
    fr: "Financement Crypto",
  },
  "kpi.equity": {
    en: "Equity",
    ar: "الرصيد الحالي",
    es: "Patrimonio",
    "pt-BR": "Patrimônio",
    zh: "净值",
    fr: "Équité",
  },
  "kpi.balance": {
    en: "Balance",
    ar: "الرصيد",
    es: "Saldo",
    "pt-BR": "Saldo",
    zh: "余额",
    fr: "Solde",
  },
  "kpi.daily_loss_used": {
    en: "Daily Loss Used",
    ar: "الخسارة اليومية المستخدمة",
    es: "Pérdida Diaria Usada",
    "pt-BR": "Perda Diária Usada",
    zh: "已用日内亏损",
    fr: "Perte Journalière",
  },
  "kpi.win_rate": {
    en: "Win Rate & Streaks",
    ar: "نسبة الفوز والسلاسل",
    es: "Tasa de Acierto",
    "pt-BR": "Taxa de Acerto",
    zh: "胜率与连胜",
    fr: "Taux de Réussite",
  },
  "action.open_terminal": {
    en: "Open Terminal",
    ar: "فتح منصة التداول",
    es: "Abrir Terminal",
    "pt-BR": "Abrir Terminal",
    zh: "打开终端",
    fr: "Ouvrir le Terminal",
  },
  "action.export_csv": {
    en: "Export Full Trade CSV",
    ar: "تصدير سجل الصفقات CSV",
    es: "Exportar CSV Completo",
    "pt-BR": "Exportar CSV Completo",
    zh: "导出完整交易CSV",
    fr: "Exporter CSV",
  },
  "action.inspect_account": {
    en: "Inspect account",
    ar: "فحص الحساب",
    es: "Inspeccionar cuenta",
    "pt-BR": "Inspecionar conta",
    zh: "查看账户",
    fr: "Inspecter le compte",
  },
  "action.inspect_details": {
    en: "Inspect details",
    ar: "عرض التفاصيل",
    es: "Ver detalles",
    "pt-BR": "Ver detalhes",
    zh: "查看详情",
    fr: "Voir les détails",
  },
  "action.close_drawer": {
    en: "Close drawer",
    ar: "إغلاق اللوحة",
    es: "Cerrar panel",
    "pt-BR": "Fechar painel",
    zh: "关闭抽屉",
    fr: "Fermer",
  },
  "state.empty_default_title": {
    en: "No records match the current filter",
    ar: "لا توجد سجلات تطابق التصفية الحالية",
    es: "No hay registros que coincidan con el filtro",
    "pt-BR": "Nenhum registro corresponde ao filtro atual",
    zh: "当前筛选条件下暂无记录",
    fr: "Aucun enregistrement trouvé",
  },
  "state.empty_default_desc": {
    en: "Adjust filters or switch accounts to view activity.",
    ar: "عدّل خيارات التصفية أو بدّل الحساب لعرض النشاط.",
    es: "Ajusta los filtros o cambia de cuenta para ver actividad.",
    "pt-BR": "Ajuste os filtros ou troque de conta para ver atividades.",
    zh: "请调整筛选条件或切换账户以查看活动。",
    fr: "Modifiez les filtres ou changez de compte.",
  },
};

const EXACT_EN_TO_KEY = new Map<string, string>(
  Object.entries(TRADER_UI_TRANSLATIONS).map(([k, v]) => [v.en.toLowerCase(), k]),
);

const EXTRA_TITLE_ALIASES: Record<string, string> = {
  "trader dashboard": "nav.dashboard",
  "prop trading dashboard": "nav.dashboard",
  "overview": "nav.dashboard",
  "objectives": "nav.objectives",
  "challenge objectives": "nav.objectives",
  "trading objectives & rules": "nav.objectives",
  "payout history": "nav.payouts",
  "request payout": "nav.payouts",
  "payout eligibility": "nav.payouts",
  "my challenges": "nav.accounts",
  "my trading accounts": "nav.accounts",
  "purchase history": "nav.checkout",
  "marketplace": "nav.marketplace",
  "buy challenge": "nav.marketplace",
  "performance": "nav.performance_analytics",
  "prediction markets": "nav.prediction_markets",
  "risk monitor": "nav.risk_dashboard",
  "support tickets": "nav.support",
  "tax documents": "nav.documents",
  "certificates": "nav.certificates",
  "profile settings": "nav.settings",
};

export function translateUi(
  key: string,
  locale: UiLocale = "en",
  fallback?: string,
): string {
  const entry = TRADER_UI_TRANSLATIONS[key];
  if (!entry) return fallback ?? key;
  return entry[locale] ?? entry.en ?? fallback ?? key;
}

export function translateTraderCopy(
  text: string,
  locale: UiLocale = "en",
): string {
  if (locale === "en" || !text) return text;
  const trimmed = text.trim();
  const direct = TRADER_UI_TRANSLATIONS[trimmed];
  if (direct) return direct[locale] ?? direct.en;
  const lower = trimmed.toLowerCase();
  const key = EXACT_EN_TO_KEY.get(lower) ?? EXTRA_TITLE_ALIASES[lower];
  if (!key) return text;
  return TRADER_UI_TRANSLATIONS[key]?.[locale] ?? text;
}

