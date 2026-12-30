import test from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_ORDERS_OPS,
  buildChargebackEvidenceText,
  buildEnrichedOrders,
  buildOrderTaxInvoiceHtml,
  computeAddonPerformance,
  computeAffiliatePerformance,
  computeCouponPerformance,
  computeNetMargin,
  computeOrdersDeskMetrics,
  computeProductPerformance,
  computePspPerformance,
  computeSettlementFx,
  computeTaxBreakdown,
  computeTraderPurchaseSummaries,
  filterAndSortOrders,
  getVatRateForCountry,
  validateCancelInput,
  validateComplianceHoldInput,
  validateDisputeInput,
  validateFreeRetryInput,
  validateManualOrderInput,
  validateMarkPaidInput,
  validateRefundInput,
  validateSizeOrPlatformChangeInput,
  type OrdersOpsSnapshot,
  type TraderLike,
} from "./orders-desk-logic";

const SAMPLE_TRADERS: TraderLike[] = [
  { id: "trd-1", name: "Elena Vance", email: "elena@propdesk.io", country: "GB", kycStatus: "approved" },
  { id: "trd-2", name: "Marcus Chen", email: "marcus@propdesk.io", country: "SG", kycStatus: "approved" },
  { id: "trd-3", name: "Sofia Alvarez", email: "sofia@propdesk.io", country: "ES", kycStatus: "pending" },
  { id: "trd-4", name: "Liam O'Connor", email: "liam@propdesk.io", country: "IE", kycStatus: "approved" },
  { id: "trd-5", name: "Noah Richter", email: "noah@propdesk.io", country: "DE", kycStatus: "approved" },
];

const FIXED_NOW = Date.parse("2026-12-29T12:00:00.000Z");

test("buildEnrichedOrders produces deterministic tenant orders with stuck unprovisioned, disputed, and coupon-abuse signals", () => {
  const orders = buildEnrichedOrders("apex-demo", SAMPLE_TRADERS, EMPTY_ORDERS_OPS, FIXED_NOW);
  assert.equal(orders.length, 42);

  const unprovisioned = orders.filter((o) => o.status === "paid" && !o.provisioned);
  assert.ok(unprovisioned.length >= 3, "should include stuck unprovisioned paid orders for ops triage");
  assert.ok(
    unprovisioned.every((o) => o.signals.some((s) => s.code === "unprovisioned-paid")),
    "unprovisioned paid orders must emit high-severity signal",
  );

  const disputed = orders.filter((o) => o.status === "disputed");
  assert.ok(disputed.length >= 2, "should include chargeback/disputed orders");
  assert.ok(
    disputed.every((o) => o.dispute !== null && o.tradesExecuted > 0),
    "disputed orders should carry friendly-fraud trading proof",
  );

  const couponAbuse = orders.filter((o) => o.signals.some((s) => s.code === "coupon-abuse"));
  assert.ok(couponAbuse.length >= 2, "duplicate/high-discount promo reuse must trigger coupon-abuse signal");
});

test("computeOrdersDeskMetrics accurately calculates revenue, net margin, AOV, and chargeback ratio", () => {
  const orders = buildEnrichedOrders("apex-demo", SAMPLE_TRADERS, EMPTY_ORDERS_OPS, FIXED_NOW);
  const metrics = computeOrdersDeskMetrics(orders);

  assert.equal(metrics.totalOrders, 42);
  assert.ok(metrics.netPaidRevenueUsd > 0);
  assert.ok(metrics.grossRevenueUsd >= metrics.netPaidRevenueUsd);
  assert.ok(metrics.netMarginUsd > 0 && metrics.netMarginUsd < metrics.netPaidRevenueUsd);
  assert.ok(metrics.netMarginPct > 50 && metrics.netMarginPct <= 100);
  assert.ok(metrics.avgOrderValueUsd > 0);
  assert.ok(metrics.chargebackRatioPct > 0, "chargeback ratio should reflect disputed orders");
  assert.equal(metrics.unprovisionedPaidCount, 3);
});

test("computeNetMargin credits back clawed-back affiliate commissions and subtracts partial refunds", () => {
  const fullMargin = computeNetMargin(500, 14.8, 75, "pending", "paid", 0);
  assert.equal(fullMargin, 410.2);

  const clawedBackMargin = computeNetMargin(500, 14.8, 75, "clawed-back", "paid", 0);
  assert.equal(clawedBackMargin, 485.2);

  const partialRefundMargin = computeNetMargin(500, 14.8, 75, "clawed-back", "refunded", 200);
  assert.equal(partialRefundMargin, 285.2);

  assert.equal(computeNetMargin(500, 0, 0, "none", "failed", 0), 0);
});

