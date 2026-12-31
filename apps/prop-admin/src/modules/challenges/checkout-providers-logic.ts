/**
 * Checkout Providers — Pure Domain Logic, MID Risk & Smart Routing Simulator
 *
 * SSR-safe, zero React or browser globals, zero `Math.random()`.
 * Powers Visa VAMP chargeback / monthly cap monitoring, geo & ticket-size
 * smart payment routing with soft-decline cascading, crypto partial-pay
 * tolerance evaluation, blended fee economics, card surcharge compliance,
 * and CSV exports for `?view=checkout-providers`.
 */

import type {
  CryptoPartialPayCase,
  TenantCheckoutMethodConfig,
} from "@pfaas/platform-core";

/* ------------------------------------------------------------------ */
/* Types & Seeds                                                       */
/* ------------------------------------------------------------------ */

export type MidStatus = "active" | "draining" | "halted";
export type RoutingRegion =
  | "ALL"
  | "EU"
  | "UK"
  | "US"
  | "APAC"
  | "LATAM"
  | "HIGH_RISK";

export interface AcquirerMidRecord {
  id: string;
  name: string;
  processor: string;
  regions: string[];
  status: MidStatus;
  weightPct: number;
  monthlyVolumeCapUsd: number;
  monthlyVolumeUsedUsd: number;
  approvalRatePct: number;
  threeDsFrictionlessPct: number;
  chargebackRatioPct: number;
  rollingReservePct: number;
  reserveHeldUsd: number;
  avgLatencyMs: number;
  feePct: number;
  fixedFeeUsd: number;
  lastWebhookAt: string;
}

export interface SmartRoutingRule {
  id: string;
  name: string;
  enabled: boolean;
  region: RoutingRegion;
  minAmountUsd: number;
  maxAmountUsd: number;
  preferredRail: "card" | "crypto" | "bank";
  targetMidId: string;
  force3ds: boolean;
  notes: string;
}

export interface CryptoTriagePolicy {
  autoWaiveUnderUsd: number;
  manualReviewUpToUsd: number;
  quoteExpiryMinutes: number;
  autoRefundOverpayAboveUsd: number;
}

export interface CheckoutOpsAuditItem {
  id: string;
  action: string;
  summary: string;
  actor: string;
  at: string;
  severity: "info" | "warning" | "critical";
}

export const SEED_ACQUIRER_MIDS: AcquirerMidRecord[] = [
  {
    id: "MID-CKO-EU",
    name: "Checkout.com EU / UK Primary",
    processor: "Checkout.com",
    regions: ["EU", "UK"],
    status: "active",
    weightPct: 55,
    monthlyVolumeCapUsd: 1500000,
    monthlyVolumeUsedUsd: 1170000,
    approvalRatePct: 91.4,
    threeDsFrictionlessPct: 74,
    chargebackRatioPct: 0.42,
    rollingReservePct: 5,
    reserveHeldUsd: 58500,
    avgLatencyMs: 310,
    feePct: 2.65,
    fixedFeeUsd: 0.25,
    lastWebhookAt: "2026-12-31T01:48:00.000Z",
  },
  {
    id: "MID-NUVEI-US",
    name: "Nuvei High-Risk Global",
    processor: "Nuvei",
    regions: ["US", "APAC", "LATAM"],
    status: "active",
    weightPct: 30,
    monthlyVolumeCapUsd: 1000000,
    monthlyVolumeUsedUsd: 890000,
    approvalRatePct: 84.8,
    threeDsFrictionlessPct: 58,
    chargebackRatioPct: 0.71,
    rollingReservePct: 10,
    reserveHeldUsd: 89000,
    avgLatencyMs: 420,
    feePct: 3.45,
    fixedFeeUsd: 0.35,
    lastWebhookAt: "2026-12-31T01:46:00.000Z",
  },
  {
    id: "MID-NMI-ALT",
    name: "NMI / PayOp Failover",
    processor: "NMI",
    regions: ["ALL"],
    status: "active",
    weightPct: 15,
    monthlyVolumeCapUsd: 750000,
    monthlyVolumeUsedUsd: 255000,
    approvalRatePct: 81.2,
    threeDsFrictionlessPct: 52,
    chargebackRatioPct: 0.31,
    rollingReservePct: 8,
    reserveHeldUsd: 20400,
    avgLatencyMs: 540,
    feePct: 3.75,
    fixedFeeUsd: 0.3,
    lastWebhookAt: "2026-12-31T01:40:00.000Z",
  },
  {
    id: "MID-M2P-CRYPTO",
    name: "Match2Pay / Confirmo Crypto",
    processor: "Match2Pay",
    regions: ["ALL", "HIGH_RISK"],
    status: "active",
    weightPct: 100,
    monthlyVolumeCapUsd: 2000000,
    monthlyVolumeUsedUsd: 820000,
    approvalRatePct: 96.5,
    threeDsFrictionlessPct: 100,
    chargebackRatioPct: 0,
    rollingReservePct: 0,
    reserveHeldUsd: 0,
    avgLatencyMs: 185,
    feePct: 0.85,
    fixedFeeUsd: 0,
    lastWebhookAt: "2026-12-31T01:50:00.000Z",
  },
];

