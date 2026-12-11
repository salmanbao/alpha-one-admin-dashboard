/**
 * PFaaS Prop Firm Core Benchmark Primitives — pure TypeScript domain logic
 * for country blocking, checkout add-ons/coupons/affiliates, rule versioning
 * & grandfathering diffs, and support canned reply macro interpolation.
 */

export interface CountryEligibilityResult {
  allowed: boolean;
  country: string;
  reason?: string;
  code?: "OFAC_SANCTIONED" | "REGULATORY_RESTRICTED";
}

export const RESTRICTED_COUNTRIES: Array<{
  name: string;
  iso: string;
  code: "OFAC_SANCTIONED" | "REGULATORY_RESTRICTED";
  reason: string;
}> = [
  { name: "North Korea", iso: "KP", code: "OFAC_SANCTIONED", reason: "OFAC comprehensive sanctions jurisdiction." },
  { name: "Iran", iso: "IR", code: "OFAC_SANCTIONED", reason: "OFAC comprehensive sanctions jurisdiction." },
  { name: "Syria", iso: "SY", code: "OFAC_SANCTIONED", reason: "OFAC comprehensive sanctions jurisdiction." },
  { name: "Cuba", iso: "CU", code: "OFAC_SANCTIONED", reason: "OFAC comprehensive sanctions jurisdiction." },
  { name: "Myanmar", iso: "MM", code: "OFAC_SANCTIONED", reason: "International AML/sanctions restriction." },
  { name: "Russia", iso: "RU", code: "REGULATORY_RESTRICTED", reason: "Payment rail & regulatory restriction." },
  { name: "Belarus", iso: "BY", code: "REGULATORY_RESTRICTED", reason: "Payment rail & regulatory restriction." },
];

export function checkCountryEligibility(
  countryInput: string,
  extraBlockedCountries: string[] = [],
): CountryEligibilityResult {
  const normalized = countryInput.trim().toLowerCase();
  if (!normalized) {
    return { allowed: false, country: "", reason: "Country of residence is required." };
  }

  for (const item of RESTRICTED_COUNTRIES) {
    if (
      normalized === item.name.toLowerCase() ||
      normalized === item.iso.toLowerCase() ||
      normalized.includes(item.name.toLowerCase())
    ) {
      return {
        allowed: false,
        country: item.name,
        code: item.code,
        reason: item.reason,
      };
    }
  }

  for (const extra of extraBlockedCountries) {
    const clean = extra.trim().toLowerCase();
    if (clean && (normalized === clean || normalized.includes(clean))) {
      return {
        allowed: false,
        country: extra.trim(),
        code: "REGULATORY_RESTRICTED",
        reason: "Blocked by prop firm compliance policy.",
      };
    }
  }

  return { allowed: true, country: countryInput.trim() };
}

export interface CheckoutAddonsSelection {
  split90: boolean;
  noTimeLimit: boolean;
  resetProtection: boolean;
}

export interface CheckoutBreakdown {
  basePriceUsd: number;
  addonsUsd: number;
  couponCode: string | null;
  discountPct: number;
  discountUsd: number;
  affiliateCode: string | null;
  subtotalUsd: number;
}

export const PROMO_COUPON_RATES: Record<string, number> = {
  APEX10: 0.1,
  VIP15: 0.15,
  RESET20: 0.2,
  MYSTERY25: 0.25,
};

export function calculateCheckoutBreakdown(
  basePriceUsd: number,
  addons: CheckoutAddonsSelection,
  couponInput = "",
  affiliateInput = "",
): CheckoutBreakdown {
  const addonPct =
    (addons.split90 ? 0.15 : 0) +
    (addons.noTimeLimit ? 0.1 : 0) +
    (addons.resetProtection ? 0.12 : 0);
  const addonsUsd = Number((basePriceUsd * addonPct).toFixed(2));
  const preDiscount = Number((basePriceUsd + addonsUsd).toFixed(2));

  const code = couponInput.trim().toUpperCase();
  const discountPct = PROMO_COUPON_RATES[code] ?? 0;
  const discountUsd = Number((preDiscount * discountPct).toFixed(2));
  const subtotalUsd = Number(Math.max(0, preDiscount - discountUsd).toFixed(2));

  const affiliateCode = affiliateInput.trim().toUpperCase() || null;

  return {
    basePriceUsd,
    addonsUsd,
    couponCode: discountPct > 0 ? code : null,
    discountPct: Math.round(discountPct * 100),
    discountUsd,
    affiliateCode,
    subtotalUsd,
  };
}

export type DrawdownBasis =
  | "static_balance"
  | "static_equity"
  | "trailing_eod"
  | "trailing_equity"
  | "trailing_balance";

export interface ChallengeRuleSpec {
  phases: 1 | 2 | 3;
  phase1TargetPct: number;
  phase2TargetPct: number;
  dailyLossPct: number;
  maxDrawdownPct: number;
  drawdownBasis: DrawdownBasis;
  consistencyMaxDayPct: number;
  minTradingDays: number;
  maxLotSize: number;
  newsTradingAllowed: boolean;
  weekendHoldingAllowed: boolean;
  eaAllowed: boolean;
  copyTradingAllowed: boolean;
  basePriceUsd: number;
  addonsEnabled: string[];
}