test("manual orders and overrides merge cleanly into enriched order book", () => {
  const ops: OrdersOpsSnapshot = {
    overrides: {
      "ORD-10421": {
        provisioned: true,
        provisionedLogin: "MT5-991122",
        note: "Provisioned manually via bridge",
      },
    },
    manualOrders: [
      {
        id: "ORD-MAN-901",
        tenantId: "apex-demo",
        traderId: "trd-1",
        traderName: "Elena Vance",
        traderEmail: "elena@propdesk.io",
        product: "100K 2-Step Standard",
        orderType: "Challenge Purchase",
        accountSizeUsd: 100000,
        platform: "MT5",
        addons: ["90/10 Profit Split"],
        grossAmount: 594,
        discountAmount: 94,
        couponCode: "VIP-COMP",
        method: "Bank Wire",
        txid: "WIRE-2026-9912",
        provisioned: true,
        provisionedLogin: "MT5-880011",
        createdAt: "2026-12-29T11:55:00.000Z",
        note: "VIP desk bank wire confirmation",
        actor: "Desk Admin",
      },
    ],
    auditTrail: {},
  };

  const orders = buildEnrichedOrders("apex-demo", SAMPLE_TRADERS, ops, FIXED_NOW);
  assert.equal(orders.length, 43);
  assert.equal(orders[0]?.id, "ORD-MAN-901");
  assert.equal(orders[0]?.amount, 500);
  assert.equal(orders[0]?.isManualOrder, true);

  const patched = orders.find((o) => o.id === "ORD-10421");
  assert.equal(patched?.provisioned, true);
  assert.equal(patched?.provisionedLogin, "MT5-991122");
});

test("validateRefundInput enforces amount bounds, audit rationale, and traded-account policy override", () => {
  const orders = buildEnrichedOrders("apex-demo", SAMPLE_TRADERS, EMPTY_ORDERS_OPS, FIXED_NOW);
  const tradedOrder = orders.find((o) => o.status === "paid" && o.tradesExecuted > 0)!;
  const untouchedOrder = orders.find((o) => o.status === "paid" && o.tradesExecuted === 0)!;

  assert.ok(
    validateRefundInput({
      order: untouchedOrder,
      amountUsd: 0,
      reason: "Customer asked for refund",
      acknowledgeTradedOverride: false,
    }),
  );
  assert.ok(
    validateRefundInput({
      order: untouchedOrder,
      amountUsd: untouchedOrder.amount + 50,
      reason: "Customer asked for refund",
      acknowledgeTradedOverride: false,
    }),
  );
  assert.ok(
    validateRefundInput({
      order: untouchedOrder,
      amountUsd: untouchedOrder.amount,
      reason: "no",
      acknowledgeTradedOverride: false,
    }),
  );
  assert.equal(
    validateRefundInput({
      order: untouchedOrder,
      amountUsd: untouchedOrder.amount,
      reason: "Within 14-day window, zero trades placed.",
      acknowledgeTradedOverride: false,
    }),
    null,
  );

  // Traded account requires explicit policy override acknowledgement
  assert.ok(
    validateRefundInput({
      order: tradedOrder,
      amountUsd: tradedOrder.amount,
      reason: "Executive goodwill exception",
      acknowledgeTradedOverride: false,
    }),
  );
  assert.equal(
    validateRefundInput({
      order: tradedOrder,
      amountUsd: Math.round(tradedOrder.amount / 2),
      reason: "Executive goodwill partial refund",
      acknowledgeTradedOverride: true,
    }),
    null,
  );
});

test("mark-paid, cancel, dispute, and manual order validators reject blank inputs", () => {
  assert.ok(validateMarkPaidInput("ab"));
  assert.equal(validateMarkPaidInput("WIRE-88210"), null);

  assert.ok(validateCancelInput("no"));
  assert.equal(validateCancelInput("Duplicate bank wire submission"), null);

  assert.ok(validateDisputeInput({ reasonCode: "", notes: "Valid note" }));
  assert.ok(validateDisputeInput({ reasonCode: "13.1 Services Not Received", notes: "bad" }));
  assert.equal(
    validateDisputeInput({ reasonCode: "13.1 Services Not Received", notes: "Stripe alert #9910" }),
    null,
  );

  assert.ok(
    validateManualOrderInput({
      traderId: "",
      product: "100K 2-Step Standard",
      grossAmount: 549,
      discountAmount: 0,
      txid: "WIRE-1001",
      note: "Manual order",
    }),
  );
  assert.ok(
    validateManualOrderInput({
      traderId: "trd-1",
      product: "100K 2-Step Standard",
      grossAmount: 549,
      discountAmount: 600,
      txid: "WIRE-1001",
      note: "Discount exceeds gross",
    }),
  );
  assert.equal(
    validateManualOrderInput({
      traderId: "trd-1",
      product: "100K 2-Step Standard",
      grossAmount: 549,
      discountAmount: 100,
      txid: "WIRE-1001",
      note: "Approved VIP bank wire settlement",
    }),
    null,
  );
});