export const SEED_ROUTING_RULES: SmartRoutingRule[] = [
  {
    id: "rt-eu-uk",
    name: "EU / UK Cards → Checkout.com",
    enabled: true,
    region: "EU",
    minAmountUsd: 0,
    maxAmountUsd: 25000,
    preferredRail: "card",
    targetMidId: "MID-CKO-EU",
    force3ds: false,
    notes: "Primary low-fee acquirer with strong PSD2 frictionless rate.",
  },
  {
    id: "rt-us-cards",
    name: "US Cards → Nuvei High-Risk",
    enabled: true,
    region: "US",
    minAmountUsd: 0,
    maxAmountUsd: 25000,
    preferredRail: "card",
    targetMidId: "MID-NUVEI-US",
    force3ds: true,
    notes: "Dedicated US prop-firm descriptor & dispute shield.",
  },
  {
    id: "rt-high-ticket",
    name: "High-Ticket >= $1,000 → Force 3DS2",
    enabled: true,
    region: "ALL",
    minAmountUsd: 1000,
    maxAmountUsd: 25000,
    preferredRail: "card",
    targetMidId: "MID-CKO-EU",
    force3ds: true,
    notes: "Shifts chargeback liability to issuing bank on large evaluations.",
  },
  {
    id: "rt-high-risk-geo",
    name: "High-Risk GEOs → Crypto Only",
    enabled: true,
    region: "HIGH_RISK",
    minAmountUsd: 0,
    maxAmountUsd: 50000,
    preferredRail: "crypto",
    targetMidId: "MID-M2P-CRYPTO",
    force3ds: false,
    notes: "Eliminates card chargeback exposure in elevated-fraud corridors.",
  },
];

export const DEFAULT_CRYPTO_TRIAGE_POLICY: CryptoTriagePolicy = {
  autoWaiveUnderUsd: 5,
  manualReviewUpToUsd: 50,
  quoteExpiryMinutes: 20,
  autoRefundOverpayAboveUsd: 10,
};

const SOFT_DECLINES = new Set([
  "do_not_honor",
  "issuer_timeout",
  "try_again_later",
  "insufficient_funds_retry",
]);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function roundTo(v: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(v * f) / f;
}

export function deterministicProbeLatency(methodId: string): number {
  let h = 0;
  for (let i = 0; i < methodId.length; i++) {
    h = (h * 31 + methodId.charCodeAt(i)) >>> 0;
  }
  return 110 + (h % 290);
}

/* ------------------------------------------------------------------ */
/* MID Health & Visa VAMP Monitoring                                   */
/* ------------------------------------------------------------------ */

export interface MidHealthResult {
  capUtilizationPct: number;
  chargebackRisk: "healthy" | "watch" | "vamp_breach";
  capRisk: "healthy" | "near_cap" | "exhausted";
  alerts: string[];
}

