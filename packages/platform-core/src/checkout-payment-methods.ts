/**
 * Checkout Payment Methods — Cross-App Configuration Store & Resolver
 *
 * Implements the two-tier governance model:
 *   1. Platform Admin configures which checkout payment methods are provisioned
 *      for a specific prop firm (tenant), along with processor rail, fee,
 *      transaction limits, supported currencies, KYC gate, and optional
 *      platform lock.
 *   2. Prop Firm Admin can enable or disable platform-provisioned payment methods
 *      for their traders (within platform-locked constraints), reorder display
 *      priority, customize trader-facing labels/badges, and configure fee
 *      pass-through.
 *   3. Trader Checkout dynamically resolves only methods where BOTH
 *      `platformProvisioned === true` AND `firmEnabledForTraders === true`
 *      (and matching currency/amount bounds when specified).
 */

export type CheckoutMethodId =
  | "card"
  | "crypto"
  | "paypal"
  | "skrill"
  | "bank_transfer"
  | "apple_google_pay"
  | "local_apm";

export type CheckoutMethodCategory =
  | "cards"
  | "crypto"
  | "ewallet"
  | "bank"
  | "local_apm";

export interface CheckoutProcessorOption {
  id: string;
  name: string;
  defaultFeePct: number;
  defaultFixedFeeUsd: number;
  settlementWindow: string;
  supports3ds?: boolean;
}

export interface CheckoutMethodCatalogItem {
  id: CheckoutMethodId;
  defaultLabel: string;
  defaultSubtitle: string;
  category: CheckoutMethodCategory;
  categoryLabel: string;
  settlementWindow: string;
  defaultCurrencies: string[];
  defaultMinUsd: number;
  defaultMaxUsd: number;
  processors: CheckoutProcessorOption[];
}

export interface TenantCheckoutMethodConfig {
  tenantId: string;
  methodId: CheckoutMethodId;
  /* Platform Admin controls */
  platformProvisioned: boolean;
  platformLocked: boolean;
  lockReason?: string;
  environment: "live" | "sandbox";
  processorId: string;
  processorName: string;
  platformFeePct: number;
  fixedFeeUsd: number;
  minAmountUsd: number;
  maxAmountUsd: number;
  supportedCurrencies: string[];
  kycRequiredBeforeCheckout: boolean;
  platformNotes?: string;
  updatedByPlatformAt?: string;
  /* Prop Firm Admin controls */
  firmEnabledForTraders: boolean;
  customLabel?: string;
  customSubtitle?: string;
  badgeText?: string;
  passFeeToTrader: boolean;
  traderFeeSurchargePct: number;
  sortOrder: number;
  updatedByFirmAt?: string;
}

export interface ResolvedTraderCheckoutMethod {
  id: CheckoutMethodId;
  category: CheckoutMethodCategory;
  displayLabel: string;
  subtitle: string;
  badgeText?: string;
  processorId: string;
  processorName: string;
  environment: "live" | "sandbox";
  minAmountUsd: number;
  maxAmountUsd: number;
  supportedCurrencies: string[];
  kycRequiredBeforeCheckout: boolean;
  passFeeToTrader: boolean;
  traderFeeSurchargePct: number;
  settlementWindow: string;
  sortOrder: number;
}

export interface CheckoutMethodAccessRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  methodId: CheckoutMethodId;
  methodLabel: string;
  justification: string;
  requestedBy: string;
  requestedAt: string;
  status: "pending" | "approved" | "declined";
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}

export const SUPPORTED_CHECKOUT_CURRENCIES = ["USD", "EUR", "GBP", "AED"] as const;

