/**
 * Pure domain logic for the Prop Firm Admin Orders & Challenge Purchases Desk
 * (`?view=orders` & `?view=order-detail`).
 *
 * Zero React/DOM imports — directly unit-testable via `npx --yes tsx --test`.
 *
 * Models institutional prop-firm challenge purchase operations:
 * - End-to-end commercial waterfall: Gross List -> Coupon Discount -> Net Paid
 *   -> PSP Processing Fee -> Affiliate Commission -> Net Margin.
 * - Order types: Challenge Purchase, Account Reset, Activation Fee, Add-on, Bundle.
 * - Broker provisioning lifecycle & SLA tracking (unprovisioned paid > 15m).
 * - Refund eligibility guardrail (zero-trades-executed check, partial/full refund,
 *   automatic login revocation & affiliate commission clawback).
 * - Chargeback / friendly-fraud defense: Visa/MC dispute reason codes, 1.0% acquirer
 *   chargeback ratio monitoring, automated representment evidence bundle generation
 *   (IP/geo, 3DS, ToS acceptance hash, KYC status, credentials delivery, trades executed).
 * - Checkout fraud & coupon abuse screening signals.
 */

export type OrderStatus =
  | "paid"
  | "pending"
  | "disputed"
  | "refunded"
  | "failed"
  | "cancelled";

export type OrderType =
  | "Challenge Purchase"
  | "Account Reset"
  | "Activation Fee"
  | "Add-on"
  | "Bundle"
  | "Free Retry"
  | "Upgrade Delta";

export type FeeRefundStatus =
  | "not-applicable"
  | "eligible-on-payout"
  | "credited";

export type OrderDateRange = "all" | "24h" | "7d" | "30d";

export type PaymentMethod = "Card" | "Crypto" | "Bank Wire" | "Apple Pay";

export type BrokerPlatform = "MT5" | "DXTrade" | "cTrader";

export type AffiliateCommissionStatus =
  | "none"
  | "pending"
  | "paid"
  | "held"
  | "clawed-back";

export type ThreeDsStatus =
  | "Authenticated"
  | "Frictionless"
  | "Failed"
  | "N/A";

export type ChargebackReasonCode =
  | "10.4 Fraud - Card Absent"
  | "13.1 Services Not Received"
  | "13.3 Not as Described"
  | "13.6 Credit Not Processed"
  | "4837 No Cardholder Auth";

export type ChargebackStage =
  | "open"
  | "evidence-submitted"
  | "won"
  | "lost";

export interface OrderDisputeRecord {
  id: string;
  reasonCode: ChargebackReasonCode;
  stage: ChargebackStage;
  amountUsd: number;
  openedAt: string;
  dueBy: string;
  evidenceSubmittedAt?: string;
  resolvedAt?: string;
  notes: string;
  loginFrozen: boolean;
  actor: string;
}

export interface OrderRefundRecord {
  amountUsd: number;
  partial: boolean;
  reason: string;
  revokedLogin: boolean;
  clawedBackCommission: boolean;
  overrideTradedPolicy: boolean;
  refundedAt: string;
  actor: string;
  method?: "cash" | "store-credit";
  voucherCode?: string;
}

export interface OrderComplianceHold {
  active: boolean;
  reason: string;
  placedBy: string;
  placedAt: string;
  releasedBy?: string;
  releasedAt?: string;
}

export interface OrderSizeChangeRecord {
  fromProduct: string;
  toProduct: string;
  fromAccountSizeUsd: number;
  toAccountSizeUsd: number;
  fromPlatform: BrokerPlatform;
  toPlatform: BrokerPlatform;
  priceDeltaUsd: number;
  reason: string;
  changedAt: string;
  actor: string;
}

export interface OrderAuditEntry {
  id: string;
  orderId: string;
  action:
    | "mark-paid"
    | "provision"
    | "bulk-provision"
    | "credentials-resent"
    | "refund"
    | "cancel"
    | "dispute-open"
    | "dispute-evidence"
    | "dispute-resolve"
    | "recovery-sent"
    | "bulk-recovery"
    | "manual-create"
    | "note"
    | "compliance-hold"
    | "compliance-release"
    | "size-upgrade"
    | "platform-swap"
    | "free-retry"
    | "fee-credit"
    | "store-credit-refund"
    | "duplicate-void"
    | "webhook-replay"
    | "reset-order";
  summary: string;
  actor: string;
  at: string;
}

export type SettlementCurrency = "USD" | "EUR" | "GBP" | "USDC";

export type OrderSignalCode =
  | "unprovisioned-paid"
  | "chargeback-open"
  | "coupon-abuse"
  | "geo-mismatch"
  | "refund-ineligible-traded"
  | "payment-failure"
  | "compliance-hold"
  | "allocation-cap"
  | "duplicate-charge"
  | "sla-breach";

export interface OrderSignal {
  code: OrderSignalCode;
  label: string;
  severity: "high" | "medium" | "low";
  detail: string;
}

/**
 * Backward-compatible OrderRow shape extended with full institutional
 * commercial, risk, provisioning, refund, and chargeback telemetry.
 */
export interface OrderRow {
  id: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  product: string;
  challenge: string;
  orderType: OrderType;
  accountSizeUsd: number;
  platform: BrokerPlatform;
  addons: string[];

  /** Net amount paid (kept as `amount` for backward compatibility). */
  amount: number;
  grossAmount: number;
  discountAmount: number;
  couponCode: string | null;
  pspFeeUsd: number;
  affiliatePartner: string | null;
  affiliateCode: string | null;
  affiliateCommissionUsd: number;
  affiliateCommissionStatus: AffiliateCommissionStatus;
  netMarginUsd: number;
  currency: string;

  /** Payment rail fields (`method` & `paymentMethod` preserved for legacy consumers). */
  method: PaymentMethod;
  paymentMethod: PaymentMethod;
  paymentProvider: string;
  status: OrderStatus;
  txid: string;
  declineReason: string | null;
  createdAt: string;

  /** Fulfillment & trading activity (critical for refund & chargeback policy). */
  provisioned: boolean;
  provisionedLogin: string | null;
  accountId: string | null;
  credentialsSentAt: string | null;
  tradesExecuted: number;
  firstTradeAt: string | null;

  /** Checkout telemetry & fraud/representment evidence. */
  checkoutIp: string;
  billingCountry: string;
  ipCountry: string;
  deviceFingerprint: string;
  threeDsStatus: ThreeDsStatus;
  tosAcceptedAt: string;
  tosVersionHash: string;
  kycVerified: boolean;

  /** Lifecycle overlays. */
  dispute: OrderDisputeRecord | null;
  refund: OrderRefundRecord | null;
  recoverySentAt: string | null;
  isManualOrder: boolean;
  note?: string;

  /** Tax / invoicing. */
  invoiceNumber: string;
  subtotalUsd: number;
  taxRatePct: number;
  taxAmountUsd: number;

  /** Provisioning diagnostics & SLA. */
  provisioningFailureReason: string | null;
  unprovisionedAgeMinutes: number;

  /** Compliance hold & capital allocation cap. */
  complianceHold: OrderComplianceHold | null;
  traderActiveAllocationUsd: number;
  maxAllocationCapUsd: number;

  /** Duplicate purchase detection. */
  duplicateOfOrderId: string | null;

  /** Challenge commercial lifecycle (fee refund on payout, size/platform swaps, retries). */
  feeRefundStatus: FeeRefundStatus;
  feeCreditedAt: string | null;
  feeCreditedAmountUsd: number;
  sizeChangeHistory: OrderSizeChangeRecord[];
  parentOrderId: string | null;

  /** Multi-currency FX settlement & PSP webhook sync telemetry. */
  settlementCurrency: SettlementCurrency;
  settlementAmount: number;
  fxRateToUsd: number;
  webhookLastSyncedAt: string | null;

  signals: OrderSignal[];
  auditTrail: OrderAuditEntry[];
}

export interface OrderOverrideRecord {
  status?: OrderStatus;
  txid?: string;
  provisioned?: boolean;
  provisionedLogin?: string | null;
  credentialsSentAt?: string | null;
  affiliateCommissionStatus?: AffiliateCommissionStatus;
  dispute?: OrderDisputeRecord | null;
  refund?: OrderRefundRecord | null;
  recoverySentAt?: string | null;
  note?: string;
  product?: string;
  accountSizeUsd?: number;
  platform?: BrokerPlatform;
  amount?: number;
  grossAmount?: number;
  complianceHold?: OrderComplianceHold | null;
  feeRefundStatus?: FeeRefundStatus;
  feeCreditedAt?: string | null;
  feeCreditedAmountUsd?: number;
  sizeChangeHistory?: OrderSizeChangeRecord[];
  provisioningFailureReason?: string | null;
  webhookLastSyncedAt?: string | null;
}

export interface ManualOrderSeed {
  id: string;
  tenantId: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  product: string;
  orderType: OrderType;
  accountSizeUsd: number;
  platform: BrokerPlatform;
  addons: string[];
  grossAmount: number;
  discountAmount: number;
  couponCode: string | null;
  method: PaymentMethod;
  txid: string;
  provisioned: boolean;
  provisionedLogin: string | null;
  createdAt: string;
  note: string;
  actor: string;
  affiliatePartner?: string | null;
  affiliateCode?: string | null;
  parentOrderId?: string | null;
}

export interface OrdersOpsSnapshot {
  overrides: Record<string, OrderOverrideRecord>;
  manualOrders: ManualOrderSeed[];
  auditTrail: Record<string, OrderAuditEntry[]>;
}

export const EMPTY_ORDERS_OPS: OrdersOpsSnapshot = {
  overrides: {},
  manualOrders: [],
  auditTrail: {},
};

export interface TraderLike {
  id: string;
  name: string;
  email: string;
  country?: string;
  kycStatus?: string;
}

export interface ChallengeCatalogItem {
  product: string;
  orderType: OrderType;
  accountSizeUsd: number;
  listPrice: number;
  platform: BrokerPlatform;
}