export interface RuleVersionDiffItem {
  field: string;
  label: string;
  previous: string;
  next: string;
}

const RULE_FIELD_LABELS: Record<keyof ChallengeRuleSpec, string> = {
  phases: "Evaluation Phases",
  phase1TargetPct: "Phase 1 Profit Target (%)",
  phase2TargetPct: "Phase 2 Profit Target (%)",
  dailyLossPct: "Daily Loss Limit (%)",
  maxDrawdownPct: "Max Drawdown (%)",
  drawdownBasis: "Drawdown Type",
  consistencyMaxDayPct: "Max Best-Day Consistency (%)",
  minTradingDays: "Minimum Trading Days",
  maxLotSize: "Max Lot Size",
  newsTradingAllowed: "News Trading",
  weekendHoldingAllowed: "Weekend Holding",
  eaAllowed: "Expert Advisors (EA)",
  copyTradingAllowed: "Copy Trading",
  basePriceUsd: "Base Fee ($)",
  addonsEnabled: "Checkout Add-ons",
};

function stringifyRuleValue(val: unknown): string {
  if (typeof val === "boolean") return val ? "Allowed" : "Prohibited";
  if (Array.isArray(val)) return val.join(", ") || "None";
  return String(val);
}

export function diffChallengeRuleSpecs(
  previous: ChallengeRuleSpec,
  next: ChallengeRuleSpec,
): RuleVersionDiffItem[] {
  const diffs: RuleVersionDiffItem[] = [];
  const keys = Object.keys(RULE_FIELD_LABELS) as Array<keyof ChallengeRuleSpec>;
  for (const key of keys) {
    const a = stringifyRuleValue(previous[key]);
    const b = stringifyRuleValue(next[key]);
    if (a !== b) {
      diffs.push({
        field: key,
        label: RULE_FIELD_LABELS[key],
        previous: a,
        next: b,
      });
    }
  }
  return diffs;
}

export interface SupportMacroTemplate {
  id: string;
  title: string;
  category: "payout" | "breach" | "kyc" | "account" | "rules";
  body: string;
}

export const DEFAULT_SUPPORT_MACROS: SupportMacroTemplate[] = [
  {
    id: "macro-payout-approved",
    title: "Payout Approved & Dispatched",
    category: "payout",
    body: "Hi {{trader_name}}, your payout request on account {{account_id}} has passed pre-approval trade review and been released to your selected settlement rail. Funds arrive within 2–12 hours.",
  },
  {
    id: "macro-breach-report",
    title: "Breach Incident & Exact Trade Explanation",
    category: "breach",
    body: "Hi {{trader_name}}, our automated risk log confirms account {{account_id}} crossed its drawdown threshold. You can view the exact causing trade, UTC timestamp, and reset options on your Breach Forensics page.",
  },
  {
    id: "macro-kyc-reupload",
    title: "KYC Document Re-upload Request",
    category: "kyc",
    body: "Hi {{trader_name}}, please upload a clear, uncropped photo of your government ID and a proof-of-address statement dated within the last 90 days via your Verification hub so we can complete your payout gate.",
  },
  {
    id: "macro-consistency-rule",
    title: "Consistency Rule Clarification",
    category: "rules",
    body: "Hi {{trader_name}}, under our consistency rule no single trading day may represent more than the program cap of total profit. Once additional profitable days reduce your best-day share below the threshold, payout eligibility unlocks automatically.",
  },
  {
    id: "macro-news-window",
    title: "High-Impact News Window Policy",
    category: "rules",
    body: "Hi {{trader_name}}, on funded accounts opening or closing trades within ±5 minutes of tier-1 red-folder news events is restricted. Evaluation accounts remain unrestricted unless specified in your rule version.",
  },
  {
    id: "macro-credentials-resent",
    title: "Broker Credentials Re-sent",
    category: "account",
    body: "Hi {{trader_name}}, we have re-dispatched the trading server, login ID, and password for account {{account_id}} to your verified email and refreshed your Platform Credentials tab.",
  },
  {
    id: "macro-reset-discount",
    title: "10% Reset Offer After Breach",
    category: "account",
    body: "Hi {{trader_name}}, you are eligible for a discounted reset on account {{account_id}} using code APEX10 at checkout or directly via the 1-click reset button on your Breach Report page.",
  },
  {
    id: "macro-risk-escalation",
    title: "Escalated to Risk & Compliance Desk",
    category: "breach",
    body: "Hi {{trader_name}}, ticket {{ticket_id}} has been escalated to our senior Risk & Compliance desk for manual execution-log review. We will respond with our full findings within 4 business hours.",
  },
];

export function interpolateSupportMacro(
  templateBody: string,
  ctx: { traderName?: string; accountId?: string; ticketId?: string },
): string {
  return templateBody
    .replaceAll("{{trader_name}}", ctx.traderName?.trim() || "Trader")
    .replaceAll("{{account_id}}", ctx.accountId?.trim() || "your account")
    .replaceAll("{{ticket_id}}", ctx.ticketId?.trim() || "this ticket");
}