export const CHECKOUT_METHOD_CATALOG: readonly CheckoutMethodCatalogItem[] = [
  {
    id: "card",
    defaultLabel: "Credit / Debit Card",
    defaultSubtitle: "Visa, Mastercard & Amex · Instant account activation",
    category: "cards",
    categoryLabel: "Card Acquiring",
    settlementWindow: "T+2 business days",
    defaultCurrencies: ["USD", "EUR", "GBP", "AED"],
    defaultMinUsd: 25,
    defaultMaxUsd: 15000,
    processors: [
      { id: "stripe-direct", name: "Stripe Direct", defaultFeePct: 2.9, defaultFixedFeeUsd: 0.3, settlementWindow: "T+2 business days", supports3ds: true },
      { id: "checkout-com", name: "Checkout.com", defaultFeePct: 2.65, defaultFixedFeeUsd: 0.25, settlementWindow: "T+2 business days", supports3ds: true },
      { id: "adyen", name: "Adyen Gateway", defaultFeePct: 2.5, defaultFixedFeeUsd: 0.2, settlementWindow: "T+1 business day", supports3ds: true },
    ],
  },
  {
    id: "crypto",
    defaultLabel: "Crypto (USDT / USDC / BTC)",
    defaultSubtitle: "TRC-20, ERC-20, SOL & Bitcoin · Zero chargebacks",
    category: "crypto",
    categoryLabel: "Digital Assets",
    settlementWindow: "Instant on-chain",
    defaultCurrencies: ["USD", "EUR", "GBP", "AED"],
    defaultMinUsd: 20,
    defaultMaxUsd: 50000,
    processors: [
      { id: "nowpayments", name: "NOWPayments", defaultFeePct: 0.5, defaultFixedFeeUsd: 0, settlementWindow: "Instant on-chain" },
      { id: "match2pay", name: "Match2Pay", defaultFeePct: 0.65, defaultFixedFeeUsd: 0, settlementWindow: "Instant on-chain" },
      { id: "coinbase-commerce", name: "Coinbase Commerce", defaultFeePct: 1.0, defaultFixedFeeUsd: 0, settlementWindow: "Same-day USDC" },
    ],
  },
  {
    id: "paypal",
    defaultLabel: "PayPal Express",
    defaultSubtitle: "One-click PayPal balance & linked bank funding",
    category: "ewallet",
    categoryLabel: "E-Wallet",
    settlementWindow: "T+1 business day",
    defaultCurrencies: ["USD", "EUR", "GBP"],
    defaultMinUsd: 25,
    defaultMaxUsd: 10000,
    processors: [
      { id: "paypal-commerce", name: "PayPal Commerce Platform", defaultFeePct: 3.49, defaultFixedFeeUsd: 0.49, settlementWindow: "T+1 business day" },
    ],
  },
  {
    id: "skrill",
    defaultLabel: "Skrill Wallet",
    defaultSubtitle: "Global trader e-wallet with multi-currency balance",
    category: "ewallet",
    categoryLabel: "E-Wallet",
    settlementWindow: "T+1 business day",
    defaultCurrencies: ["USD", "EUR", "GBP"],
    defaultMinUsd: 25,
    defaultMaxUsd: 10000,
    processors: [
      { id: "skrill-paysafe", name: "Skrill / Paysafe", defaultFeePct: 2.95, defaultFixedFeeUsd: 0.35, settlementWindow: "T+1 business day" },
    ],
  },
  {
    id: "apple_google_pay",
    defaultLabel: "Apple Pay / Google Pay",
    defaultSubtitle: "Biometric tokenized express checkout on desktop & mobile",
    category: "cards",
    categoryLabel: "Express Wallet",
    settlementWindow: "T+2 business days",
    defaultCurrencies: ["USD", "EUR", "GBP", "AED"],
    defaultMinUsd: 25,
    defaultMaxUsd: 10000,
    processors: [
      { id: "stripe-wallets", name: "Stripe Express Wallets", defaultFeePct: 2.9, defaultFixedFeeUsd: 0.3, settlementWindow: "T+2 business days", supports3ds: true },
      { id: "adyen-wallets", name: "Adyen Digital Wallets", defaultFeePct: 2.55, defaultFixedFeeUsd: 0.2, settlementWindow: "T+1 business day", supports3ds: true },
    ],
  },
  {
    id: "bank_transfer",
    defaultLabel: "Bank Wire / SEPA Instant",
    defaultSubtitle: "Direct SWIFT, ACH & SEPA transfers for institutional tiers",
    category: "bank",
    categoryLabel: "Bank Rail",
    settlementWindow: "1–3 business days",
    defaultCurrencies: ["USD", "EUR", "GBP"],
    defaultMinUsd: 250,
    defaultMaxUsd: 100000,
    processors: [
      { id: "wise-treasury", name: "Wise Business Rails", defaultFeePct: 0.4, defaultFixedFeeUsd: 2.5, settlementWindow: "Same day SEPA / 1–2d Wire" },
      { id: "sepa-direct", name: "ClearBank / SEPA", defaultFeePct: 0.35, defaultFixedFeeUsd: 1.5, settlementWindow: "1–2 business days" },
    ],
  },
  {
    id: "local_apm",
    defaultLabel: "Local Instant APMs (iDEAL / PIX / Klarna)",
    defaultSubtitle: "Localized regional bank redirects & instant pay",
    category: "local_apm",
    categoryLabel: "Regional APM",
    settlementWindow: "T+2 business days",
    defaultCurrencies: ["EUR", "USD", "GBP"],
    defaultMinUsd: 25,
    defaultMaxUsd: 5000,
    processors: [
      { id: "adyen-apm", name: "Adyen Local APMs", defaultFeePct: 2.1, defaultFixedFeeUsd: 0.25, settlementWindow: "T+2 business days" },
      { id: "stripe-apm", name: "Stripe Global APMs", defaultFeePct: 2.2, defaultFixedFeeUsd: 0.3, settlementWindow: "T+2 business days" },
    ],
  },
] as const;

