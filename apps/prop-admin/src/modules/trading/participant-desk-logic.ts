import type {
  Affiliate,
  Breach,
  KycRecord,
  Payout,
  Position,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export const DEFAULT_MAX_ALLOCATION_CAP_USD = 400_000;

export const PRESET_PARTICIPANT_TAGS = [
  "VIP",
  "Scaling Eligible",
  "Consistent Earner",
  "Watchlist",
  "Copy-Ring Risk",
  "News Trader",
  "Chargeback Alert",
  "Manual Payout Review",
] as const;

export const RESTRICTED_JURISDICTIONS: Record<string, string> = {
  KP: "OFAC comprehensive sanctions (North Korea)",
  IR: "OFAC comprehensive sanctions (Iran)",
  SY: "OFAC comprehensive sanctions (Syria)",
  CU: "OFAC restricted jurisdiction (Cuba)",
};

export type TaxFormType = "W-9" | "W-8BEN";
export type TaxFormStatus = "verified" | "pending" | "expired" | "missing";
export type KycNormalizedStatus = "verified" | "pending" | "rejected" | "missing";
export type RiskTier = "low" | "elevated" | "high" | "critical";
export type CohortTabId =
  | "all"
  | "funded"
  | "kyc-blocker"
  | "high-risk"
  | "payout-hold"
  | "cap-alert"
  | "restricted";

export type ParticipantSortField =
  | "equity"
  | "totalPnl"
  | "allocation"
  | "riskScore"
  | "accounts"
  | "paidOut"
  | "name"
  | "joinedAt";

export type BlacklistScope = "identity" | "ip-device" | "payout-rail";

export interface PayoutHoldRecord {
  active: boolean;
  reason: string;
  until?: string;
  setAt: string;
  setBy: string;
}

export interface BlacklistRecord {
  active: boolean;
  reason: string;
  scopes: BlacklistScope[];
  setAt: string;
  setBy: string;
}

export interface ParticipantCrmNote {
  id: string;
  body: string;
  author: string;
  at: string;
  category: "risk" | "compliance" | "support" | "finance";
}

export interface ParticipantGovernanceOverride {
  tags?: string[];
  payoutHold?: PayoutHoldRecord;
  blacklisted?: BlacklistRecord;
  allocationCapUsd?: number;
  taxFormOverride?: TaxFormStatus;
  affiliateCodeOverride?: string;
  notes?: ParticipantCrmNote[];
}

export interface EnrichedParticipant {
  trader: Trader;
  effectiveStatus: Trader["status"];
  accounts: TradingAccount[];
  accountCount: number;
  activeAccountCount: number;
  fundedAccountCount: number;
  accountLogins: string[];
  openPositionCount: number;
  fundedAllocationUsd: number;
  totalAccountCapitalUsd: number;
  allocationCapUsd: number;
  allocationUtilizationPct: number;
  isCapWarning: boolean;
  isCapExceeded: boolean;
  kycRecord?: KycRecord;
  kycStatus: KycNormalizedStatus;
  taxFormType: TaxFormType;
  taxFormStatus: TaxFormStatus;
  openBreachCount: number;
  criticalBreachCount: number;
  totalBreachCount: number;
  totalPaidOutUsd: number;
  pendingPayoutCount: number;
  pendingPayoutUsd: number;
  payoutHold?: PayoutHoldRecord;
  blacklisted?: BlacklistRecord;
  payoutEligible: boolean;
  payoutBlockers: string[];
  riskScore: number;
  riskTier: RiskTier;
  fraudSignals: string[];
  tags: string[];
  affiliateCode?: string;
  notes: ParticipantCrmNote[];
}

export interface ParticipantCohortMetrics {
  totalParticipants: number;
  activeCount: number;
  fundedCount: number;
  suspendedOrBreachedCount: number;
  totalFundedAllocationUsd: number;
  capAlertCount: number;
  kycVerifiedCount: number;
  kycVerifiedPct: number;
  complianceBlockerCount: number;
  highRiskCount: number;
  payoutHoldCount: number;
  blacklistedCount: number;
  totalPaidOutUsd: number;
}

export interface ParticipantFilterState {
  cohort: CohortTabId;
  status: string;
  phase: string;
  country: string;
  kyc: string;
  risk: string;
  tag: string;
  query: string;
  sortBy: ParticipantSortField;
  sortDir: "asc" | "desc";
}

function unsignedHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function normalizeKycStatus(raw?: string): KycNormalizedStatus {
  if (!raw) return "missing";
  if (raw === "approved" || raw === "verified") return "verified";
  if (raw === "rejected" || raw === "failed") return "rejected";
  if (
    raw === "pending" ||
    raw === "in-review" ||
    raw === "in_review" ||
    raw === "review" ||
    raw === "info-requested"
  ) {
    return "pending";
  }
  return "missing";
}

export function resolveTaxFormType(country: string): TaxFormType {
  return country.toUpperCase() === "US" ? "W-9" : "W-8BEN";
}

export function deriveSeedTaxFormStatus(
  traderId: string,
  kycStatus: KycNormalizedStatus,
  hasFundedOrPayout: boolean,
): TaxFormStatus {
  const seed = unsignedHash(`${traderId}:tax`);
  if (kycStatus === "missing" || kycStatus === "rejected") {
    return hasFundedOrPayout ? "pending" : "missing";
  }
  if (kycStatus === "pending") {
    return seed % 3 === 0 ? "missing" : "pending";
  }
  const bucket = seed % 10;
  if (bucket === 0) return "expired";
  if (bucket === 1 || bucket === 2) return "pending";
  return "verified";
}

export function computeParticipantProfile(input: {
  trader: Trader;
  effectiveStatus: Trader["status"];
  accounts: TradingAccount[];
  positions: Position[];
  kycRecord?: KycRecord;
  effectiveKycStatus?: string;
  breaches: Breach[];
  payouts: Payout[];
  affiliates: Affiliate[];
  governance?: ParticipantGovernanceOverride;
}): EnrichedParticipant {
  const {
    trader,
    effectiveStatus,
    accounts,
    positions,
    kycRecord,
    effectiveKycStatus,
    breaches,
    payouts,
    affiliates,
    governance,
  } = input;

  const seed = unsignedHash(trader.id);

  const activeAccounts = accounts.filter(
    (a) => a.status === "active" || a.status === "in-progress" || a.status === "passed",
  );
  const fundedAccounts = accounts.filter(
    (a) => (a.phase === "funded" || a.type === "funded") && a.status !== "breached" && a.status !== "blocked",
  );

  // Sum funded capital; if trader is marked funded with no active funded account row yet, use accountBalance.
  const fundedAllocationUsd =
    fundedAccounts.length > 0
      ? fundedAccounts.reduce((sum, a) => sum + Math.max(a.balance, a.equity), 0)
      : trader.challengePhase === "funded" && effectiveStatus === "active"
        ? Math.max(0, trader.accountBalance)
        : 0;

  const totalAccountCapitalUsd =
    accounts.length > 0
      ? accounts.reduce((sum, a) => sum + Math.max(a.balance, 0), 0)
      : Math.max(0, trader.accountBalance);

  const allocationCapUsd = governance?.allocationCapUsd ?? DEFAULT_MAX_ALLOCATION_CAP_USD;
  const allocationUtilizationPct =
    allocationCapUsd > 0 ? Math.round((fundedAllocationUsd / allocationCapUsd) * 100) : 0;
  const isCapWarning = allocationUtilizationPct >= 80 && allocationUtilizationPct <= 100;
  const isCapExceeded = allocationUtilizationPct > 100;

  const kycStatus = normalizeKycStatus(effectiveKycStatus ?? kycRecord?.status);
  const taxFormType = resolveTaxFormType(trader.country);

  const totalPaidOutUsd = payouts
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.amount, 0);
  const pendingPayouts = payouts.filter(
    (p) => p.status === "pending" || p.status === "approved" || p.status === "processing",
  );
  const pendingPayoutCount = pendingPayouts.length;
  const pendingPayoutUsd = pendingPayouts.reduce((sum, p) => sum + p.amount, 0);

  const taxFormStatus: TaxFormStatus =
    governance?.taxFormOverride ??
    deriveSeedTaxFormStatus(
      trader.id,
      kycStatus,
      fundedAccounts.length > 0 || payouts.length > 0,
    );

  const openBreaches = breaches.filter((b) => b.status === "open");
  const criticalBreaches = openBreaches.filter((b) => b.severity === "critical");

  const payoutHold = governance?.payoutHold?.active ? governance.payoutHold : undefined;
  const blacklisted = governance?.blacklisted?.active ? governance.blacklisted : undefined;

  // Deterministic behavioral / fraud telemetry signals
  const fraudSignals: string[] = [];
  if (blacklisted) {
    fraudSignals.push("Permanent compliance blacklist active");
  }
  if (criticalBreaches.length > 0) {
    fraudSignals.push(`${criticalBreaches.length} open critical breach(es)`);
  }
  if (seed % 7 === 0) {
    fraudSignals.push("Shared IP subnet detected across 2 logins");
  }
  if (seed % 11 === 0) {
    fraudSignals.push("Synchronized lot timing (<400ms copy-ring signal)");
  }
  if (seed % 13 === 0) {
    fraudSignals.push("Cardholder / KYC billing name review");
  }
  if (isCapExceeded) {
    fraudSignals.push(`Funded capital exceeds ${Math.round(allocationCapUsd / 1000)}k firm cap`);
  }

  // Risk score 0–100 (higher = riskier)
  let riskScore = 12 + (seed % 19);
  riskScore += openBreaches.length * 18;
  riskScore += criticalBreaches.length * 14;
  if (effectiveStatus === "breached") riskScore += 18;
  if (effectiveStatus === "suspended") riskScore += 22;
  if (kycStatus === "rejected") riskScore += 25;
  if (seed % 7 === 0) riskScore += 24;
  if (seed % 11 === 0) riskScore += 26;
  if (seed % 13 === 0) riskScore += 20;
  if (payoutHold) riskScore += 18;
  if (isCapExceeded) riskScore += 15;
  if (blacklisted) riskScore = 98;
  riskScore = Math.max(0, Math.min(100, riskScore));

  const riskTier: RiskTier =
    riskScore >= 80
      ? "critical"
      : riskScore >= 60
        ? "high"
        : riskScore >= 35
          ? "elevated"
          : "low";

  // Seed behavioral tags merged with operator-managed tags
  const seedTags: string[] = [];
  if (fundedAllocationUsd >= 100_000 || totalPaidOutUsd >= 10_000) {
    seedTags.push("VIP");
  }
  if (trader.challengePhase === "funded" && trader.winRate >= 52 && trader.totalPnl > 0) {
    seedTags.push("Scaling Eligible");
  }
  if (seed % 11 === 0) {
    seedTags.push("Copy-Ring Risk");
  }
  if (seed % 13 === 0) {
    seedTags.push("Chargeback Alert");
  }
  if (seed % 9 === 0 && !seedTags.includes("Copy-Ring Risk")) {
    seedTags.push("News Trader");
  }
  if (riskTier === "high" || riskTier === "critical") {
    seedTags.push("Watchlist");
  }

  const tags =
    governance?.tags !== undefined
      ? governance.tags
      : Array.from(new Set(seedTags));

  // Payout eligibility gate checks
  const payoutBlockers: string[] = [];
  if (blacklisted) payoutBlockers.push("Participant blacklisted");
  if (effectiveStatus === "suspended") payoutBlockers.push("Account suspended");
  if (payoutHold) payoutBlockers.push(`Payout hold: ${payoutHold.reason}`);
  if (kycStatus !== "verified") payoutBlockers.push(`KYC ${kycStatus}`);
  if (taxFormStatus !== "verified") payoutBlockers.push(`${taxFormType} ${taxFormStatus}`);
  if (criticalBreaches.length > 0) payoutBlockers.push("Open critical breach");

  const payoutEligible = payoutBlockers.length === 0;

  // Deterministic affiliate attribution for ~45% of participants
  const affiliateCode =
    governance?.affiliateCodeOverride ??
    (affiliates.length > 0 && seed % 2 === 0
      ? affiliates[seed % affiliates.length]?.code
      : undefined);

  const notes = governance?.notes ?? [];

  return {
    trader,
    effectiveStatus,
    accounts,
    accountCount: accounts.length,
    activeAccountCount: activeAccounts.length,
    fundedAccountCount: fundedAccounts.length,
    accountLogins: accounts.map((a) => a.login),
    openPositionCount: positions.length,
    fundedAllocationUsd,
    totalAccountCapitalUsd,
    allocationCapUsd,
    allocationUtilizationPct,
    isCapWarning,
    isCapExceeded,
    kycRecord,
    kycStatus,
    taxFormType,
    taxFormStatus,
    openBreachCount: openBreaches.length,
    criticalBreachCount: criticalBreaches.length,
    totalBreachCount: breaches.length,
    totalPaidOutUsd,
    pendingPayoutCount,
    pendingPayoutUsd,
    payoutHold,
    blacklisted,
    payoutEligible,
    payoutBlockers,
    riskScore,
    riskTier,
    fraudSignals,
    tags,
    affiliateCode,
    notes,
  };
}