export const CHALLENGE_CATALOG: readonly ChallengeCatalogItem[] = [
  {
    product: "100K 2-Step Standard",
    orderType: "Challenge Purchase",
    accountSizeUsd: 100000,
    listPrice: 549,
    platform: "MT5",
  },
  {
    product: "50K 2-Step Standard",
    orderType: "Challenge Purchase",
    accountSizeUsd: 50000,
    listPrice: 299,
    platform: "MT5",
  },
  {
    product: "200K Pro Evaluation",
    orderType: "Challenge Purchase",
    accountSizeUsd: 200000,
    listPrice: 999,
    platform: "DXTrade",
  },
  {
    product: "25K 1-Step Express",
    orderType: "Challenge Purchase",
    accountSizeUsd: 25000,
    listPrice: 199,
    platform: "cTrader",
  },
  {
    product: "10K Starter Challenge",
    orderType: "Challenge Purchase",
    accountSizeUsd: 10000,
    listPrice: 99,
    platform: "MT5",
  },
  {
    product: "50K Instant Funded",
    orderType: "Challenge Purchase",
    accountSizeUsd: 50000,
    listPrice: 449,
    platform: "DXTrade",
  },
  {
    product: "100K Phase-1 Reset",
    orderType: "Account Reset",
    accountSizeUsd: 100000,
    listPrice: 389,
    platform: "MT5",
  },
  {
    product: "Funded Activation Fee",
    orderType: "Activation Fee",
    accountSizeUsd: 100000,
    listPrice: 149,
    platform: "MT5",
  },
  {
    product: "90/10 Split + Weekly Payout",
    orderType: "Add-on",
    accountSizeUsd: 100000,
    listPrice: 89,
    platform: "MT5",
  },
  {
    product: "100K + 50K Trader Bundle",
    orderType: "Bundle",
    accountSizeUsd: 150000,
    listPrice: 749,
    platform: "cTrader",
  },
];

export const PAYMENT_PROVIDERS: Record<PaymentMethod, string> = {
  Card: "Stripe",
  Crypto: "Confirmo USDC",
  "Bank Wire": "Wise Business",
  "Apple Pay": "Checkout.com",
};

const METHODS: PaymentMethod[] = ["Card", "Crypto", "Bank Wire", "Apple Pay"];

const COUPON_CATALOG: Array<{ code: string; pct: number }> = [
  { code: "PROP15", pct: 0.15 },
  { code: "SUMMER20", pct: 0.2 },
  { code: "VIP25", pct: 0.25 },
  { code: "FLASH35", pct: 0.35 },
  { code: "RESET10", pct: 0.1 },
];

const AFFILIATES: Array<{ partner: string; code: string; rate: number }> = [
  { partner: "ApexFX Media", code: "APEXFX", rate: 0.15 },
  { partner: "Nordic Pip Desk", code: "NORDIC10", rate: 0.12 },
  { partner: "QuantFlow YouTube", code: "QFLOW", rate: 0.18 },
  { partner: "LatAm Funded Hub", code: "LATAMPRO", rate: 0.15 },
  { partner: "GoldScalp Discord", code: "SCALP20", rate: 0.1 },
];

const ADDON_POOL = [
  "90/10 Profit Split",
  "Bi-Weekly Payout",
  "News Trading Pass",
  "No Minimum Days",
];

const DECLINE_REASONS = [
  "3DS challenge abandoned by cardholder",
  "Insufficient funds (issuer code 51)",
  "Do not honor — cross-border card rule",
  "Velocity filter: 3 card attempts in 10m",
];

const DISPUTE_REASONS: ChargebackReasonCode[] = [
  "10.4 Fraud - Card Absent",
  "13.1 Services Not Received",
  "13.3 Not as Described",
];

const COUNTRIES = ["US", "GB", "DE", "AE", "SG", "CA", "NL", "AU", "FR", "PL"];

/** Stable deterministic hash identical to platform mock-data `hashStr`. */
export function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Computes institutional PSP processing fee based on payment rail.
 * - Card / Apple Pay: 2.9% + $0.30
 * - Crypto (Confirmo): 0.8%
 * - Bank Wire (Wise): flat $12
 */
export function computePspFee(method: PaymentMethod, netAmount: number): number {
  if (netAmount <= 0) return 0;
  if (method === "Card" || method === "Apple Pay") {
    return Number((netAmount * 0.029 + 0.3).toFixed(2));
  }
  if (method === "Crypto") {
    return Number((netAmount * 0.008).toFixed(2));
  }
  return Math.min(netAmount, 12);
}

export const MAX_TRADER_ALLOCATION_CAP_USD = 400_000;

const VAT_RATES_BY_COUNTRY: Record<string, number> = {
  GB: 20,
  DE: 19,
  FR: 20,
  ES: 21,
  IT: 22,
  NL: 21,
  IE: 23,
  PL: 23,
  AE: 5,
  AU: 10,
};

/** Returns the applicable indirect tax / VAT percentage for a billing country. */
export function getVatRateForCountry(country: string): number {
  return VAT_RATES_BY_COUNTRY[country.trim().toUpperCase()] ?? 0;
}

const EUROZONE_COUNTRIES = new Set(["DE", "FR", "ES", "IT", "NL", "IE"]);

/** Computes native checkout settlement currency, amount, and FX rate to USD. */
export function computeSettlementFx(
  amountUsd: number,
  method: PaymentMethod,
  billingCountry: string,
): {
  settlementCurrency: SettlementCurrency;
  settlementAmount: number;
  fxRateToUsd: number;
} {
  const cc = billingCountry.trim().toUpperCase();
  if (method === "Crypto") {
    return {
      settlementCurrency: "USDC",
      settlementAmount: Number(amountUsd.toFixed(2)),
      fxRateToUsd: 1.0,
    };
  }
  if (cc === "GB" && method !== "Bank Wire") {
    const fxRateToUsd = 1.27;
    return {
      settlementCurrency: "GBP",
      settlementAmount: Number((amountUsd / fxRateToUsd).toFixed(2)),
      fxRateToUsd,
    };
  }
  if (EUROZONE_COUNTRIES.has(cc)) {
    const fxRateToUsd = 1.08;
    return {
      settlementCurrency: "EUR",
      settlementAmount: Number((amountUsd / fxRateToUsd).toFixed(2)),
      fxRateToUsd,
    };
  }
  return {
    settlementCurrency: "USD",
    settlementAmount: Number(amountUsd.toFixed(2)),
    fxRateToUsd: 1.0,
  };
}

/** Extracts tax-inclusive subtotal and VAT amount so net paid `amount` stays invariant. */
export function computeTaxBreakdown(
  netPaidAmount: number,
  billingCountry: string,
): { subtotalUsd: number; taxRatePct: number; taxAmountUsd: number } {
  const taxRatePct = getVatRateForCountry(billingCountry);
  if (netPaidAmount <= 0 || taxRatePct <= 0) {
    return {
      subtotalUsd: Number(netPaidAmount.toFixed(2)),
      taxRatePct,
      taxAmountUsd: 0,
    };
  }
  const subtotalUsd = Number((netPaidAmount / (1 + taxRatePct / 100)).toFixed(2));
  const taxAmountUsd = Number((netPaidAmount - subtotalUsd).toFixed(2));
  return { subtotalUsd, taxRatePct, taxAmountUsd };
}

export function computeNetMargin(
  netAmount: number,
  pspFeeUsd: number,
  affiliateCommissionUsd: number,
  affiliateCommissionStatus: AffiliateCommissionStatus,
  status: OrderStatus,
  refundAmountUsd = 0,
  refundMethod: "cash" | "store-credit" = "cash",
): number {
  if (status === "failed" || status === "cancelled") return 0;
  const effectiveAffiliate =
    affiliateCommissionStatus === "clawed-back" || affiliateCommissionStatus === "none"
      ? 0
      : affiliateCommissionUsd;
  const effectiveRefundOutflow =
    status === "refunded" && refundMethod === "store-credit" ? 0 : refundAmountUsd;
  const effectiveGross = Math.max(0, netAmount - effectiveRefundOutflow);
  return Number((effectiveGross - pspFeeUsd - effectiveAffiliate).toFixed(2));
}

/**
 * Evaluates operational, fraud, chargeback, and refund-policy signals for an order.
 */