export const CHECKOUT_METHOD_PRESETS = [
  {
    id: "global-standard",
    label: "Global Standard Stack",
    description: "Cards, Express Wallets, Crypto & PayPal provisioned with standard limits.",
    provisioned: ["card", "crypto", "paypal", "skrill", "apple_google_pay"] as CheckoutMethodId[],
    firmDefaults: ["card", "crypto", "paypal", "apple_google_pay"] as CheckoutMethodId[],
  },
  {
    id: "eu-uk-regulated",
    label: "EU / UK Regulated",
    description: "Card acquiring, Express Wallets, SEPA Bank Rail & Local APMs (no anonymous crypto).",
    provisioned: ["card", "apple_google_pay", "bank_transfer", "local_apm", "paypal"] as CheckoutMethodId[],
    firmDefaults: ["card", "apple_google_pay", "bank_transfer", "local_apm"] as CheckoutMethodId[],
  },
  {
    id: "crypto-first",
    label: "Crypto-First & High Ticket",
    description: "Zero-chargeback crypto rails, bank wire, and Skrill wallet.",
    provisioned: ["crypto", "bank_transfer", "skrill", "card"] as CheckoutMethodId[],
    firmDefaults: ["crypto", "bank_transfer", "skrill"] as CheckoutMethodId[],
  },
] as const;

export const CHECKOUT_METHODS_STORAGE_KEY = "pfaas:checkout-payment-methods:v1";
export const CHECKOUT_REQUESTS_STORAGE_KEY = "pfaas:checkout-method-requests:v1";
export const CHECKOUT_METHODS_EVENT = "pfaas:checkout-payment-methods";

type TenantSeedOverride = Partial<
  Omit<TenantCheckoutMethodConfig, "tenantId" | "methodId">
>;

const TENANT_METHOD_SEEDS: Record<
  string,
  Partial<Record<CheckoutMethodId, TenantSeedOverride>>
> = {
  "tenant-alpha": {
    card: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "stripe-direct",
      processorName: "Stripe Direct",
      badgeText: "Instant",
      sortOrder: 1,
    },
    crypto: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "nowpayments",
      processorName: "NOWPayments",
      customLabel: "Crypto (USDT)",
      badgeText: "0% FX",
      sortOrder: 2,
    },
    paypal: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "paypal-commerce",
      processorName: "PayPal Commerce Platform",
      customLabel: "PayPal",
      sortOrder: 3,
    },
    skrill: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "skrill-paysafe",
      processorName: "Skrill / Paysafe",
      customLabel: "Skrill",
      sortOrder: 4,
    },
    apple_google_pay: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: false, // Provisioned by platform, disabled by firm admin initially
      processorId: "stripe-wallets",
      processorName: "Stripe Express Wallets",
      sortOrder: 5,
    },
    bank_transfer: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: false, // Provisioned by platform, disabled by firm admin initially
      processorId: "wise-treasury",
      processorName: "Wise Business Rails",
      sortOrder: 6,
    },
    local_apm: {
      platformProvisioned: false, // Not provisioned by platform admin yet
      platformLocked: false,
      firmEnabledForTraders: false,
      processorId: "adyen-apm",
      processorName: "Adyen Local APMs",
      platformNotes: "Available on Scale plan or by platform compliance approval.",
      sortOrder: 7,
    },
  },
  "tenant-beta": {
    card: {
      platformProvisioned: true,
      platformLocked: true,
      lockReason: "Primary acquiring rail locked active by platform billing policy.",
      firmEnabledForTraders: true,
      processorId: "adyen",
      processorName: "Adyen Gateway",
      badgeText: "Primary",
      sortOrder: 1,
    },
    apple_google_pay: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "adyen-wallets",
      processorName: "Adyen Digital Wallets",
      sortOrder: 2,
    },
    crypto: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "match2pay",
      processorName: "Match2Pay",
      sortOrder: 3,
    },
    paypal: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: false,
      processorId: "paypal-commerce",
      processorName: "PayPal Commerce Platform",
      sortOrder: 4,
    },
    bank_transfer: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "sepa-direct",
      processorName: "ClearBank / SEPA",
      sortOrder: 5,
    },
    local_apm: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "adyen-apm",
      processorName: "Adyen Local APMs",
      badgeText: "EU / UK",
      sortOrder: 6,
    },
    skrill: {
      platformProvisioned: false,
      platformLocked: true,
      lockReason: "Disabled under UK/FCA compliance review.",
      firmEnabledForTraders: false,
      sortOrder: 7,
    },
  },
  "tenant-gamma": {
    card: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "checkout-com",
      processorName: "Checkout.com",
      sortOrder: 1,
    },
    crypto: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "coinbase-commerce",
      processorName: "Coinbase Commerce",
      sortOrder: 2,
    },
    bank_transfer: {
      platformProvisioned: true,
      platformLocked: false,
      firmEnabledForTraders: true,
      processorId: "wise-treasury",
      processorName: "Wise Business Rails",
      sortOrder: 3,
    },
    paypal: { platformProvisioned: false, platformLocked: false, firmEnabledForTraders: false, sortOrder: 4 },
    skrill: { platformProvisioned: false, platformLocked: false, firmEnabledForTraders: false, sortOrder: 5 },
    apple_google_pay: { platformProvisioned: false, platformLocked: false, firmEnabledForTraders: false, sortOrder: 6 },
    local_apm: { platformProvisioned: false, platformLocked: false, firmEnabledForTraders: false, sortOrder: 7 },
  },
};