export function computeParticipantCohortMetrics(
  profiles: EnrichedParticipant[],
): ParticipantCohortMetrics {
  const totalParticipants = profiles.length;
  let activeCount = 0;
  let fundedCount = 0;
  let suspendedOrBreachedCount = 0;
  let totalFundedAllocationUsd = 0;
  let capAlertCount = 0;
  let kycVerifiedCount = 0;
  let complianceBlockerCount = 0;
  let highRiskCount = 0;
  let payoutHoldCount = 0;
  let blacklistedCount = 0;
  let totalPaidOutUsd = 0;

  for (const p of profiles) {
    if (p.effectiveStatus === "active") activeCount += 1;
    if (p.trader.challengePhase === "funded" || p.fundedAccountCount > 0) fundedCount += 1;
    if (p.effectiveStatus === "suspended" || p.effectiveStatus === "breached" || p.blacklisted) {
      suspendedOrBreachedCount += 1;
    }
    totalFundedAllocationUsd += p.fundedAllocationUsd;
    if (p.isCapWarning || p.isCapExceeded) capAlertCount += 1;
    if (p.kycStatus === "verified") kycVerifiedCount += 1;
    if (p.kycStatus !== "verified" || p.taxFormStatus !== "verified") {
      complianceBlockerCount += 1;
    }
    if (p.riskTier === "high" || p.riskTier === "critical") highRiskCount += 1;
    if (p.payoutHold) payoutHoldCount += 1;
    if (p.blacklisted) blacklistedCount += 1;
    totalPaidOutUsd += p.totalPaidOutUsd;
  }

  return {
    totalParticipants,
    activeCount,
    fundedCount,
    suspendedOrBreachedCount,
    totalFundedAllocationUsd,
    capAlertCount,
    kycVerifiedCount,
    kycVerifiedPct:
      totalParticipants > 0 ? Math.round((kycVerifiedCount / totalParticipants) * 100) : 0,
    complianceBlockerCount,
    highRiskCount,
    payoutHoldCount,
    blacklistedCount,
    totalPaidOutUsd,
  };
}