export function computeOrderSignals(
  order: Omit<OrderRow, "signals">,
  couponFrequencyByTraderIp: Map<string, number>,
): OrderSignal[] {
  const signals: OrderSignal[] = [];

  if (order.complianceHold?.active) {
    signals.push({
      code: "compliance-hold",
      label: "Compliance Hold",
      severity: "high",
      detail: order.complianceHold.reason,
    });
  }

  if (order.status === "paid" && !order.provisioned) {
    signals.push({
      code: "unprovisioned-paid",
      label: "Provisioning Pending",
      severity: "high",
      detail:
        order.provisioningFailureReason ??
        "Payment settled but no MT5/DXTrade/cTrader login has been assigned yet.",
    });

    if (order.unprovisionedAgeMinutes > 15) {
      signals.push({
        code: "sla-breach",
        label: `SLA Breach (${order.unprovisionedAgeMinutes}m)`,
        severity: "high",
        detail: `Paid challenge unprovisioned for ${order.unprovisionedAgeMinutes} minutes (exceeds 15m auto-provisioning SLA).`,
      });
    }
  }

  if (order.duplicateOfOrderId && order.status === "paid") {
    signals.push({
      code: "duplicate-charge",
      label: "Possible Duplicate Charge",
      severity: "high",
      detail: `Matches ${order.duplicateOfOrderId} for the same trader and SKU within 10 minutes.`,
    });
  }

  if (
    order.status === "paid" &&
    order.traderActiveAllocationUsd > order.maxAllocationCapUsd
  ) {
    signals.push({
      code: "allocation-cap",
      label: "Allocation Cap Exceeded",
      severity: "medium",
      detail: `Trader active allocation ($${order.traderActiveAllocationUsd.toLocaleString()}) exceeds firm cap ($${order.maxAllocationCapUsd.toLocaleString()}).`,
    });
  }

  if (
    order.status === "disputed" &&
    (!order.dispute || order.dispute.stage === "open")
  ) {
    signals.push({
      code: "chargeback-open",
      label: "Open Chargeback",
      severity: "high",
      detail: order.dispute
        ? `${order.dispute.reasonCode} — evidence due before ${new Date(order.dispute.dueBy).toLocaleDateString()}.`
        : "Active acquirer dispute requiring representment evidence package.",
    });
  }

  const discountPct =
    order.grossAmount > 0 ? order.discountAmount / order.grossAmount : 0;
  const couponKey = order.couponCode ? `${order.checkoutIp}:${order.couponCode}` : "";
  const duplicateCouponCount = couponKey
    ? couponFrequencyByTraderIp.get(couponKey) ?? 0
    : 0;
  if (order.couponCode && (discountPct >= 0.3 || duplicateCouponCount > 1)) {
    signals.push({
      code: "coupon-abuse",
      label: "Coupon Stacking / Abuse",
      severity: "medium",
      detail:
        duplicateCouponCount > 1
          ? `Code ${order.couponCode} reused ${duplicateCouponCount}× from IP ${order.checkoutIp}.`
          : `Promo ${order.couponCode} exceeded 30% discount guardrail (${Math.round(discountPct * 100)}% off).`,
    });
  }

  if (
    order.method === "Card" &&
    order.billingCountry !== order.ipCountry
  ) {
    signals.push({
      code: "geo-mismatch",
      label: "Billing / IP Geo Mismatch",
      severity: "medium",
      detail: `Card billed in ${order.billingCountry} while checkout IP resolved to ${order.ipCountry}.`,
    });
  }

  if (
    order.status === "paid" &&
    order.provisioned &&
    order.tradesExecuted > 0 &&
    (order.dispute !== null || order.note?.toLowerCase().includes("refund"))
  ) {
    signals.push({
      code: "refund-ineligible-traded",
      label: "Trades Executed (No-Refund Policy)",
      severity: "medium",
      detail: `${order.tradesExecuted} trades executed on ${order.provisionedLogin ?? "account"} — ineligible for standard refund.`,
    });
  }

  if (order.status === "failed") {
    signals.push({
      code: "payment-failure",
      label: order.recoverySentAt ? "Recovery Sent" : "Declined — Dunning Ready",
      severity: order.recoverySentAt ? "low" : "medium",
      detail:
        order.declineReason ?? "PSP declined checkout; send one-click recovery link.",
    });
  }

  return signals;
}

/**
 * Generates deterministic, realistic tenant-scoped prop-firm orders linked to
 * real tenant traders, then merges any persisted operator overrides, manual
 * orders, and per-order audit trails.
 */