const SEED_ACCESS_REQUESTS: CheckoutMethodAccessRequest[] = [
  {
    id: "cmr-seed-1",
    tenantId: "tenant-gamma",
    tenantName: "Gamma Futures",
    methodId: "apple_google_pay",
    methodLabel: "Apple Pay / Google Pay",
    justification: "38% of checkout traffic is mobile iOS/Android; express wallets expected to lift conversion.",
    requestedBy: "Marcus Vance (Admin)",
    requestedAt: "2026-11-28T11:20:00.000Z",
    status: "pending",
  },
];

export type StoredCheckoutMethodsMap = Record<
  string,
  Partial<Record<CheckoutMethodId, Partial<TenantCheckoutMethodConfig>>>
>;

let memoryMethodsMap: StoredCheckoutMethodsMap | null = null;
let memoryRequests: CheckoutMethodAccessRequest[] | null = null;
let cachedMethodsRaw: string | null | undefined = undefined;
let cachedMethodsSnap: StoredCheckoutMethodsMap = {};
let cachedRequestsRaw: string | null | undefined = undefined;
let cachedRequestsSnap: CheckoutMethodAccessRequest[] = SEED_ACCESS_REQUESTS;
const listeners = new Set<() => void>();
let snapshotVersion = 0;

function emitChange(): void {
  snapshotVersion += 1;
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(CHECKOUT_METHODS_EVENT));
    } catch {
      /* ignore */
    }
  }
  listeners.forEach((cb) => cb());
}

export function getCheckoutMethodsVersion(): number {
  return snapshotVersion;
}

export function subscribeCheckoutMethods(cb: () => void): () => void {
  listeners.add(cb);
  if (typeof window !== "undefined") {
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === CHECKOUT_METHODS_STORAGE_KEY ||
        e.key === CHECKOUT_REQUESTS_STORAGE_KEY ||
        e.key === null
      ) {
        cachedMethodsRaw = undefined;
        cachedRequestsRaw = undefined;
        snapshotVersion += 1;
        cb();
      }
    };
    const onCustom = () => {
      cachedMethodsRaw = undefined;
      cachedRequestsRaw = undefined;
      snapshotVersion += 1;
      cb();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHECKOUT_METHODS_EVENT, onCustom);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CHECKOUT_METHODS_EVENT, onCustom);
    };
  }
  return () => {
    listeners.delete(cb);
  };
}

function readStoredMap(): StoredCheckoutMethodsMap {
  if (typeof window === "undefined") {
    return memoryMethodsMap ?? {};
  }
  try {
    const raw = window.localStorage.getItem(CHECKOUT_METHODS_STORAGE_KEY);
    if (raw === cachedMethodsRaw) return cachedMethodsSnap;
    cachedMethodsRaw = raw;
    if (!raw) {
      cachedMethodsSnap = memoryMethodsMap ?? {};
      return cachedMethodsSnap;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      cachedMethodsSnap = parsed as StoredCheckoutMethodsMap;
      return cachedMethodsSnap;
    }
  } catch {
    /* ignore malformed storage */
  }
  return memoryMethodsMap ?? {};
}

