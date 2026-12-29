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
  | "Bundle";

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
    | "note";
  summary: string;
  actor: string;
  at: string;
}

export type OrderSignalCode =
  | "unprovisioned-paid"
  | "chargeback-open"
  | "coupon-abuse"
  | "geo-mismatch"
  | "refund-ineligible-traded"
  | "payment-failure";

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

export function computeNetMargin(
  netAmount: number,
  pspFeeUsd: number,
  affiliateCommissionUsd: number,
  affiliateCommissionStatus: AffiliateCommissionStatus,
  status: OrderStatus,
  refundAmountUsd = 0,
): number {
  if (status === "failed" || status === "cancelled") return 0;
  const effectiveAffiliate =
    affiliateCommissionStatus === "clawed-back" || affiliateCommissionStatus === "none"
      ? 0
      : affiliateCommissionUsd;
  const effectiveGross = Math.max(0, netAmount - refundAmountUsd);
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

  if (order.status === "paid" && !order.provisioned) {
    signals.push({
      code: "unprovisioned-paid",
      label: "Provisioning Pending",
      severity: "high",
      detail: "Payment settled but no MT5/DXTrade/cTrader login has been assigned yet.",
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
    const seed = deterministicHash(`${tenantId}:order-v2:${i}`);
    const trader = safeTraders[i % safeTraders.length]!;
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
    const grossAmount = catalog.listPrice + addonsPrice;

    // Apply coupon on ~45% of orders; create intentional coupon-abuse pattern on i=4 & i=14
    const hasCoupon = i === 4 || i === 14 || seed % 11 < 5;
    const coupon =
      i === 4 || i === 14
        ? COUPON_CATALOG[3]! // FLASH35 (35% off)
        : hasCoupon
          ? COUPON_CATALOG[(seed >> 3) % COUPON_CATALOG.length]!
          : null;
    const discountAmount = coupon ? Math.round(grossAmount * coupon.pct) : 0;
    const netAmount = Math.max(0, grossAmount - discountAmount);

    // Affiliate attribution on ~50% of orders
    const affiliate =
      seed % 2 === 0 ? AFFILIATES[(seed >> 4) % AFFILIATES.length]! : null;
    const affiliateCommissionUsd = affiliate
      ? Number((netAmount * affiliate.rate).toFixed(2))
      : 0;

    // Order timestamps spaced cleanly over the past 24 days
    const ageHours = 1 + i * 13 + (seed % 7);
    const createdDate = new Date(nowMs - ageHours * 3_600_000);
    const createdAt = createdDate.toISOString();

    const id = `ORD-${10420 + i}`;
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
            amountUsd: netAmount,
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
            amountUsd: netAmount,
            partial: false,
            reason: "Within 14-day window with 0 trades executed — full refund approved.",
            revokedLogin: true,
            clawedBackCommission: Boolean(affiliate),
            overrideTradedPolicy: false,
            refundedAt: new Date(createdDate.getTime() + 18 * 3_600_000).toISOString(),
            actor: "Finance Desk",
          }
        : null;

    const baseTxid =
      baseStatus === "failed"
        ? `pi_decl_${(seed % 999999).toString(16).padStart(6, "0")}`
        : `tx_${(seed % 99999999).toString(16).padStart(8, "0")}`;

    // Merge persisted overrides if present
    const ov = ops.overrides[id];
    const effectiveStatus = ov?.status ?? baseStatus;
    const effectiveProvisioned = ov?.provisioned ?? baseProvisioned;
    const effectiveLogin =
      ov?.provisionedLogin !== undefined
        ? ov.provisionedLogin
        : effectiveProvisioned && !baseLogin
          ? `${catalog.platform}-${loginNumber}`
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

    const pspFeeUsd =
      effectiveStatus === "failed" || effectiveStatus === "cancelled"
        ? 0
        : computePspFee(method, netAmount);

    const netMarginUsd = computeNetMargin(
      netAmount,
      pspFeeUsd,
      affiliateCommissionUsd,
      effectiveAffiliateStatus,
      effectiveStatus,
      effectiveRefund?.amountUsd ?? 0,
    );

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

    const mergedAudit = [...(ops.auditTrail[id] ?? []), ...baseAudit];

    rawOrders.push({
      id,
      traderId: trader.id,
      traderName: trader.name,
      traderEmail: trader.email,
      product: catalog.product,
      challenge: catalog.product,
      orderType: catalog.orderType,
      accountSizeUsd: catalog.accountSizeUsd,
      platform: catalog.platform,
      addons,
      amount: netAmount,
      grossAmount,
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
      auditTrail: mergedAudit,
    });
  }

  // Prepend tenant-scoped manual orders created by operators
  const manualForTenant = ops.manualOrders.filter((m) => m.tenantId === tenantId);
  for (const m of manualForTenant) {
    const ov = ops.overrides[m.id];
    const netAmount = Math.max(0, m.grossAmount - m.discountAmount);
    const effectiveStatus: OrderStatus = ov?.status ?? "paid";
    const effectiveProvisioned = ov?.provisioned ?? m.provisioned;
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
    const netMarginUsd = computeNetMargin(
      netAmount,
      pspFeeUsd,
      0,
      "none",
      effectiveStatus,
      effectiveRefund?.amountUsd ?? 0,
    );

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
      product: m.product,
      challenge: m.product,
      orderType: m.orderType,
      accountSizeUsd: m.accountSizeUsd,
      platform: m.platform,
      addons: m.addons,
      amount: netAmount,
      grossAmount: m.grossAmount,
      discountAmount: m.discountAmount,
      couponCode: m.couponCode,
      pspFeeUsd,
      affiliatePartner: null,
      affiliateCode: null,
      affiliateCommissionUsd: 0,
      affiliateCommissionStatus: "none",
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
      auditTrail: [...(ops.auditTrail[m.id] ?? []), ...baseAudit],
    });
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

  for (const o of orders) {
    if (o.signals.length > 0) riskFlaggedCount += 1;
    if (o.recoverySentAt) recoveryLinksSentCount += 1;
    if (o.affiliateCommissionStatus === "clawed-back") {
      clawedBackCommissionsUsd += o.affiliateCommissionUsd;
    }

    if (o.status === "paid") {
      paidCount += 1;
      grossRevenueUsd += o.grossAmount;
      discountTotalUsd += o.discountAmount;
      netPaidRevenueUsd += o.amount;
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
      refundedVolumeUsd += o.refund?.amountUsd ?? o.amount;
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
    };
    cur.orderCount += 1;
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
        row.disputedCount > 0
          ? "High"
          : row.refundedCount > 0 || row.couponUses >= 2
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

export type OrderTriageTab =
  | "all"
  | "unprovisioned"
  | "pending"
  | "disputed"
  | "failed"
  | "refunded"
  | "risk";

export type OrderSortKey = "newest" | "amount-desc" | "margin-desc" | "risk-first";

export interface OrdersFilterState {
  tab: OrderTriageTab;
  query: string;
  method: "all" | PaymentMethod;
  orderType: "all" | OrderType;
  product: "all" | string;
  traderId: string | null;
  sortBy: OrderSortKey;
}

export function filterAndSortOrders(
  orders: readonly OrderRow[],
  filter: OrdersFilterState,
): OrderRow[] {
  const q = filter.query.trim().toLowerCase();

  const matched = orders.filter((o) => {
    if (filter.traderId && o.traderId !== filter.traderId) return false;
    if (filter.method !== "all" && o.method !== filter.method) return false;
    if (filter.orderType !== "all" && o.orderType !== filter.orderType) return false;
    if (filter.product !== "all" && o.product !== filter.product) return false;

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
        o.traderName,
        o.traderEmail,
        o.product,
        o.orderType,
        o.txid,
        o.couponCode ?? "",
        o.affiliatePartner ?? "",
        o.provisionedLogin ?? "",
        o.paymentProvider,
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