export function buildEnrichedOrders(
  tenantId: string,
  traders: readonly TraderLike[],
  ops: OrdersOpsSnapshot = EMPTY_ORDERS_OPS,
  nowMs = Date.now(),
): OrderRow[] {
  const safeTraders: readonly TraderLike[] =
    traders.length > 0
      ? traders
      : [
          {
            id: "trd-fallback-1",
            name: "Alex Morgan",
            email: "alex.morgan@trader.io",
            country: "GB",
            kycStatus: "approved",
          },
        ];

  const baseCount = 42;
  const rawOrders: Array<Omit<OrderRow, "signals">> = [];

  // Deterministic status distribution representing a realistic prop firm order book:
  // ~62% paid (with a handful stuck unprovisioned), ~12% pending, ~7% disputed,
  // ~10% failed, ~5% refunded, ~4% cancelled.
  const statusPool: OrderStatus[] = [
    "paid",
    "paid",
    "paid",
    "paid",
    "paid",
    "paid",
    "pending",
    "paid",
    "disputed",
    "paid",
    "failed",
    "paid",
    "refunded",
    "paid",
    "pending",
    "paid",
    "cancelled",
    "paid",
    "failed",
    "paid",
  ];

  for (let i = 0; i < baseCount; i++) {
    // Seed a deterministic duplicate-charge pair on indices 2 and 3 (both paid & provisioned)
    const isDuplicateSeed = i === 3;
    const seed = deterministicHash(`${tenantId}:order-v2:${isDuplicateSeed ? 2 : i}`);
    const trader = safeTraders[(isDuplicateSeed ? 2 : i) % safeTraders.length]!;
    const catalog = CHALLENGE_CATALOG[seed % CHALLENGE_CATALOG.length]!;
    const method = METHODS[(seed >> 2) % METHODS.length]!;
    const baseStatus = statusPool[i % statusPool.length]!;

    // Include add-ons on ~35% of challenge purchases
    const addons: string[] = [];
    if (catalog.orderType === "Challenge Purchase" && seed % 3 === 0) {
      addons.push(ADDON_POOL[seed % ADDON_POOL.length]!);
      if (seed % 6 === 0) {
        addons.push(ADDON_POOL[(seed + 1) % ADDON_POOL.length]!);
      }
    }
    const addonsPrice = addons.length * 45;
    const baseGrossAmount = catalog.listPrice + addonsPrice;

    // Apply coupon on ~45% of orders; create intentional coupon-abuse pattern on i=4 & i=14
    const hasCoupon = i === 4 || i === 14 || seed % 11 < 5;
    const coupon =
      i === 4 || i === 14
        ? COUPON_CATALOG[3]! // FLASH35 (35% off)
        : hasCoupon
          ? COUPON_CATALOG[(seed >> 3) % COUPON_CATALOG.length]!
          : null;
    const discountAmount = coupon ? Math.round(baseGrossAmount * coupon.pct) : 0;
    const baseNetAmount = Math.max(0, baseGrossAmount - discountAmount);

    // Affiliate attribution on ~50% of orders
    const affiliate =
      seed % 2 === 0 ? AFFILIATES[(seed >> 4) % AFFILIATES.length]! : null;
    const affiliateCommissionUsd = affiliate
      ? Number((baseNetAmount * affiliate.rate).toFixed(2))
      : 0;

    // Order timestamps spaced cleanly over the past 24 days; i=3 lands 6m after i=2
    const ageHours = 1 + i * 13 + (seed % 7);
    const createdDate = isDuplicateSeed
      ? new Date(
          nowMs -
            (1 + 2 * 13 + (seed % 7)) * 3_600_000 +
            6 * 60_000,
        )
      : new Date(nowMs - ageHours * 3_600_000);
    const createdAt = createdDate.toISOString();

    const id = `ORD-${10420 + i}`;
    const invoiceNumber = `INV-2026-${10420 + i}`;
    const baseProvisioned =
      baseStatus === "paid"
        ? i !== 1 && i !== 7 && i !== 19 // 3 intentionally stuck paid-unprovisioned orders!
        : baseStatus === "disputed" || baseStatus === "refunded";

    const loginNumber = 740100 + ((seed % 8900) + i * 17);
    const baseLogin = baseProvisioned
      ? `${catalog.platform}-${loginNumber}`
      : null;

    const tradesExecuted =
      baseStatus === "disputed"
        ? 8 + (seed % 24) // Friendly fraud: trader placed trades before opening dispute!
        : baseStatus === "paid" && baseProvisioned
          ? i % 5 === 0
            ? 0
            : 3 + (seed % 32)
          : baseStatus === "refunded"
            ? 0
            : 0;

    const firstTradeAt =
      tradesExecuted > 0
        ? new Date(createdDate.getTime() + 42 * 60_000).toISOString()
        : null;

    const billingCountry =
      trader.country && trader.country.length === 2
        ? trader.country.toUpperCase()
        : COUNTRIES[seed % COUNTRIES.length]!;
    // Trigger geo-mismatch on a realistic subset of card orders
    const ipCountry =
      method === "Card" && (i === 2 || i === 8 || i === 22)
        ? COUNTRIES[(seed + 3) % COUNTRIES.length]!
        : billingCountry;

    const checkoutIp =
      i === 4 || i === 14
        ? "185.220.101.42"
        : `${45 + (seed % 160)}.${12 + ((seed >> 3) % 210)}.${8 + ((seed >> 6) % 230)}.${15 + ((seed >> 9) % 220)}`;

    const threeDsStatus: ThreeDsStatus =
      method === "Card" || method === "Apple Pay"
        ? baseStatus === "failed"
          ? "Failed"
          : seed % 3 === 0
            ? "Frictionless"
            : "Authenticated"
        : "N/A";

    const baseAffiliateStatus: AffiliateCommissionStatus = !affiliate
      ? "none"
      : baseStatus === "disputed"
        ? "held"
        : baseStatus === "refunded"
          ? "clawed-back"
          : baseStatus === "paid"
            ? ageHours > 168
              ? "paid"
              : "pending"
            : "none";

    const baseDispute: OrderDisputeRecord | null =
      baseStatus === "disputed"
        ? {
            id: `CB-${8800 + i}`,
            reasonCode: DISPUTE_REASONS[i % DISPUTE_REASONS.length]!,
            stage: i === 28 ? "evidence-submitted" : "open",
            amountUsd: baseNetAmount,
            openedAt: new Date(createdDate.getTime() + 36 * 3_600_000).toISOString(),
            dueBy: new Date(nowMs + (4 + (i % 5)) * 86_400_000).toISOString(),
            evidenceSubmittedAt:
              i === 28 ? new Date(nowMs - 14 * 3_600_000).toISOString() : undefined,
            notes:
              "Cardholder disputed challenge fee after drawdown breach. Broker logs confirm active trading activity.",
            loginFrozen: true,
            actor: "Risk & Billing Automation",
          }
        : null;

    const baseRefund: OrderRefundRecord | null =
      baseStatus === "refunded"
        ? {
            amountUsd: baseNetAmount,
            partial: false,
            reason: "Within 14-day window with 0 trades executed — full refund approved.",
            revokedLogin: true,
            clawedBackCommission: Boolean(affiliate),
            overrideTradedPolicy: false,
            refundedAt: new Date(createdDate.getTime() + 18 * 3_600_000).toISOString(),
            actor: "Finance Desk",
            method: "cash",
          }
        : null;

    const baseTxid =
      baseStatus === "failed"
        ? `pi_decl_${(seed % 999999).toString(16).padStart(6, "0")}`
        : `tx_${((seed + (isDuplicateSeed ? 7 : 0)) % 99999999).toString(16).padStart(8, "0")}`;

    const baseProvisioningFailureReason: string | null =
      i === 1
        ? "MT5 Manager group quota exhausted — retry after group rollover."
        : i === 7
          ? "PSP webhook delivery delayed — bridge auto-provision skipped."
          : i === 19
            ? "Compliance hold: large evaluation requires KYC verification before credential release."
            : null;

    const baseComplianceHold: OrderComplianceHold | null =
      i === 19
        ? {
            active: true,
            reason: "Large evaluation held pending secondary KYC & source-of-funds review.",
            placedBy: "Compliance Gate",
            placedAt: new Date(createdDate.getTime() + 120_000).toISOString(),
          }
        : null;

    // Merge persisted overrides if present
    const ov = ops.overrides[id];
    const effectiveProduct = ov?.product ?? catalog.product;
    const effectiveAccountSizeUsd = ov?.accountSizeUsd ?? catalog.accountSizeUsd;
    const effectivePlatform = ov?.platform ?? catalog.platform;
    const effectiveGrossAmount = ov?.grossAmount ?? baseGrossAmount;
    const effectiveNetAmount = ov?.amount ?? baseNetAmount;
    const effectiveStatus = ov?.status ?? baseStatus;
    const effectiveProvisioned = ov?.provisioned ?? baseProvisioned;
    const effectiveLogin =
      ov?.provisionedLogin !== undefined
        ? ov.provisionedLogin
        : effectiveProvisioned && !baseLogin
          ? `${effectivePlatform}-${loginNumber}`
          : baseLogin;
    const effectiveTxid = ov?.txid ?? baseTxid;
    const effectiveDispute =
      ov?.dispute !== undefined ? ov.dispute : baseDispute;
    const effectiveRefund = ov?.refund !== undefined ? ov.refund : baseRefund;
    const effectiveAffiliateStatus =
      ov?.affiliateCommissionStatus ?? baseAffiliateStatus;
    const effectiveCredentialsSentAt =
      ov?.credentialsSentAt !== undefined
        ? ov.credentialsSentAt
        : effectiveProvisioned
          ? new Date(createdDate.getTime() + 90_000).toISOString()
          : null;
    const effectiveRecoverySentAt =
      ov?.recoverySentAt !== undefined ? ov.recoverySentAt : null;
    const effectiveComplianceHold =
      ov?.complianceHold !== undefined
        ? ov.complianceHold
        : baseComplianceHold;
    const effectiveFailureReason =
      effectiveProvisioned
        ? null
        : ov?.provisioningFailureReason !== undefined
          ? ov.provisioningFailureReason
          : baseProvisioningFailureReason;
    const unprovisionedAgeMinutes =
      effectiveStatus === "paid" && !effectiveProvisioned
        ? Math.max(0, Math.round((nowMs - createdDate.getTime()) / 60_000))
        : 0;

    const tax = computeTaxBreakdown(effectiveNetAmount, billingCountry);
    const fx = computeSettlementFx(effectiveNetAmount, method, billingCountry);

    const pspFeeUsd =
      effectiveStatus === "failed" || effectiveStatus === "cancelled"
        ? 0
        : computePspFee(method, effectiveNetAmount);

    const netMarginUsd = computeNetMargin(
      effectiveNetAmount,
      pspFeeUsd,
      affiliateCommissionUsd,
      effectiveAffiliateStatus,
      effectiveStatus,
      effectiveRefund?.amountUsd ?? 0,
      effectiveRefund?.method ?? "cash",
    );

    const baseFeeRefundStatus: FeeRefundStatus =
      effectiveStatus === "paid" &&
      catalog.orderType === "Challenge Purchase" &&
      tradesExecuted > 0
        ? "eligible-on-payout"
        : "not-applicable";
    const effectiveFeeRefundStatus = ov?.feeRefundStatus ?? baseFeeRefundStatus;
    const effectiveFeeCreditedAt = ov?.feeCreditedAt ?? null;
    const effectiveFeeCreditedAmountUsd = ov?.feeCreditedAmountUsd ?? 0;

    const baseAudit: OrderAuditEntry[] = [
      {
        id: `${id}-seed-1`,
        orderId: id,
        action: "mark-paid",
        summary:
          baseStatus === "failed"
            ? `Checkout attempted via ${PAYMENT_PROVIDERS[method]} — declined (${DECLINE_REASONS[seed % DECLINE_REASONS.length]}).`
            : `Checkout initiated via ${PAYMENT_PROVIDERS[method]} (${effectiveTxid}).`,
        actor: "Checkout Gateway",
        at: createdAt,
      },
    ];
    if (baseProvisioned && baseLogin) {
      baseAudit.unshift({
        id: `${id}-seed-2`,
        orderId: id,
        action: "provision",
        summary: `Auto-provisioned ${baseLogin} and dispatched broker credentials.`,
        actor: "Bridge Provisioner",
        at: new Date(createdDate.getTime() + 90_000).toISOString(),
      });
    }
    if (baseComplianceHold?.active) {
      baseAudit.unshift({
        id: `${id}-seed-hold`,
        orderId: id,
        action: "compliance-hold",
        summary: baseComplianceHold.reason,
        actor: baseComplianceHold.placedBy,
        at: baseComplianceHold.placedAt,
      });
    }

    const mergedAudit = [...(ops.auditTrail[id] ?? []), ...baseAudit];

    rawOrders.push({
      id,
      traderId: trader.id,
      traderName: trader.name,
      traderEmail: trader.email,
      product: effectiveProduct,
      challenge: effectiveProduct,
      orderType: catalog.orderType,
      accountSizeUsd: effectiveAccountSizeUsd,
      platform: effectivePlatform,
      addons,
      amount: effectiveNetAmount,
      grossAmount: effectiveGrossAmount,
      discountAmount,
      couponCode: coupon?.code ?? null,
      pspFeeUsd,
      affiliatePartner: affiliate?.partner ?? null,
      affiliateCode: affiliate?.code ?? null,
      affiliateCommissionUsd,
      affiliateCommissionStatus: effectiveAffiliateStatus,
      netMarginUsd,
      currency: "USD",
      method,
      paymentMethod: method,
      paymentProvider: PAYMENT_PROVIDERS[method],
      status: effectiveStatus,
      txid: effectiveTxid,
      declineReason:
        effectiveStatus === "failed"
          ? DECLINE_REASONS[seed % DECLINE_REASONS.length]!
          : null,
      createdAt,
      provisioned: effectiveProvisioned,
      provisionedLogin: effectiveLogin,
      accountId: effectiveProvisioned ? `acc-${tenantId}-${i + 1}` : null,
      credentialsSentAt: effectiveCredentialsSentAt,
      tradesExecuted,
      firstTradeAt,
      checkoutIp,
      billingCountry,
      ipCountry,
      deviceFingerprint: `fp_${deterministicHash(`${trader.id}:${i}`).toString(16).slice(0, 10)}`,
      threeDsStatus,
      tosAcceptedAt: new Date(createdDate.getTime() - 25_000).toISOString(),
      tosVersionHash: `sha256:tos-2026.2-${(seed % 9999).toString(16).padStart(4, "0")}`,
      kycVerified: trader.kycStatus === "approved" || seed % 4 !== 0,
      dispute: effectiveDispute,
      refund: effectiveRefund,
      recoverySentAt: effectiveRecoverySentAt,
      isManualOrder: false,
      note: ov?.note,
      invoiceNumber,
      subtotalUsd: tax.subtotalUsd,
      taxRatePct: tax.taxRatePct,
      taxAmountUsd: tax.taxAmountUsd,
      provisioningFailureReason: effectiveFailureReason,
      unprovisionedAgeMinutes,
      complianceHold: effectiveComplianceHold,
      traderActiveAllocationUsd: 0,
      maxAllocationCapUsd: MAX_TRADER_ALLOCATION_CAP_USD,
      duplicateOfOrderId: isDuplicateSeed ? `ORD-${10420 + 2}` : null,
      feeRefundStatus: effectiveFeeRefundStatus,
      feeCreditedAt: effectiveFeeCreditedAt,
      feeCreditedAmountUsd: effectiveFeeCreditedAmountUsd,
      sizeChangeHistory: ov?.sizeChangeHistory ?? [],
      parentOrderId: null,
      settlementCurrency: fx.settlementCurrency,
      settlementAmount: fx.settlementAmount,
      fxRateToUsd: fx.fxRateToUsd,
      webhookLastSyncedAt:
        ov?.webhookLastSyncedAt !== undefined
          ? ov.webhookLastSyncedAt
          : effectiveStatus === "paid" && effectiveProvisioned
            ? new Date(createdDate.getTime() + 18_000).toISOString()
            : null,
      auditTrail: mergedAudit,
    });
  }

  // Prepend tenant-scoped manual orders created by operators
  const manualForTenant = ops.manualOrders.filter((m) => m.tenantId === tenantId);
  for (const m of manualForTenant) {
    const ov = ops.overrides[m.id];
    const effectiveGrossAmount = ov?.grossAmount ?? m.grossAmount;
    const netAmount = ov?.amount ?? Math.max(0, effectiveGrossAmount - m.discountAmount);
    const effectiveStatus: OrderStatus = ov?.status ?? "paid";
    const effectiveProvisioned = ov?.provisioned ?? m.provisioned;
    const effectivePlatform = ov?.platform ?? m.platform;
    const effectiveProduct = ov?.product ?? m.product;
    const effectiveAccountSizeUsd = ov?.accountSizeUsd ?? m.accountSizeUsd;
    const effectiveLogin =
      ov?.provisionedLogin !== undefined
        ? ov.provisionedLogin
        : m.provisionedLogin;
    const pspFeeUsd =
      effectiveStatus === "failed" || effectiveStatus === "cancelled"
        ? 0
        : computePspFee(m.method, netAmount);
    const effectiveRefund = ov?.refund ?? null;
    const effectiveDispute = ov?.dispute ?? null;
    const effectiveComplianceHold = ov?.complianceHold ?? null;
    const netMarginUsd = computeNetMargin(
      netAmount,
      pspFeeUsd,
      0,
      "none",
      effectiveStatus,
      effectiveRefund?.amountUsd ?? 0,
      effectiveRefund?.method ?? "cash",
    );
    const tax = computeTaxBreakdown(netAmount, "US");
    const invoiceNumber = `INV-2026-M${m.id.replace(/[^0-9]/g, "").slice(-4) || "0001"}`;

    const baseAudit: OrderAuditEntry[] = [
      {
        id: `${m.id}-manual-init`,
        orderId: m.id,
        action: "manual-create",
        summary: `Manual ${m.orderType} created (${m.method}, ${m.txid}) — ${m.note}`,
        actor: m.actor,
        at: m.createdAt,
      },
    ];

    rawOrders.unshift({
      id: m.id,
      traderId: m.traderId,
      traderName: m.traderName,
      traderEmail: m.traderEmail,
      product: effectiveProduct,
      challenge: effectiveProduct,
      orderType: m.orderType,
      accountSizeUsd: effectiveAccountSizeUsd,
      platform: effectivePlatform,
      addons: m.addons,
      amount: netAmount,
      grossAmount: effectiveGrossAmount,
      discountAmount: m.discountAmount,
      couponCode: m.couponCode,
      pspFeeUsd,
      affiliatePartner: m.affiliatePartner ?? null,
      affiliateCode: m.affiliateCode ?? null,
      affiliateCommissionUsd: 0,
      affiliateCommissionStatus: ov?.affiliateCommissionStatus ?? "none",
      netMarginUsd,
      currency: "USD",
      method: m.method,
      paymentMethod: m.method,
      paymentProvider: PAYMENT_PROVIDERS[m.method],
      status: effectiveStatus,
      txid: ov?.txid ?? m.txid,
      declineReason: null,
      createdAt: m.createdAt,
      provisioned: effectiveProvisioned,
      provisionedLogin: effectiveLogin,
      accountId: effectiveProvisioned ? `acc-man-${m.id}` : null,
      credentialsSentAt:
        ov?.credentialsSentAt !== undefined
          ? ov.credentialsSentAt
          : effectiveProvisioned
            ? m.createdAt
            : null,
      tradesExecuted: 0,
      firstTradeAt: null,
      checkoutIp: "10.24.0.1",
      billingCountry: "US",
      ipCountry: "US",
      deviceFingerprint: "fp_admin_desk",
      threeDsStatus: "N/A",
      tosAcceptedAt: m.createdAt,
      tosVersionHash: "sha256:tos-2026.2-admin",
      kycVerified: true,
      dispute: effectiveDispute,
      refund: effectiveRefund,
      recoverySentAt: ov?.recoverySentAt ?? null,
      isManualOrder: true,
      note: ov?.note ?? m.note,
      invoiceNumber,
      subtotalUsd: tax.subtotalUsd,
      taxRatePct: tax.taxRatePct,
      taxAmountUsd: tax.taxAmountUsd,
      provisioningFailureReason: effectiveProvisioned
        ? null
        : ov?.provisioningFailureReason ?? null,
      unprovisionedAgeMinutes:
        effectiveStatus === "paid" && !effectiveProvisioned
          ? Math.max(0, Math.round((nowMs - Date.parse(m.createdAt)) / 60_000))
          : 0,
      complianceHold: effectiveComplianceHold,
      traderActiveAllocationUsd: 0,
      maxAllocationCapUsd: MAX_TRADER_ALLOCATION_CAP_USD,
      duplicateOfOrderId: null,
      feeRefundStatus: ov?.feeRefundStatus ?? "not-applicable",
      feeCreditedAt: ov?.feeCreditedAt ?? null,
      feeCreditedAmountUsd: ov?.feeCreditedAmountUsd ?? 0,
      sizeChangeHistory: ov?.sizeChangeHistory ?? [],
      parentOrderId: m.parentOrderId ?? null,
      ...computeSettlementFx(netAmount, m.method, "US"),
      webhookLastSyncedAt: ov?.webhookLastSyncedAt ?? null,
      auditTrail: [...(ops.auditTrail[m.id] ?? []), ...baseAudit],
    });
  }

  // Compute cumulative active capital allocation per trader across paid orders
  const allocationByTrader = new Map<string, number>();
  for (const r of rawOrders) {
    if (
      r.status === "paid" &&
      (r.orderType === "Challenge Purchase" ||
        r.orderType === "Bundle" ||
        r.orderType === "Free Retry")
    ) {
      allocationByTrader.set(
        r.traderId,
        (allocationByTrader.get(r.traderId) ?? 0) + r.accountSizeUsd,
      );
    }
  }
  for (const r of rawOrders) {
    r.traderActiveAllocationUsd = allocationByTrader.get(r.traderId) ?? 0;
  }

  // Count IP+coupon frequencies across the order book for abuse detection
  const couponFreq = new Map<string, number>();
  for (const r of rawOrders) {
    if (r.couponCode) {
      const key = `${r.checkoutIp}:${r.couponCode}`;
      couponFreq.set(key, (couponFreq.get(key) ?? 0) + 1);
    }
  }

  return rawOrders.map((r) => ({
    ...r,
    signals: computeOrderSignals(r, couponFreq),
  }));
}