test("product performance, PSP performance, trader summaries, filtering, and evidence bundle work end-to-end", () => {
  const orders = buildEnrichedOrders("apex-demo", SAMPLE_TRADERS, EMPTY_ORDERS_OPS, FIXED_NOW);

  const products = computeProductPerformance(orders);
  assert.ok(products.length > 0);
  assert.ok(products[0]!.netRevenueUsd >= products[products.length - 1]!.netRevenueUsd);

  const psps = computePspPerformance(orders);
  assert.equal(psps.length, 4);

  const traders = computeTraderPurchaseSummaries(orders);
  assert.equal(traders.length, SAMPLE_TRADERS.length);
  assert.ok(traders.some((t) => t.riskTier === "High"));

  const disputedOnly = filterAndSortOrders(orders, {
    tab: "disputed",
    query: "",
    method: "all",
    orderType: "all",
    product: "all",
    traderId: null,
    sortBy: "risk-first",
  });
  assert.ok(disputedOnly.length > 0);
  assert.ok(disputedOnly.every((o) => o.status === "disputed"));

  const evidence = buildChargebackEvidenceText(disputedOnly[0]!);
  assert.ok(evidence.includes("ACQUIRER CHARGEBACK REPRESENTMENT EVIDENCE PACKAGE"));
  assert.ok(evidence.includes(disputedOnly[0]!.id));
  assert.ok(evidence.includes("Trades Executed:"));
});

test("tax/VAT breakdown, invoice numbers, compliance holds, SLA breach, and duplicate-charge detection work accurately", () => {
  assert.equal(getVatRateForCountry("GB"), 20);
  assert.equal(getVatRateForCountry("DE"), 19);
  assert.equal(getVatRateForCountry("US"), 0);
  assert.equal(getVatRateForCountry("SG"), 0);

  const gbTax = computeTaxBreakdown(600, "GB");
  assert.equal(gbTax.subtotalUsd, 500);
  assert.equal(gbTax.taxAmountUsd, 100);
  assert.equal(gbTax.taxRatePct, 20);

  const usTax = computeTaxBreakdown(600, "US");
  assert.equal(usTax.subtotalUsd, 600);
  assert.equal(usTax.taxAmountUsd, 0);

  const orders = buildEnrichedOrders("apex-demo", SAMPLE_TRADERS, EMPTY_ORDERS_OPS, FIXED_NOW);
  assert.ok(orders.every((o) => o.invoiceNumber.startsWith("INV-2026-")));

  const held = orders.filter((o) => o.complianceHold?.active);
  assert.equal(held.length, 1);
  assert.ok(held[0]!.signals.some((s) => s.code === "compliance-hold"));

  const slaBreaches = orders.filter((o) => o.signals.some((s) => s.code === "sla-breach"));
  assert.equal(slaBreaches.length, 3);

  const duplicates = orders.filter((o) => o.signals.some((s) => s.code === "duplicate-charge"));
  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0]!.duplicateOfOrderId, "ORD-10422");

  const metrics = computeOrdersDeskMetrics(orders);
  assert.equal(metrics.complianceHoldCount, 1);
  assert.equal(metrics.slaBreachCount, 3);
  assert.equal(metrics.duplicateChargeCount, 1);
  assert.ok(metrics.totalTaxCollectedUsd > 0);
});

test("store-credit refund retains revenue margin vs cash refund outflow", () => {
  const cashRefundMargin = computeNetMargin(500, 14.8, 75, "clawed-back", "refunded", 500, "cash");
  assert.equal(cashRefundMargin, -14.8);

  const storeCreditMargin = computeNetMargin(500, 14.8, 75, "clawed-back", "refunded", 500, "store-credit");
  assert.equal(storeCreditMargin, 485.2);
});