export function evaluateMidHealth(mid: AcquirerMidRecord): MidHealthResult {
  const capUtilizationPct =
    mid.monthlyVolumeCapUsd > 0
      ? Math.min(
          100,
          Math.round((mid.monthlyVolumeUsedUsd / mid.monthlyVolumeCapUsd) * 100),
        )
      : 0;

  const chargebackRisk: MidHealthResult["chargebackRisk"] =
    mid.chargebackRatioPct >= 0.9
      ? "vamp_breach"
      : mid.chargebackRatioPct >= 0.65
        ? "watch"
        : "healthy";

  const capRisk: MidHealthResult["capRisk"] =
    capUtilizationPct >= 98
      ? "exhausted"
      : capUtilizationPct >= 85
        ? "near_cap"
        : "healthy";

  const alerts: string[] = [];
  if (chargebackRisk === "vamp_breach") {
    alerts.push(
      `Visa VAMP breach (${mid.chargebackRatioPct.toFixed(2)}% >= 0.90%) — halt & drain immediately.`,
    );
  } else if (chargebackRisk === "watch") {
    alerts.push(
      `VAMP watch (${mid.chargebackRatioPct.toFixed(2)}% >= 0.65%) — shift traffic to lower-risk MID.`,
    );
  }
  if (capRisk === "exhausted") {
    alerts.push(`Monthly processing cap exhausted (${capUtilizationPct}%).`);
  } else if (capRisk === "near_cap") {
    alerts.push(`Approaching monthly processing cap (${capUtilizationPct}%).`);
  }
  if (mid.status === "halted") {
    alerts.push("MID circuit breaker halted.");
  }

  return { capUtilizationPct, chargebackRisk, capRisk, alerts };
}

/* ------------------------------------------------------------------ */
/* Smart Geo / Ticket Routing & Soft-Decline Cascade Simulator         */
/* ------------------------------------------------------------------ */

export interface SmartRoutingSimulationResult {
  matchedRuleName: string;
  preferredRail: "card" | "crypto" | "bank";
  force3ds: boolean;
  primaryMidName: string;
  fallbackMidName: string | null;
  shouldCascade: boolean;
  failoverTriggered: boolean;
  reason: string;
}

export function simulateSmartPaymentRouting(params: {
  region: RoutingRegion;
  amountUsd: number;
  declineCode: string;
  cascadeEnabled: boolean;
  mids: AcquirerMidRecord[];
  rules: SmartRoutingRule[];
}): SmartRoutingSimulationResult {
  const matched =
    params.rules.find(
      (r) =>
        r.enabled &&
        r.region === params.region &&
        params.amountUsd >= r.minAmountUsd &&
        params.amountUsd <= r.maxAmountUsd,
    ) ??
    params.rules.find(
      (r) =>
        r.enabled &&
        r.region === "ALL" &&
        params.amountUsd >= r.minAmountUsd &&
        params.amountUsd <= r.maxAmountUsd,
    ) ??
    null;

  const usableMids = params.mids.filter((m) => {
    const h = evaluateMidHealth(m);
    return m.status === "active" && h.capRisk !== "exhausted";
  });

  let primaryMid = matched
    ? params.mids.find((m) => m.id === matched.targetMidId) ?? usableMids[0]
    : [...usableMids].sort((a, b) => b.weightPct - a.weightPct)[0];

  let failoverTriggered = false;
  if (
    primaryMid &&
    (primaryMid.status !== "active" ||
      evaluateMidHealth(primaryMid).capRisk === "exhausted")
  ) {
    const alt = usableMids.find((m) => m.id !== primaryMid!.id);
    if (alt) {
      failoverTriggered = true;
      primaryMid = alt;
    }
  }

  const fallbackMid =
    usableMids.find((m) => m.id !== primaryMid?.id) ?? null;

  const isSoft = SOFT_DECLINES.has(params.declineCode);
  const shouldCascade =
    params.cascadeEnabled && isSoft && Boolean(fallbackMid);

  let reason = "";
  if (!primaryMid) {
    reason = "No active MID with available monthly cap.";
  } else if (failoverTriggered) {
    reason = `Primary MID unavailable/exhausted — auto-failed over to ${primaryMid.name}.`;
  } else if (!isSoft) {
    reason = `Hard decline (${params.declineCode}) — circuit halt enforced to protect MID reputation.`;
  } else if (!params.cascadeEnabled) {
    reason = `Soft decline (${params.declineCode}), but Auto-Cascade is disabled.`;
  } else if (fallbackMid) {
    reason = `Soft decline (${params.declineCode}) — cascading retry to ${fallbackMid.name} within 1.5s.`;
  } else {
    reason = `Soft decline (${params.declineCode}), but no secondary active MID available.`;
  }

  return {
    matchedRuleName: matched?.name ?? "Default weighted routing",
    preferredRail: matched?.preferredRail ?? "card",
    force3ds: matched?.force3ds ?? params.amountUsd >= 1000,
    primaryMidName: primaryMid?.name ?? "None available",
    fallbackMidName: fallbackMid?.name ?? null,
    shouldCascade,
    failoverTriggered,
    reason,
  };
}