function writeStoredMap(next: StoredCheckoutMethodsMap): void {
  memoryMethodsMap = next;
  if (typeof window !== "undefined") {
    try {
      const raw = JSON.stringify(next);
      cachedMethodsRaw = raw;
      cachedMethodsSnap = next;
      window.localStorage.setItem(CHECKOUT_METHODS_STORAGE_KEY, raw);
    } catch {
      cachedMethodsSnap = next;
    }
  }
  emitChange();
}

export function readCheckoutAccessRequests(): CheckoutMethodAccessRequest[] {
  if (typeof window === "undefined") {
    return memoryRequests ?? SEED_ACCESS_REQUESTS;
  }
  try {
    const raw = window.localStorage.getItem(CHECKOUT_REQUESTS_STORAGE_KEY);
    if (raw === cachedRequestsRaw) return cachedRequestsSnap;
    cachedRequestsRaw = raw;
    if (!raw) {
      cachedRequestsSnap = memoryRequests ?? SEED_ACCESS_REQUESTS;
      return cachedRequestsSnap;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      cachedRequestsSnap = parsed as CheckoutMethodAccessRequest[];
      return cachedRequestsSnap;
    }
  } catch {
    /* ignore */
  }
  return memoryRequests ?? SEED_ACCESS_REQUESTS;
}

function writeCheckoutAccessRequests(next: CheckoutMethodAccessRequest[]): void {
  memoryRequests = next;
  if (typeof window !== "undefined") {
    try {
      const raw = JSON.stringify(next);
      cachedRequestsRaw = raw;
      cachedRequestsSnap = next;
      window.localStorage.setItem(CHECKOUT_REQUESTS_STORAGE_KEY, raw);
    } catch {
      cachedRequestsSnap = next;
    }
  }
  emitChange();
}

export function buildDefaultTenantMethodConfig(
  tenantId: string,
  item: CheckoutMethodCatalogItem,
  index: number,
): TenantCheckoutMethodConfig {
  const defaultProc = item.processors[0];
  const seed = TENANT_METHOD_SEEDS[tenantId]?.[item.id];
  const fallbackProvisioned =
    item.id === "card" || item.id === "crypto" || item.id === "paypal";

  const platformProvisioned =
    seed?.platformProvisioned ?? fallbackProvisioned;
  const rawFirmEnabled =
    seed?.firmEnabledForTraders ?? (platformProvisioned && (item.id === "card" || item.id === "crypto"));

  return {
    tenantId,
    methodId: item.id,
    platformProvisioned,
    platformLocked: seed?.platformLocked ?? false,
    lockReason: seed?.lockReason,
    environment: seed?.environment ?? "live",
    processorId: seed?.processorId ?? defaultProc.id,
    processorName: seed?.processorName ?? defaultProc.name,
    platformFeePct: seed?.platformFeePct ?? defaultProc.defaultFeePct,
    fixedFeeUsd: seed?.fixedFeeUsd ?? defaultProc.defaultFixedFeeUsd,
    minAmountUsd: seed?.minAmountUsd ?? item.defaultMinUsd,
    maxAmountUsd: seed?.maxAmountUsd ?? item.defaultMaxUsd,
    supportedCurrencies: seed?.supportedCurrencies
      ? [...seed.supportedCurrencies]
      : [...item.defaultCurrencies],
    kycRequiredBeforeCheckout: seed?.kycRequiredBeforeCheckout ?? false,
    platformNotes: seed?.platformNotes,
    updatedByPlatformAt: seed?.updatedByPlatformAt,
    // Invariant: a firm can never have a method enabled for traders unless platform provisioned it.
    firmEnabledForTraders: platformProvisioned ? rawFirmEnabled : false,
    customLabel: seed?.customLabel,
    customSubtitle: seed?.customSubtitle,
    badgeText: seed?.badgeText,
    passFeeToTrader: seed?.passFeeToTrader ?? false,
    traderFeeSurchargePct: seed?.traderFeeSurchargePct ?? 0,
    sortOrder: seed?.sortOrder ?? index + 1,
    updatedByFirmAt: seed?.updatedByFirmAt,
  };
}