test("coupon ROI, add-on attach rate, platform/date-range filters, new validators, and HTML tax invoice work", () => {
  const orders = buildEnrichedOrders("apex-demo", SAMPLE_TRADERS, EMPTY_ORDERS_OPS, FIXED_NOW);

  const coupons = computeCouponPerformance(orders);
  assert.ok(coupons.length > 0);
  assert.ok(coupons.some((c) => c.code === "FLASH35" && c.abuseFlaggedCount > 0));

  const addons = computeAddonPerformance(orders);
  assert.equal(addons.length, 4);
  assert.ok(addons.some((a) => a.ordersAttached > 0));

  const mt5Only = filterAndSortOrders(orders, {
    tab: "all",
    query: "",
    method: "all",
    orderType: "all",
    product: "all",
    platform: "MT5",
    dateRange: "7d",
    nowMs: FIXED_NOW,
    traderId: null,
    sortBy: "newest",
  });
  assert.ok(mt5Only.length > 0);
  assert.ok(mt5Only.every((o) => o.platform === "MT5"));
  assert.ok(mt5Only.every((o) => FIXED_NOW - Date.parse(o.createdAt) <= 7 * 86_400_000));

  assert.ok(validateComplianceHoldInput("no"));
  assert.equal(validateComplianceHoldInput("Requires secondary KYC verification"), null);

  const paidUntraded = orders.find((o) => o.status === "paid" && o.tradesExecuted === 0)!;
  assert.ok(
    validateSizeOrPlatformChangeInput({
      order: paidUntraded,
      targetProduct: paidUntraded.product,
      targetPlatform: paidUntraded.platform,
      reason: "Swap test",
      allowTradedOverride: false,
    }),
  );
  assert.equal(
    validateSizeOrPlatformChangeInput({
      order: paidUntraded,
      targetProduct: paidUntraded.product,
      targetPlatform: paidUntraded.platform === "MT5" ? "cTrader" : "MT5",
      reason: "Trader requested platform swap prior to trading",
      allowTradedOverride: false,
    }),
    null,
  );

  assert.ok(validateFreeRetryInput({ order: paidUntraded, reason: "no" }));
  assert.equal(validateFreeRetryInput({ order: paidUntraded, reason: "Finished in profit without breach" }), null);

  const invoiceHtml = buildOrderTaxInvoiceHtml(paidUntraded, "Apex Prop Desk");
  assert.ok(invoiceHtml.includes("<!DOCTYPE html>"));
  assert.ok(invoiceHtml.includes("Apex Prop Desk"));
  assert.ok(invoiceHtml.includes(paidUntraded.invoiceNumber));
  assert.ok(invoiceHtml.includes("VAT / Indirect Tax"));
  assert.ok(invoiceHtml.includes(paidUntraded.tosVersionHash));
});

test("multi-currency FX settlement, affiliate clawback ROI, and trader summary allocation rollups work accurately", () => {
  const gbpFx = computeSettlementFx(127, "Card", "GB");
  assert.equal(gbpFx.settlementCurrency, "GBP");
  assert.equal(gbpFx.settlementAmount, 100);
  assert.equal(gbpFx.fxRateToUsd, 1.27);

  const eurFx = computeSettlementFx(108, "Apple Pay", "DE");
  assert.equal(eurFx.settlementCurrency, "EUR");
  assert.equal(eurFx.settlementAmount, 100);
  assert.equal(eurFx.fxRateToUsd, 1.08);

  const usdcFx = computeSettlementFx(549, "Crypto", "GB");
  assert.equal(usdcFx.settlementCurrency, "USDC");
  assert.equal(usdcFx.settlementAmount, 549);

  const usdFx = computeSettlementFx(549, "Bank Wire", "GB");
  assert.equal(usdFx.settlementCurrency, "USD");
  assert.equal(usdFx.fxRateToUsd, 1.0);

  const orders = buildEnrichedOrders("apex-demo", SAMPLE_TRADERS, EMPTY_ORDERS_OPS, FIXED_NOW);
  const nonUsdOrder = orders.find((o) => o.settlementCurrency !== "USD");
  if (nonUsdOrder) {
    const html = buildOrderTaxInvoiceHtml(nonUsdOrder, "Apex Prop Desk");
    assert.ok(html.includes("Native Settlement FX"));
    assert.ok(html.includes(nonUsdOrder.settlementCurrency));
  }

  const affiliates = computeAffiliatePerformance(orders);
  assert.ok(affiliates.length > 0);
  assert.ok(affiliates[0]!.grossVolumeUsd >= affiliates[affiliates.length - 1]!.grossVolumeUsd);
  assert.ok(affiliates.every((a) => a.chargebackRatePct >= 0));

  const summaries = computeTraderPurchaseSummaries(orders);
  assert.ok(summaries.some((s) => s.activeAllocationUsd > 0));
  assert.ok(summaries.some((s) => s.complianceHoldCount > 0));
  assert.ok(summaries.some((s) => s.duplicateCount > 0));
});