export function matchesCohortTab(p: EnrichedParticipant, cohort: CohortTabId): boolean {
  switch (cohort) {
    case "all":
      return true;
    case "funded":
      return p.trader.challengePhase === "funded" || p.fundedAccountCount > 0;
    case "kyc-blocker":
      return p.kycStatus !== "verified" || p.taxFormStatus !== "verified";
    case "high-risk":
      return p.riskTier === "high" || p.riskTier === "critical" || p.fraudSignals.length > 0;
    case "payout-hold":
      return Boolean(p.payoutHold);
    case "cap-alert":
      return p.isCapWarning || p.isCapExceeded;
    case "restricted":
      return (
        p.effectiveStatus === "suspended" ||
        p.effectiveStatus === "breached" ||
        Boolean(p.blacklisted)
      );
  }
}

export function filterAndSortParticipants(
  profiles: EnrichedParticipant[],
  filters: ParticipantFilterState,
): EnrichedParticipant[] {
  const needle = filters.query.trim().toLowerCase();

  const filtered = profiles.filter((p) => {
    if (!matchesCohortTab(p, filters.cohort)) return false;
    if (filters.status !== "all" && p.effectiveStatus !== filters.status) return false;
    if (filters.phase !== "all" && (p.trader.challengePhase ?? "none") !== filters.phase) {
      return false;
    }
    if (filters.country !== "all" && p.trader.country !== filters.country) return false;
    if (filters.kyc !== "all" && p.kycStatus !== filters.kyc) return false;
    if (filters.risk !== "all" && p.riskTier !== filters.risk) return false;
    if (filters.tag !== "all" && !p.tags.includes(filters.tag)) return false;
    if (needle) {
      const hay = [
        p.trader.name,
        p.trader.email,
        p.trader.country,
        p.affiliateCode ?? "",
        ...p.accountLogins,
        ...p.tags,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const dir = filters.sortDir === "asc" ? 1 : -1;

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (filters.sortBy) {
      case "equity":
        cmp = a.trader.equity - b.trader.equity;
        break;
      case "totalPnl":
        cmp = a.trader.totalPnl - b.trader.totalPnl;
        break;
      case "allocation":
        cmp = a.fundedAllocationUsd - b.fundedAllocationUsd;
        break;
      case "riskScore":
        cmp = a.riskScore - b.riskScore;
        break;
      case "accounts":
        cmp = a.accountCount - b.accountCount;
        break;
      case "paidOut":
        cmp = a.totalPaidOutUsd - b.totalPaidOutUsd;
        break;
      case "name":
        cmp = a.trader.name.localeCompare(b.trader.name);
        break;
      case "joinedAt":
        cmp = a.trader.joinedAt.localeCompare(b.trader.joinedAt);
        break;
    }
    return cmp * dir;
  });
}

export function validateGovernanceReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < 5) {
    return "Enter an audit reason of at least 5 characters.";
  }
  return null;
}

export function validateNewParticipantInput(input: {
  name: string;
  email: string;
  country: string;
  allocationCapUsd: number;
  existingEmails: string[];
}): { valid: boolean; error?: string } {
  if (!input.name.trim()) {
    return { valid: false, error: "Full name is required." };
  }
  const email = input.email.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: "Enter a valid participant email address." };
  }
  if (input.existingEmails.some((e) => e.toLowerCase() === email)) {
    return { valid: false, error: "A participant with this email already exists in this workspace." };
  }
  const restrictedReason = RESTRICTED_JURISDICTIONS[input.country.toUpperCase()];
  if (restrictedReason) {
    return {
      valid: false,
      error: `Onboarding blocked: ${restrictedReason}.`,
    };
  }
  if (!Number.isFinite(input.allocationCapUsd) || input.allocationCapUsd < 10_000 || input.allocationCapUsd > 5_000_000) {
    return {
      valid: false,
      error: "Max allocation cap must be between $10,000 and $5,000,000.",
    };
  }
  return { valid: true };
}