/**
 * Pure normalization ensuring platform provisioning invariants hold.
 */
export function normalizeMethodConfig(
  base: TenantCheckoutMethodConfig,
  patch: Partial<TenantCheckoutMethodConfig>,
): TenantCheckoutMethodConfig {
  const merged: TenantCheckoutMethodConfig = { ...base, ...patch };
  // Enforce invariant: if Platform Admin de-provisions a method, firm enablement drops to false.
  if (!merged.platformProvisioned) {
    merged.firmEnabledForTraders = false;
  }
  merged.minAmountUsd = Math.max(0, Number(merged.minAmountUsd) || 0);
  merged.maxAmountUsd = Math.max(merged.minAmountUsd, Number(merged.maxAmountUsd) || 0);
  merged.platformFeePct = Math.max(0, Number(merged.platformFeePct) || 0);
  merged.fixedFeeUsd = Math.max(0, Number(merged.fixedFeeUsd) || 0);
  merged.traderFeeSurchargePct = Math.max(0, Number(merged.traderFeeSurchargePct) || 0);
  if (!merged.supportedCurrencies || merged.supportedCurrencies.length === 0) {
    merged.supportedCurrencies = ["USD"];
  }
  return merged;
}

/**
 * Return all 7 checkout payment methods configured for a specific tenant,
 * ordered by the firm's sort priority.
 */
export function getTenantCheckoutMethods(
  tenantId: string,
  overrideMap?: StoredCheckoutMethodsMap,
): TenantCheckoutMethodConfig[] {
  const map = overrideMap ?? readStoredMap();
  const tenantOverrides = map[tenantId] ?? {};
  return CHECKOUT_METHOD_CATALOG.map((item, idx) => {
    const base = buildDefaultTenantMethodConfig(tenantId, item, idx);
    const override = tenantOverrides[item.id];
    return override ? normalizeMethodConfig(base, override) : base;
  }).sort((a, b) => a.sortOrder - b.sortOrder || a.methodId.localeCompare(b.methodId));
}

/**
 * Resolve the methods actually displayed to a trader at checkout.
 * Requires BOTH Platform Admin provisioning AND Prop Firm Admin enablement.
 * Optionally filters by checkout currency and order amount.
 */
export function getActiveTraderCheckoutMethods(
  tenantId: string,
  options?: {
    currency?: string;
    amountUsd?: number;
    overrideMap?: StoredCheckoutMethodsMap;
  },
): ResolvedTraderCheckoutMethod[] {
  const configs = getTenantCheckoutMethods(tenantId, options?.overrideMap);
  const currency = options?.currency?.toUpperCase();
  const amountUsd = options?.amountUsd;

  return configs
    .filter((cfg) => {
      if (!cfg.platformProvisioned || !cfg.firmEnabledForTraders) return false;
      if (currency && !cfg.supportedCurrencies.includes(currency)) return false;
      if (typeof amountUsd === "number" && Number.isFinite(amountUsd)) {
        if (amountUsd < cfg.minAmountUsd || amountUsd > cfg.maxAmountUsd) return false;
      }
      return true;
    })
    .map((cfg) => {
      const cat = CHECKOUT_METHOD_CATALOG.find((c) => c.id === cfg.methodId)!;
      return {
        id: cfg.methodId,
        category: cat.category,
        displayLabel: cfg.customLabel?.trim() || cat.defaultLabel,
        subtitle: cfg.customSubtitle?.trim() || cat.defaultSubtitle,
        badgeText: cfg.badgeText?.trim() || undefined,
        processorId: cfg.processorId,
        processorName: cfg.processorName,
        environment: cfg.environment,
        minAmountUsd: cfg.minAmountUsd,
        maxAmountUsd: cfg.maxAmountUsd,
        supportedCurrencies: cfg.supportedCurrencies,
        kycRequiredBeforeCheckout: cfg.kycRequiredBeforeCheckout,
        passFeeToTrader: cfg.passFeeToTrader,
        traderFeeSurchargePct: cfg.passFeeToTrader ? cfg.traderFeeSurchargePct : 0,
        settlementWindow: cat.settlementWindow,
        sortOrder: cfg.sortOrder,
      };
    });
}

/* ------------------------------------------------------------------ */
/* Platform Admin Actions                                              */
/* ------------------------------------------------------------------ */