export interface OrdersDeskMetrics {
  totalOrders: number;
  paidCount: number;
  pendingCount: number;
  unprovisionedPaidCount: number;
  disputedCount: number;
  openDisputesCount: number;
  failedCount: number;
  refundedCount: number;
  cancelledCount: number;
  riskFlaggedCount: number;
  grossRevenueUsd: number;
  discountTotalUsd: number;
  netPaidRevenueUsd: number;
  pspFeesUsd: number;
  affiliateCommissionsUsd: number;
  clawedBackCommissionsUsd: number;
  netMarginUsd: number;
  netMarginPct: number;
  avgOrderValueUsd: number;
  refundedVolumeUsd: number;
  disputedVolumeUsd: number;
  /** Chargeback ratio = disputed orders / (paid + disputed + refunded card/all settled orders) * 100. Acquirer redline is 1.0%. */
  chargebackRatioPct: number;
  recoveryLinksSentCount: number;
  complianceHoldCount: number;
  slaBreachCount: number;
  duplicateChargeCount: number;
  totalTaxCollectedUsd: number;
  storeCreditRefundedUsd: number;
  feeCreditsIssuedUsd: number;
  eligibleFeeCreditsCount: number;
}

export function computeOrdersDeskMetrics(
  orders: readonly OrderRow[],
): OrdersDeskMetrics {
  let paidCount = 0;
  let pendingCount = 0;
  let unprovisionedPaidCount = 0;
  let disputedCount = 0;
  let openDisputesCount = 0;
  let failedCount = 0;
  let refundedCount = 0;
  let cancelledCount = 0;
  let riskFlaggedCount = 0;

  let grossRevenueUsd = 0;
  let discountTotalUsd = 0;
  let netPaidRevenueUsd = 0;
  let pspFeesUsd = 0;
  let affiliateCommissionsUsd = 0;
  let clawedBackCommissionsUsd = 0;
  let netMarginUsd = 0;
  let refundedVolumeUsd = 0;
  let disputedVolumeUsd = 0;
  let recoveryLinksSentCount = 0;
  let complianceHoldCount = 0;
  let slaBreachCount = 0;
  let duplicateChargeCount = 0;
  let totalTaxCollectedUsd = 0;
  let storeCreditRefundedUsd = 0;
  let feeCreditsIssuedUsd = 0;
  let eligibleFeeCreditsCount = 0;

  for (const o of orders) {
    if (o.signals.length > 0) riskFlaggedCount += 1;
    if (o.recoverySentAt) recoveryLinksSentCount += 1;
    if (o.complianceHold?.active) complianceHoldCount += 1;
    if (o.duplicateOfOrderId && o.status === "paid") duplicateChargeCount += 1;
    if (o.status === "paid" && !o.provisioned && o.unprovisionedAgeMinutes > 15) {
      slaBreachCount += 1;
    }
    if (o.feeRefundStatus === "credited") {
      feeCreditsIssuedUsd += o.feeCreditedAmountUsd;
    } else if (o.feeRefundStatus === "eligible-on-payout") {
      eligibleFeeCreditsCount += 1;
    }
    if (o.affiliateCommissionStatus === "clawed-back") {
      clawedBackCommissionsUsd += o.affiliateCommissionUsd;
    }

    if (o.status === "paid") {
      paidCount += 1;
      grossRevenueUsd += o.grossAmount;
      discountTotalUsd += o.discountAmount;
      netPaidRevenueUsd += o.amount;
      totalTaxCollectedUsd += o.taxAmountUsd;
      pspFeesUsd += o.pspFeeUsd;
      if (o.affiliateCommissionStatus !== "clawed-back") {
        affiliateCommissionsUsd += o.affiliateCommissionUsd;
      }
      netMarginUsd += o.netMarginUsd;
      if (!o.provisioned) unprovisionedPaidCount += 1;
    } else if (o.status === "pending") {
      pendingCount += 1;
    } else if (o.status === "disputed") {
      disputedCount += 1;
      disputedVolumeUsd += o.dispute?.amountUsd ?? o.amount;
      if (!o.dispute || o.dispute.stage === "open") {
        openDisputesCount += 1;
      }
    } else if (o.status === "failed") {
      failedCount += 1;
    } else if (o.status === "refunded") {
      refundedCount += 1;
      const refundAmt = o.refund?.amountUsd ?? o.amount;
      refundedVolumeUsd += refundAmt;
      if (o.refund?.method === "store-credit") {
        storeCreditRefundedUsd += refundAmt;
      }
    } else if (o.status === "cancelled") {
      cancelledCount += 1;
    }
  }

  const settledDenominator = paidCount + disputedCount + refundedCount;
  const chargebackRatioPct =
    settledDenominator > 0
      ? Number(((disputedCount / settledDenominator) * 100).toFixed(2))
      : 0;
  const avgOrderValueUsd =
    paidCount > 0 ? Number((netPaidRevenueUsd / paidCount).toFixed(2)) : 0;
  const netMarginPct =
    netPaidRevenueUsd > 0
      ? Number(((netMarginUsd / netPaidRevenueUsd) * 100).toFixed(1))
      : 0;

  return {
    totalOrders: orders.length,
    paidCount,
    pendingCount,
    unprovisionedPaidCount,
    disputedCount,
    openDisputesCount,
    failedCount,
    refundedCount,
    cancelledCount,
    riskFlaggedCount,
    grossRevenueUsd: Number(grossRevenueUsd.toFixed(2)),
    discountTotalUsd: Number(discountTotalUsd.toFixed(2)),
    netPaidRevenueUsd: Number(netPaidRevenueUsd.toFixed(2)),
    pspFeesUsd: Number(pspFeesUsd.toFixed(2)),
    affiliateCommissionsUsd: Number(affiliateCommissionsUsd.toFixed(2)),
    clawedBackCommissionsUsd: Number(clawedBackCommissionsUsd.toFixed(2)),
    netMarginUsd: Number(netMarginUsd.toFixed(2)),
    netMarginPct,
    avgOrderValueUsd,
    refundedVolumeUsd: Number(refundedVolumeUsd.toFixed(2)),
    disputedVolumeUsd: Number(disputedVolumeUsd.toFixed(2)),
    chargebackRatioPct,
    recoveryLinksSentCount,
    complianceHoldCount,
    slaBreachCount,
    duplicateChargeCount,
    totalTaxCollectedUsd: Number(totalTaxCollectedUsd.toFixed(2)),
    storeCreditRefundedUsd: Number(storeCreditRefundedUsd.toFixed(2)),
    feeCreditsIssuedUsd: Number(feeCreditsIssuedUsd.toFixed(2)),
    eligibleFeeCreditsCount,
  };
}