/* ------------------------------------------------------------------ */
/* Crypto Partial-Pay Policy Evaluation                                */
/* ------------------------------------------------------------------ */

export interface CryptoPolicyEvaluation {
  diffUsd: number;
  absDiffUsd: number;
  recommendation:
    | "auto_waive"
    | "manual_approval"
    | "reject_shortfall"
    | "refund_overpay"
    | "late_force_provision";
  label: string;
}

export function evaluateCryptoCasePolicy(
  item: CryptoPartialPayCase,
  policy: CryptoTriagePolicy,
): CryptoPolicyEvaluation {
  const diffUsd = roundTo(item.receivedUsd - item.expectedUsd, 2);
  const absDiffUsd = Math.abs(diffUsd);

  if (item.issueType === "late_confirmation") {
    return {
      diffUsd,
      absDiffUsd,
      recommendation: "late_force_provision",
      label: "Verify rate & force-provision",
    };
  }

  if (item.issueType === "overpayment") {
    if (diffUsd >= policy.autoRefundOverpayAboveUsd) {
      return {
        diffUsd,
        absDiffUsd,
        recommendation: "refund_overpay",
        label: `Refund $${absDiffUsd.toFixed(2)} + provision`,
      };
    }
    return {
      diffUsd,
      absDiffUsd,
      recommendation: "auto_waive",
      label: "Credit dust & provision",
    };
  }

  if (absDiffUsd <= policy.autoWaiveUnderUsd) {
    return {
      diffUsd,
      absDiffUsd,
      recommendation: "auto_waive",
      label: `Auto-waive <= $${policy.autoWaiveUnderUsd}`,
    };
  }
  if (absDiffUsd <= policy.manualReviewUpToUsd) {
    return {
      diffUsd,
      absDiffUsd,
      recommendation: "manual_approval",
      label: "Manual approval required",
    };
  }
  return {
    diffUsd,
    absDiffUsd,
    recommendation: "reject_shortfall",
    label: "Hold — shortfall exceeds cap",
  };
}

/* ------------------------------------------------------------------ */
/* Economics, Compliance & CSV                                         */
/* ------------------------------------------------------------------ */

export interface CheckoutEconomicsSummary {
  blendedFeePct: number;
  sampleProcessingCostUsd: number;
  surchargeOffsetUsd: number;
  netCostOnSampleUsd: number;
  totalReserveHeldUsd: number;
  weightedApprovalRatePct: number;
  vampAlertCount: number;
  nearCapMidCount: number;
}