export function updatePlatformMethodConfig(
  tenantId: string,
  methodId: CheckoutMethodId,
  patch: Partial<
    Pick<
      TenantCheckoutMethodConfig,
      | "platformProvisioned"
      | "platformLocked"
      | "lockReason"
      | "environment"
      | "processorId"
      | "processorName"
      | "platformFeePct"
      | "fixedFeeUsd"
      | "minAmountUsd"
      | "maxAmountUsd"
      | "supportedCurrencies"
      | "kycRequiredBeforeCheckout"
      | "platformNotes"
      | "firmEnabledForTraders"
    >
  >,
): TenantCheckoutMethodConfig {
  const current = getTenantCheckoutMethods(tenantId);
  const existing = current.find((m) => m.methodId === methodId);
  const cat = CHECKOUT_METHOD_CATALOG.find((c) => c.id === methodId)!;
  const base = existing ?? buildDefaultTenantMethodConfig(tenantId, cat, 0);

  // If platform newly provisions a method and didn't explicitly pass firmEnabledForTraders,
  // leave firmEnabledForTraders false so the firm chooses when to turn it live for traders,
  // unless it's already enabled or explicitly set.
  const next = normalizeMethodConfig(base, {
    ...patch,
    updatedByPlatformAt: new Date().toISOString(),
  });

  const map = { ...readStoredMap() };
  map[tenantId] = {
    ...(map[tenantId] ?? {}),
    [methodId]: next,
  };
  writeStoredMap(map);
  return next;
}

export function applyPlatformCheckoutPreset(
  tenantId: string,
  presetId: (typeof CHECKOUT_METHOD_PRESETS)[number]["id"],
): TenantCheckoutMethodConfig[] {
  const preset = CHECKOUT_METHOD_PRESETS.find((p) => p.id === presetId);
  if (!preset) return getTenantCheckoutMethods(tenantId);

  const current = getTenantCheckoutMethods(tenantId);
  const map = { ...readStoredMap() };
  const tenantMap: Partial<Record<CheckoutMethodId, Partial<TenantCheckoutMethodConfig>>> = {
    ...(map[tenantId] ?? {}),
  };
  const now = new Date().toISOString();

  for (const cfg of current) {
    const provisioned = preset.provisioned.includes(cfg.methodId);
    const firmDefault = provisioned && preset.firmDefaults.includes(cfg.methodId);
    tenantMap[cfg.methodId] = normalizeMethodConfig(cfg, {
      platformProvisioned: provisioned,
      platformLocked: false,
      lockReason: undefined,
      firmEnabledForTraders: cfg.firmEnabledForTraders && provisioned ? true : firmDefault,
      updatedByPlatformAt: now,
    });
  }

  map[tenantId] = tenantMap;
  writeStoredMap(map);
  return getTenantCheckoutMethods(tenantId);
}

/* ------------------------------------------------------------------ */
/* Prop Firm Admin Actions                                             */
/* ------------------------------------------------------------------ */

export type FirmToggleResult =
  | { ok: true; config: TenantCheckoutMethodConfig }
  | { ok: false; reason: "not_provisioned" | "platform_locked"; message: string };

export function toggleFirmMethodEnabled(
  tenantId: string,
  methodId: CheckoutMethodId,
  enabled: boolean,
): FirmToggleResult {
  const current = getTenantCheckoutMethods(tenantId);
  const existing = current.find((m) => m.methodId === methodId);
  const cat = CHECKOUT_METHOD_CATALOG.find((c) => c.id === methodId)!;
  const base = existing ?? buildDefaultTenantMethodConfig(tenantId, cat, 0);

  if (!base.platformProvisioned) {
    return {
      ok: false,
      reason: "not_provisioned",
      message: `${cat.defaultLabel} is not provisioned for your firm by Platform Admin. Submit an access request first.`,
    };
  }
  if (base.platformLocked) {
    return {
      ok: false,
      reason: "platform_locked",
      message: base.lockReason || `${cat.defaultLabel} is locked by Platform Admin policy and cannot be changed.`,
    };
  }

  const next = normalizeMethodConfig(base, {
    firmEnabledForTraders: enabled,
    updatedByFirmAt: new Date().toISOString(),
  });

  const map = { ...readStoredMap() };
  map[tenantId] = {
    ...(map[tenantId] ?? {}),
    [methodId]: next,
  };
  writeStoredMap(map);
  return { ok: true, config: next };
}