export interface ProductPerformanceRow {
  product: string;
  orderType: OrderType;
  totalOrders: number;
  paidOrders: number;
  disputedOrders: number;
  netRevenueUsd: number;
  netMarginUsd: number;
  avgTicketUsd: number;
}

export function computeProductPerformance(
  orders: readonly OrderRow[],
): ProductPerformanceRow[] {
  const map = new Map<string, ProductPerformanceRow>();
  for (const o of orders) {
    const existing = map.get(o.product) ?? {
      product: o.product,
      orderType: o.orderType,
      totalOrders: 0,
      paidOrders: 0,
      disputedOrders: 0,
      netRevenueUsd: 0,
      netMarginUsd: 0,
      avgTicketUsd: 0,
    };
    existing.totalOrders += 1;
    if (o.status === "paid") {
      existing.paidOrders += 1;
      existing.netRevenueUsd += o.amount;
      existing.netMarginUsd += o.netMarginUsd;
    } else if (o.status === "disputed") {
      existing.disputedOrders += 1;
    }
    map.set(o.product, existing);
  }
  return Array.from(map.values())
    .map((r) => ({
      ...r,
      netRevenueUsd: Number(r.netRevenueUsd.toFixed(2)),
      netMarginUsd: Number(r.netMarginUsd.toFixed(2)),
      avgTicketUsd:
        r.paidOrders > 0 ? Number((r.netRevenueUsd / r.paidOrders).toFixed(0)) : 0,
    }))
    .sort((a, b) => b.netRevenueUsd - a.netRevenueUsd);
}

export interface PspPerformanceRow {
  method: PaymentMethod;
  provider: string;
  totalAttempts: number;
  paidCount: number;
  failedCount: number;
  disputedCount: number;
  approvalRatePct: number;
  settledVolumeUsd: number;
  pspFeesUsd: number;
}

export function computePspPerformance(
  orders: readonly OrderRow[],
): PspPerformanceRow[] {
  const map = new Map<PaymentMethod, PspPerformanceRow>();
  for (const o of orders) {
    const existing = map.get(o.method) ?? {
      method: o.method,
      provider: PAYMENT_PROVIDERS[o.method],
      totalAttempts: 0,
      paidCount: 0,
      failedCount: 0,
      disputedCount: 0,
      approvalRatePct: 0,
      settledVolumeUsd: 0,
      pspFeesUsd: 0,
    };
    existing.totalAttempts += 1;
    if (o.status === "paid") {
      existing.paidCount += 1;
      existing.settledVolumeUsd += o.amount;
      existing.pspFeesUsd += o.pspFeeUsd;
    } else if (o.status === "failed") {
      existing.failedCount += 1;
    } else if (o.status === "disputed") {
      existing.disputedCount += 1;
      existing.pspFeesUsd += o.pspFeeUsd;
    }
    map.set(o.method, existing);
  }
  return Array.from(map.values())
    .map((r) => {
      const denom = r.paidCount + r.failedCount + r.disputedCount;
      return {
        ...r,
        settledVolumeUsd: Number(r.settledVolumeUsd.toFixed(2)),
        pspFeesUsd: Number(r.pspFeesUsd.toFixed(2)),
        approvalRatePct:
          denom > 0
            ? Number((((r.paidCount + r.disputedCount) / denom) * 100).toFixed(1))
            : 100,
      };
    })
    .sort((a, b) => b.settledVolumeUsd - a.settledVolumeUsd);
}

export interface TraderPurchaseSummary {
  traderId: string;
  traderName: string;
  traderEmail: string;
  orderCount: number;
  paidCount: number;
  unprovisionedCount: number;
  disputedCount: number;
  refundedCount: number;
  couponUses: number;
  totalNetSpendUsd: number;
  netMarginUsd: number;
  lastOrderAt: string;
  riskTier: "High" | "Watch" | "Clean";
  activeAllocationUsd: number;
  maxAllocationCapUsd: number;
  complianceHoldCount: number;
  duplicateCount: number;
}

export function computeTraderPurchaseSummaries(
  orders: readonly OrderRow[],
): TraderPurchaseSummary[] {
  const map = new Map<string, TraderPurchaseSummary>();
  for (const o of orders) {
    const cur = map.get(o.traderId) ?? {
      traderId: o.traderId,
      traderName: o.traderName,
      traderEmail: o.traderEmail,
      orderCount: 0,
      paidCount: 0,
      unprovisionedCount: 0,
      disputedCount: 0,
      refundedCount: 0,
      couponUses: 0,
      totalNetSpendUsd: 0,
      netMarginUsd: 0,
      lastOrderAt: o.createdAt,
      riskTier: "Clean",
      activeAllocationUsd: o.traderActiveAllocationUsd,
      maxAllocationCapUsd: o.maxAllocationCapUsd,
      complianceHoldCount: 0,
      duplicateCount: 0,
    };
    cur.orderCount += 1;
    cur.activeAllocationUsd = Math.max(cur.activeAllocationUsd, o.traderActiveAllocationUsd);
    if (o.complianceHold?.active) cur.complianceHoldCount += 1;
    if (o.duplicateOfOrderId && o.status === "paid") cur.duplicateCount += 1;
    if (o.status === "paid") {
      cur.paidCount += 1;
      cur.totalNetSpendUsd += o.amount;
      cur.netMarginUsd += o.netMarginUsd;
      if (!o.provisioned) cur.unprovisionedCount += 1;
    } else if (o.status === "disputed") {
      cur.disputedCount += 1;
    } else if (o.status === "refunded") {
      cur.refundedCount += 1;
    }
    if (o.couponCode) cur.couponUses += 1;
    if (o.createdAt > cur.lastOrderAt) cur.lastOrderAt = o.createdAt;
    map.set(o.traderId, cur);
  }

  return Array.from(map.values())
    .map((row) => {
      const riskTier: TraderPurchaseSummary["riskTier"] =
        row.disputedCount > 0 || row.complianceHoldCount > 0
          ? "High"
          : row.refundedCount > 0 ||
              row.couponUses >= 2 ||
              row.duplicateCount > 0 ||
              row.activeAllocationUsd > row.maxAllocationCapUsd
            ? "Watch"
            : "Clean";
      return {
        ...row,
        totalNetSpendUsd: Number(row.totalNetSpendUsd.toFixed(2)),
        netMarginUsd: Number(row.netMarginUsd.toFixed(2)),
        riskTier,
      };
    })
    .sort((a, b) => b.totalNetSpendUsd - a.totalNetSpendUsd);
}

export interface AffiliatePerformanceRow {
  partner: string;
  code: string;
  attributedOrders: number;
  paidOrders: number;
  disputedOrders: number;
  refundedOrders: number;
  grossVolumeUsd: number;
  activeCommissionUsd: number;
  clawedBackOrHeldUsd: number;
  chargebackRatePct: number;
}

export function computeAffiliatePerformance(
  orders: readonly OrderRow[],
): AffiliatePerformanceRow[] {
  const map = new Map<string, AffiliatePerformanceRow>();
  for (const o of orders) {
    if (!o.affiliatePartner) continue;
    const key = o.affiliatePartner;
    const cur = map.get(key) ?? {
      partner: o.affiliatePartner,
      code: o.affiliateCode ?? "PARTNER",
      attributedOrders: 0,
      paidOrders: 0,
      disputedOrders: 0,
      refundedOrders: 0,
      grossVolumeUsd: 0,
      activeCommissionUsd: 0,
      clawedBackOrHeldUsd: 0,
      chargebackRatePct: 0,
    };
    cur.attributedOrders += 1;
    if (o.status === "paid") {
      cur.paidOrders += 1;
      cur.grossVolumeUsd += o.amount;
      if (
        o.affiliateCommissionStatus === "pending" ||
        o.affiliateCommissionStatus === "paid"
      ) {
        cur.activeCommissionUsd += o.affiliateCommissionUsd;
      }
    } else if (o.status === "disputed") {
      cur.disputedOrders += 1;
      cur.clawedBackOrHeldUsd += o.affiliateCommissionUsd;
    } else if (o.status === "refunded") {
      cur.refundedOrders += 1;
      if (o.affiliateCommissionStatus === "clawed-back") {
        cur.clawedBackOrHeldUsd += o.affiliateCommissionUsd;
      }
    }
    map.set(key, cur);
  }
  return Array.from(map.values())
    .map((row) => {
      const denom = row.paidOrders + row.disputedOrders + row.refundedOrders;
      return {
        ...row,
        grossVolumeUsd: Number(row.grossVolumeUsd.toFixed(2)),
        activeCommissionUsd: Number(row.activeCommissionUsd.toFixed(2)),
        clawedBackOrHeldUsd: Number(row.clawedBackOrHeldUsd.toFixed(2)),
        chargebackRatePct:
          denom > 0 ? Number(((row.disputedOrders / denom) * 100).toFixed(2)) : 0,
      };
    })
    .sort((a, b) => b.grossVolumeUsd - a.grossVolumeUsd);
}