export function computeCheckoutEconomics(
  methods: TenantCheckoutMethodConfig[],
  mids: AcquirerMidRecord[],
  sampleTicketUsd = 549,
): CheckoutEconomicsSummary {
  const activeMethods = methods.filter(
    (m) => m.platformProvisioned && m.firmEnabledForTraders,
  );
  const blendedFeePct =
    activeMethods.length > 0
      ? roundTo(
          activeMethods.reduce((s, m) => s + m.platformFeePct, 0) /
            activeMethods.length,
          2,
        )
      : 0;
  const avgFixed =
    activeMethods.length > 0
      ? activeMethods.reduce((s, m) => s + m.fixedFeeUsd, 0) /
        activeMethods.length
      : 0;
  const sampleProcessingCostUsd = roundTo(
    (sampleTicketUsd * blendedFeePct) / 100 + avgFixed,
    2,
  );
  const avgSurchargePct =
    activeMethods.length > 0
      ? activeMethods.reduce(
          (s, m) => s + (m.passFeeToTrader ? m.traderFeeSurchargePct : 0),
          0,
        ) / activeMethods.length
      : 0;
  const surchargeOffsetUsd = roundTo(
    (sampleTicketUsd * avgSurchargePct) / 100,
    2,
  );
  const netCostOnSampleUsd = roundTo(
    Math.max(0, sampleProcessingCostUsd - surchargeOffsetUsd),
    2,
  );

  const totalReserveHeldUsd = mids.reduce((s, m) => s + m.reserveHeldUsd, 0);
  const activeMids = mids.filter((m) => m.status === "active");
  const totalVol = activeMids.reduce(
    (s, m) => s + Math.max(1, m.monthlyVolumeUsedUsd),
    0,
  );
  const weightedApprovalRatePct =
    activeMids.length > 0
      ? roundTo(
          activeMids.reduce(
            (s, m) => s + m.approvalRatePct * Math.max(1, m.monthlyVolumeUsedUsd),
            0,
          ) / totalVol,
          1,
        )
      : 0;

  let vampAlertCount = 0;
  let nearCapMidCount = 0;
  for (const m of mids) {
    const h = evaluateMidHealth(m);
    if (h.chargebackRisk !== "healthy") vampAlertCount += 1;
    if (h.capRisk !== "healthy") nearCapMidCount += 1;
  }

  return {
    blendedFeePct,
    sampleProcessingCostUsd,
    surchargeOffsetUsd,
    netCostOnSampleUsd,
    totalReserveHeldUsd,
    weightedApprovalRatePct,
    vampAlertCount,
    nearCapMidCount,
  };
}

export function validateMethodCustomization(params: {
  methodId: string;
  passFeeToTrader: boolean;
  surchargePct: number;
}): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (params.passFeeToTrader) {
    if (!Number.isFinite(params.surchargePct) || params.surchargePct < 0) {
      errors.push("Surcharge percentage cannot be negative.");
    } else if (params.surchargePct > 10) {
      errors.push("Surcharge percentage cannot exceed 10%.");
    } else if (
      params.surchargePct > 3 &&
      /card|apple|google/i.test(params.methodId)
    ) {
      warnings.push(
        "Card surcharges above 3% risk violating Visa/Mastercard caps and EU PSD2 rules.",
      );
    }
  }

  return { errors, warnings };
}

export function buildCheckoutProvidersCsvRows(
  methods: TenantCheckoutMethodConfig[],
  mids: AcquirerMidRecord[],
): Record<string, string | number>[] {
  const rows: Record<string, string | number>[] = methods.map((m) => ({
    Record: "Payment Method",
    ID: m.methodId,
    Name: m.customLabel ?? m.methodId,
    Processor: m.processorName,
    Status: !m.platformProvisioned
      ? "Not Provisioned"
      : m.firmEnabledForTraders
        ? "Enabled"
        : "Disabled",
    "Fee (%)": m.platformFeePct,
    "Fixed ($)": m.fixedFeeUsd,
    "CB Ratio (%)": "—",
    "Cap Used (%)": "—",
    "Reserve ($)": "—",
  }));
  for (const mid of mids) {
    const h = evaluateMidHealth(mid);
    rows.push({
      Record: "Acquirer MID",
      ID: mid.id,
      Name: mid.name,
      Processor: mid.processor,
      Status: mid.status,
      "Fee (%)": mid.feePct,
      "Fixed ($)": mid.fixedFeeUsd,
      "CB Ratio (%)": mid.chargebackRatioPct,
      "Cap Used (%)": h.capUtilizationPct,
      "Reserve ($)": mid.reserveHeldUsd,
    });
  }
  return rows;
}