export function updateFirmMethodPresentation(
  tenantId: string,
  methodId: CheckoutMethodId,
  patch: Partial<
    Pick<
      TenantCheckoutMethodConfig,
      | "customLabel"
      | "customSubtitle"
      | "badgeText"
      | "passFeeToTrader"
      | "traderFeeSurchargePct"
      | "sortOrder"
    >
  >,
): TenantCheckoutMethodConfig {
  const current = getTenantCheckoutMethods(tenantId);
  const existing = current.find((m) => m.methodId === methodId);
  const cat = CHECKOUT_METHOD_CATALOG.find((c) => c.id === methodId)!;
  const base = existing ?? buildDefaultTenantMethodConfig(tenantId, cat, 0);

  const next = normalizeMethodConfig(base, {
    ...patch,
    updatedByFirmAt: new Date().toISOString(),
  });

  const map = { ...readStoredMap() };
  map[tenantId] = {
    ...(map[tenantId] ?? {}),
    [methodId]: next,
  };
  writeStoredMap(map);
  return next;
}

export function moveFirmMethodOrder(
  tenantId: string,
  methodId: CheckoutMethodId,
  direction: "up" | "down",
): TenantCheckoutMethodConfig[] {
  const list = getTenantCheckoutMethods(tenantId);
  const idx = list.findIndex((m) => m.methodId === methodId);
  if (idx < 0) return list;
  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= list.length) return list;

  const reordered = [...list];
  const [moved] = reordered.splice(idx, 1);
  reordered.splice(swapIdx, 0, moved);

  const map = { ...readStoredMap() };
  const tenantMap: Partial<Record<CheckoutMethodId, Partial<TenantCheckoutMethodConfig>>> = {
    ...(map[tenantId] ?? {}),
  };
  const now = new Date().toISOString();
  reordered.forEach((cfg, i) => {
    tenantMap[cfg.methodId] = normalizeMethodConfig(cfg, {
      sortOrder: i + 1,
      updatedByFirmAt: cfg.methodId === methodId ? now : cfg.updatedByFirmAt,
    });
  });

  map[tenantId] = tenantMap;
  writeStoredMap(map);
  return getTenantCheckoutMethods(tenantId);
}

/* ------------------------------------------------------------------ */
/* Access Request Workflow (Firm -> Platform Admin)                    */
/* ------------------------------------------------------------------ */

export function submitCheckoutMethodAccessRequest(input: {
  tenantId: string;
  tenantName: string;
  methodId: CheckoutMethodId;
  justification: string;
  requestedBy: string;
}): CheckoutMethodAccessRequest {
  const cat = CHECKOUT_METHOD_CATALOG.find((c) => c.id === input.methodId)!;
  const req: CheckoutMethodAccessRequest = {
    id: `cmr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    methodId: input.methodId,
    methodLabel: cat.defaultLabel,
    justification: input.justification.trim(),
    requestedBy: input.requestedBy,
    requestedAt: new Date().toISOString(),
    status: "pending",
  };
  const existing = readCheckoutAccessRequests();
  writeCheckoutAccessRequests([req, ...existing]);
  return req;
}

export function decideCheckoutMethodAccessRequest(
  requestId: string,
  decision: "approved" | "declined",
  decidedBy: string,
  decisionNote?: string,
  enableForTradersImmediately = true,
): CheckoutMethodAccessRequest | null {
  const list = readCheckoutAccessRequests();
  const target = list.find((r) => r.id === requestId);
  if (!target) return null;

  const updated: CheckoutMethodAccessRequest = {
    ...target,
    status: decision,
    decidedAt: new Date().toISOString(),
    decidedBy,
    decisionNote: decisionNote?.trim() || undefined,
  };

  if (decision === "approved") {
    updatePlatformMethodConfig(target.tenantId, target.methodId, {
      platformProvisioned: true,
      platformLocked: false,
      lockReason: undefined,
      firmEnabledForTraders: enableForTradersImmediately,
      platformNotes: decisionNote?.trim() || `Approved from request ${target.id}`,
    });
  }

  writeCheckoutAccessRequests(
    list.map((r) => (r.id === requestId ? updated : r)),
  );
  return updated;
}

/** Test-only helper to clear persisted/in-memory state between unit tests. */
export function resetCheckoutPaymentMethodsStore(): void {
  memoryMethodsMap = null;
  memoryRequests = null;
  cachedMethodsRaw = undefined;
  cachedMethodsSnap = {};
  cachedRequestsRaw = undefined;
  cachedRequestsSnap = SEED_ACCESS_REQUESTS;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CHECKOUT_METHODS_STORAGE_KEY);
      window.localStorage.removeItem(CHECKOUT_REQUESTS_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
  emitChange();
}