export type OrderTriageTab =
  | "all"
  | "unprovisioned"
  | "pending"
  | "disputed"
  | "failed"
  | "refunded"
  | "risk";

export type OrderSortKey = "newest" | "amount-desc" | "margin-desc" | "risk-first";

export interface CouponPerformanceRow {
  code: string;
  redemptions: number;
  paidOrders: number;
  totalDiscountUsd: number;
  netRevenueUsd: number;
  avgDiscountPct: number;
  abuseFlaggedCount: number;
}

export function computeCouponPerformance(
  orders: readonly OrderRow[],
): CouponPerformanceRow[] {
  const map = new Map<
    string,
    {
      code: string;
      redemptions: number;
      paidOrders: number;
      totalDiscountUsd: number;
      netRevenueUsd: number;
      grossForPct: number;
      abuseFlaggedCount: number;
    }
  >();

  for (const o of orders) {
    if (!o.couponCode) continue;
    const code = o.couponCode.toUpperCase();
    const cur = map.get(code) ?? {
      code,
      redemptions: 0,
      paidOrders: 0,
      totalDiscountUsd: 0,
      netRevenueUsd: 0,
      grossForPct: 0,
      abuseFlaggedCount: 0,
    };
    cur.redemptions += 1;
    cur.totalDiscountUsd += o.discountAmount;
    cur.grossForPct += o.grossAmount;
    if (o.status === "paid") {
      cur.paidOrders += 1;
      cur.netRevenueUsd += o.amount;
    }
    if (o.signals.some((s) => s.code === "coupon-abuse")) {
      cur.abuseFlaggedCount += 1;
    }
    map.set(code, cur);
  }

  return Array.from(map.values())
    .map((r) => ({
      code: r.code,
      redemptions: r.redemptions,
      paidOrders: r.paidOrders,
      totalDiscountUsd: Number(r.totalDiscountUsd.toFixed(2)),
      netRevenueUsd: Number(r.netRevenueUsd.toFixed(2)),
      avgDiscountPct:
        r.grossForPct > 0
          ? Number(((r.totalDiscountUsd / r.grossForPct) * 100).toFixed(1))
          : 0,
      abuseFlaggedCount: r.abuseFlaggedCount,
    }))
    .sort((a, b) => b.netRevenueUsd - a.netRevenueUsd);
}

export interface AddonPerformanceRow {
  addon: string;
  ordersAttached: number;
  attachRatePct: number;
  estimatedAddonRevenueUsd: number;
}

export function computeAddonPerformance(
  orders: readonly OrderRow[],
): AddonPerformanceRow[] {
  const paidChallengeOrders = orders.filter(
    (o) => o.status === "paid" && o.orderType === "Challenge Purchase",
  );
  const denom = paidChallengeOrders.length;
  const counts = new Map<string, number>();
  for (const name of ADDON_POOL) {
    counts.set(name, 0);
  }
  for (const o of paidChallengeOrders) {
    for (const addon of o.addons) {
      counts.set(addon, (counts.get(addon) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([addon, ordersAttached]) => ({
      addon,
      ordersAttached,
      attachRatePct: denom > 0 ? Number(((ordersAttached / denom) * 100).toFixed(1)) : 0,
      estimatedAddonRevenueUsd: ordersAttached * 45,
    }))
    .sort((a, b) => b.ordersAttached - a.ordersAttached);
}

export interface OrdersFilterState {
  tab: OrderTriageTab;
  query: string;
  method: "all" | PaymentMethod;
  orderType: "all" | OrderType;
  product: "all" | string;
  traderId: string | null;
  sortBy: OrderSortKey;
  platform?: "all" | BrokerPlatform;
  dateRange?: OrderDateRange;
  nowMs?: number;
}

export function filterAndSortOrders(
  orders: readonly OrderRow[],
  filter: OrdersFilterState,
): OrderRow[] {
  const q = filter.query.trim().toLowerCase();
  const rangeMs =
    filter.dateRange === "24h"
      ? 24 * 3_600_000
      : filter.dateRange === "7d"
        ? 7 * 86_400_000
        : filter.dateRange === "30d"
          ? 30 * 86_400_000
          : null;
  const refNow = filter.nowMs ?? Date.now();

  const matched = orders.filter((o) => {
    if (filter.traderId && o.traderId !== filter.traderId) return false;
    if (filter.method !== "all" && o.method !== filter.method) return false;
    if (filter.orderType !== "all" && o.orderType !== filter.orderType) return false;
    if (filter.product !== "all" && o.product !== filter.product) return false;
    if (filter.platform && filter.platform !== "all" && o.platform !== filter.platform) {
      return false;
    }
    if (rangeMs !== null) {
      const ts = Date.parse(o.createdAt);
      if (Number.isFinite(ts) && refNow - ts > rangeMs) return false;
    }

    if (filter.tab === "unprovisioned") {
      if (!(o.status === "paid" && !o.provisioned)) return false;
    } else if (filter.tab === "pending") {
      if (o.status !== "pending") return false;
    } else if (filter.tab === "disputed") {
      if (o.status !== "disputed") return false;
    } else if (filter.tab === "failed") {
      if (o.status !== "failed") return false;
    } else if (filter.tab === "refunded") {
      if (o.status !== "refunded") return false;
    } else if (filter.tab === "risk") {
      if (o.signals.length === 0) return false;
    }

    if (q) {
      const hay = [
        o.id,
        o.invoiceNumber,
        o.traderName,
        o.traderEmail,
        o.product,
        o.orderType,
        o.txid,
        o.couponCode ?? "",
        o.affiliatePartner ?? "",
        o.provisionedLogin ?? "",
        o.paymentProvider,
        o.platform,
        o.refund?.voucherCode ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  const severityScore = (o: OrderRow): number =>
    o.signals.reduce(
      (acc, s) => acc + (s.severity === "high" ? 3 : s.severity === "medium" ? 2 : 1),
      0,
    );

  return [...matched].sort((a, b) => {
    if (filter.sortBy === "amount-desc") return b.amount - a.amount;
    if (filter.sortBy === "margin-desc") return b.netMarginUsd - a.netMarginUsd;
    if (filter.sortBy === "risk-first") {
      const diff = severityScore(b) - severityScore(a);
      if (diff !== 0) return diff;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/* -------------------------------------------------------------------------- */
/* Strict Input Validators (Never silently substitute empty/invalid values)   */
/* -------------------------------------------------------------------------- */

export function validateMarkPaidInput(txid: string): string | null {
  const clean = txid.trim();
  if (clean.length < 4) {
    return "Enter a valid settlement transaction ID or bank reference (min 4 characters).";
  }
  return null;
}

export function validateRefundInput(input: {
  order: OrderRow;
  amountUsd: number;
  reason: string;
  acknowledgeTradedOverride: boolean;
}): string | null {
  if (!Number.isFinite(input.amountUsd) || input.amountUsd <= 0) {
    return "Refund amount must be greater than $0.00.";
  }
  if (input.amountUsd > input.order.amount) {
    return `Refund amount cannot exceed net paid amount ($${input.order.amount.toFixed(2)}).`;
  }
  if (input.reason.trim().length < 5) {
    return "Provide an audit rationale for this refund (at least 5 characters).";
  }
  if (input.order.tradesExecuted > 0 && !input.acknowledgeTradedOverride) {
    return `Trader already executed ${input.order.tradesExecuted} trade(s). Confirm policy override before issuing refund.`;
  }
  return null;
}

export function validateCancelInput(reason: string): string | null {
  if (reason.trim().length < 5) {
    return "Provide a cancellation reason (at least 5 characters).";
  }
  return null;
}

export function validateDisputeInput(input: {
  reasonCode: string;
  notes: string;
}): string | null {
  if (!input.reasonCode.trim()) {
    return "Select a Visa/Mastercard dispute reason code.";
  }
  if (input.notes.trim().length < 5) {
    return "Provide dispute context or acquirer case details (min 5 characters).";
  }
  return null;
}

export function validateManualOrderInput(input: {
  traderId: string;
  product: string;
  grossAmount: number;
  discountAmount: number;
  txid: string;
  note: string;
}): string | null {
  if (!input.traderId.trim()) return "Select a trader for this manual order.";
  if (!input.product.trim()) return "Select a challenge product or add-on.";
  if (!Number.isFinite(input.grossAmount) || input.grossAmount < 0) {
    return "List price must be $0.00 or greater.";
  }
  if (
    !Number.isFinite(input.discountAmount) ||
    input.discountAmount < 0 ||
    input.discountAmount > input.grossAmount
  ) {
    return "Discount must be between $0.00 and the list price.";
  }
  if (input.txid.trim().length < 4) {
    return "Enter a payment reference, wire confirmation, or comp ticket ID (min 4 chars).";
  }
  if (input.note.trim().length < 5) {
    return "Provide an internal rationale for creating this manual order (min 5 chars).";
  }
  return null;
}

export function validateComplianceHoldInput(reason: string): string | null {
  if (reason.trim().length < 5) {
    return "Provide a compliance hold rationale (at least 5 characters).";
  }
  return null;
}

export function validateSizeOrPlatformChangeInput(input: {
  order: OrderRow;
  targetProduct: string;
  targetPlatform: BrokerPlatform;
  reason: string;
  allowTradedOverride: boolean;
}): string | null {
  if (input.order.status !== "paid") {
    return "Only paid orders can be upgraded or swapped across broker platforms.";
  }
  if (
    input.targetProduct === input.order.product &&
    input.targetPlatform === input.order.platform
  ) {
    return "Choose a different challenge SKU or broker platform to apply a change.";
  }
  if (input.order.tradesExecuted > 0 && !input.allowTradedOverride) {
    return `Trader already placed ${input.order.tradesExecuted} trade(s). Confirm policy override to proceed.`;
  }
  if (input.reason.trim().length < 5) {
    return "Provide a rationale for this size upgrade or platform swap (min 5 chars).";
  }
  return null;
}

export function validateFreeRetryInput(input: {
  order: OrderRow;
  reason: string;
}): string | null {
  if (input.order.status !== "paid") {
    return "Free retry grants can only be linked to paid challenge orders.";
  }
  if (input.reason.trim().length < 5) {
    return "Provide a policy justification for granting a free retry (min 5 chars).";
  }
  return null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates a self-contained printable HTML5 Tax Invoice for prop-firm
 * challenge purchases (supports VAT/tax line, coupon discount, add-ons,
 * broker fulfillment login, and ToS acceptance hash).
 */
export function buildOrderTaxInvoiceHtml(
  order: OrderRow,
  firmName = "PropFirm Capital Desk",
): string {
  const issuedDate = new Date(order.createdAt).toISOString().slice(0, 10);
  const statusLabel = order.status.toUpperCase();
  const addonsRows = order.addons
    .map(
      (addon) => `
        <tr>
          <td>Add-on: ${escapeHtml(addon)}</td>
          <td class="num">1</td>
          <td class="num">$45.00</td>
        </tr>`,
    )
    .join("");
  const baseProductPrice = Math.max(0, order.grossAmount - order.addons.length * 45);
  const discountRow =
    order.discountAmount > 0
      ? `<tr class="sub-row"><td colspan="2">Promotional Discount ${order.couponCode ? `(${escapeHtml(order.couponCode)})` : ""}</td><td class="num">-$${order.discountAmount.toFixed(2)}</td></tr>`
      : "";
  const refundRow = order.refund
    ? `<tr class="sub-row"><td colspan="2">Refund Issued (${order.refund.method === "store-credit" ? `Store Credit ${escapeHtml(order.refund.voucherCode ?? "")}` : "Cash"})</td><td class="num">-$${order.refund.amountUsd.toFixed(2)}</td></tr>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Tax Invoice ${escapeHtml(order.invoiceNumber)} · ${escapeHtml(order.id)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 32px 16px; }
    .sheet { max-width: 780px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 36px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 18px; margin-bottom: 24px; }
    h1 { margin: 0; font-size: 22px; letter-spacing: -0.02em; }
    .muted { color: #64748b; font-size: 12px; margin-top: 4px; }
    .badge { display: inline-block; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px; background: #e2e8f0; color: #0f172a; letter-spacing: 0.04em; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px; font-size: 13px; }
    .label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; font-weight: 700; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
    th, td { padding: 10px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #475569; background: #f8fafc; }
    .num { text-align: right; font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .sub-row td { border-bottom: 1px dashed #e2e8f0; color: #475569; font-size: 12px; }
    .total-row td { border-top: 2px solid #0f172a; border-bottom: none; font-size: 15px; font-weight: 700; padding-top: 12px; }
    .meta { margin-top: 28px; padding: 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 11px; color: #475569; line-height: 1.6; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; border-radius: 0; padding: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1>${escapeHtml(firmName)}</h1>
        <div class="muted">Simulated Evaluation &amp; Challenge Billing Tax Invoice</div>
      </div>
      <div style="text-align:right">
        <div class="badge">${escapeHtml(statusLabel)}</div>
        <div class="mono" style="font-weight:700;font-size:14px;margin-top:6px">${escapeHtml(order.invoiceNumber)}</div>
        <div class="muted">Issued: ${escapeHtml(issuedDate)}</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <div class="label">Billed To</div>
        <div><strong>${escapeHtml(order.traderName)}</strong></div>
        <div class="muted">${escapeHtml(order.traderEmail)}</div>
        <div class="muted">Billing Country: ${escapeHtml(order.billingCountry)} · KYC: ${order.kycVerified ? "Verified" : "Pending"}</div>
      </div>
      <div style="text-align:right">
        <div class="label">Settlement Reference</div>
        <div class="mono">${escapeHtml(order.id)}</div>
        <div class="muted">${escapeHtml(order.paymentProvider)} (${escapeHtml(order.method)})</div>
        <div class="muted mono">${escapeHtml(order.txid)}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th class="num">Qty</th>
          <th class="num">Amount (${escapeHtml(order.currency)})</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <strong>${escapeHtml(order.product)}</strong>
            <div class="muted">${escapeHtml(order.orderType)} · Platform: ${escapeHtml(order.platform)} · Size: $${order.accountSizeUsd.toLocaleString()}</div>
          </td>
          <td class="num">1</td>
          <td class="num">$${baseProductPrice.toFixed(2)}</td>
        </tr>
        ${addonsRows}
        ${discountRow}
        <tr class="sub-row">
          <td colspan="2">Subtotal (ex-tax)</td>
          <td class="num">$${order.subtotalUsd.toFixed(2)}</td>
        </tr>
        <tr class="sub-row">
          <td colspan="2">VAT / Indirect Tax (${escapeHtml(order.billingCountry)} · ${order.taxRatePct}%)</td>
          <td class="num">$${order.taxAmountUsd.toFixed(2)}</td>
        </tr>
        <tr class="total-row">
          <td colspan="2">Total Settled (${escapeHtml(order.currency)})</td>
          <td class="num">$${order.amount.toFixed(2)}</td>
        </tr>
        ${
          order.settlementCurrency !== "USD"
            ? `<tr class="sub-row"><td colspan="2">Native Settlement FX</td><td class="num">${order.settlementAmount.toFixed(2)} ${escapeHtml(order.settlementCurrency)} @ ${order.fxRateToUsd.toFixed(2)} USD</td></tr>`
            : ""
        }
        ${refundRow}
      </tbody>
    </table>

    <div class="meta">
      <div><strong>Broker Account Login:</strong> <span class="mono">${escapeHtml(order.provisionedLogin ?? "Pending provisioning")}</span></div>
      <div><strong>3DS Authentication:</strong> ${escapeHtml(order.threeDsStatus)} · <strong>IP Geo:</strong> ${escapeHtml(order.ipCountry)} (${escapeHtml(order.checkoutIp)})</div>
      <div><strong>Terms of Service Hash:</strong> <span class="mono">${escapeHtml(order.tosVersionHash)}</span> (Accepted ${escapeHtml(order.tosAcceptedAt)})</div>
      <div><strong>Notice:</strong> Simulated trading evaluation fee invoice. Not a deposit of client funds or investment security.</div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Generates an institutional Acquirer Representment Evidence Bundle report
 * used by prop firm billing & risk desks to contest friendly-fraud chargebacks.
 */
export function buildChargebackEvidenceText(order: OrderRow): string {
  const lines = [
    "================================================================",
    "ACQUIRER CHARGEBACK REPRESENTMENT EVIDENCE PACKAGE",
    "================================================================",
    `Order ID:                ${order.id}`,
    `Dispute Case ID:         ${order.dispute?.id ?? "PENDING-CASE"}`,
    `Reason Code:             ${order.dispute?.reasonCode ?? "13.1 Services Not Received"}`,
    `Disputed Amount:         $${(order.dispute?.amountUsd ?? order.amount).toFixed(2)} ${order.currency}`,
    `Generated At:            ${new Date().toISOString()}`,
    "",
    "1. CARDHOLDER & KYC IDENTITY VERIFICATION",
    `   Trader Name:          ${order.traderName}`,
    `   Trader Email:         ${order.traderEmail}`,
    `   KYC Status:           ${order.kycVerified ? "VERIFIED (Government ID + Liveness)" : "PENDING"}`,
    `   Billing Country:      ${order.billingCountry}`,
    `   Checkout IP:          ${order.checkoutIp} (Geo: ${order.ipCountry})`,
    `   Device Fingerprint:   ${order.deviceFingerprint}`,
    "",
    "2. PAYMENT AUTHENTICATION & NON-REFUNDABLE TERMS",
    `   Payment Rail:         ${order.paymentProvider} (${order.method})`,
    `   Transaction ID:       ${order.txid}`,
    `   3D Secure Status:     ${order.threeDsStatus}`,
    `   ToS Accepted At:      ${order.tosAcceptedAt}`,
    `   ToS Version Hash:     ${order.tosVersionHash}`,
    "",
    "3. DIGITAL SERVICE DELIVERY & CONSUMPTION LOG",
    `   Product Purchased:    ${order.product} (${order.orderType})`,
    `   Broker Platform:      ${order.platform}`,
    `   Provisioned Login:    ${order.provisionedLogin ?? "Not Provisioned"}`,
    `   Credentials Sent:     ${order.credentialsSentAt ?? "N/A"}`,
    `   Trades Executed:      ${order.tradesExecuted}`,
    `   First Trade Executed: ${order.firstTradeAt ?? "None"}`,
    "",
    "4. COMMERCIAL & AFFILIATE RISK SUMMARY",
    `   Gross / Discount:     $${order.grossAmount.toFixed(2)} / -$${order.discountAmount.toFixed(2)}${order.couponCode ? ` (${order.couponCode})` : ""}`,
    `   Net Settled:          $${order.amount.toFixed(2)}`,
    `   Affiliate Status:     ${order.affiliatePartner ? `${order.affiliatePartner} (${order.affiliateCommissionStatus})` : "Direct Checkout"}`,
    `   Broker Login Frozen:  ${order.dispute?.loginFrozen ? "YES — Frozen on Dispute Receipt" : "NO"}`,
    "================================================================",
  ];
  return lines.join("\n");
}
