/**
 * Pure Passed Challenges Pre-Funding Compliance & Disbursement Engine
 *
 * Zero React, DOM, or store imports so unit tests run cleanly under `bun test`
 * and `node:test`. Type-only imports erase at runtime.
 */

import type { Breach, Challenge, KycRecord } from "@/lib/platform/mock-data";
import type { ContractTaxRecord } from "@/lib/platform/trader-desk-store";
import type { ChallengeFunding } from "@/modules/challenges/challenge-funding-store";
import type { ChallengeNote } from "@/modules/challenges/challenge-override-helpers";

export type FundingStage =
  | "ready_to_fund"
  | "blocked"
  | "funding_requested"
  | "funded";

export interface PassedChallengeRecord extends Challenge {
  fundingStage: FundingStage;
  isFunded: boolean;
  payoutRef?: string;
  fundedAt?: string;
  kycStatus: string;
  kycApproved: boolean;
  contractSigned: boolean;
  taxFormType: string | null;
  openBreachCount: number;
  openBreachRules: string[];
  fundingBlockers: string[];
  payoutEligible: boolean;
  estimatedTraderPayout80Usd: number;
  operatorNotes: ChallengeNote[];
}

export interface PassedChallengesMetrics {
  totalPassed: number;
  readyToFundCount: number;
  blockedCount: number;
  fundingRequestedCount: number;
  fundedCount: number;
  awaitingCapitalUsd: number;
  fundedCapitalUsd: number;
  payoutEligibleCount: number;
  estimatedPayoutPool80Usd: number;
}

export type PassedStageFilter =
  | "all"
  | "ready_to_fund"
  | "blocked"
  | "funding_requested"
  | "funded"
  | "payout_eligible";

export type PassedSortKey =
  | "stage_priority"
  | "profit_desc"
  | "capital_desc"
  | "newest";

export function buildPassedChallengeRecords(input: {
  challenges: readonly (Challenge & { operatorNotes?: ChallengeNote[] })[];
  fundingMap: Record<string, ChallengeFunding>;
  kycRecords: readonly KycRecord[];
  breaches: readonly Breach[];
  contractRecords: readonly ContractTaxRecord[];
}): PassedChallengeRecord[] {
  const kycByTrader = new Map<string, KycRecord>();
  for (const k of input.kycRecords) {
    const existing = kycByTrader.get(k.traderId);
    if (!existing || k.status === "approved") {
      kycByTrader.set(k.traderId, k);
    }
  }

  const openBreachesByTrader = new Map<string, string[]>();
  for (const b of input.breaches) {
    if (b.status !== "open") continue;
    const list = openBreachesByTrader.get(b.traderId) ?? [];
    list.push(b.rule);
    openBreachesByTrader.set(b.traderId, list);
  }

  const contractByTrader = new Map<string, ContractTaxRecord>();
  for (const ct of input.contractRecords) {
    contractByTrader.set(ct.traderId, ct);
    contractByTrader.set(ct.traderName.toLowerCase(), ct);
  }

  return input.challenges
    .filter((c) => c.status === "passed" || c.status === "funded")
    .map((c) => {
      const funding = input.fundingMap[c.id];
      const isFunded = funding?.status === "funded" || c.status === "funded";
      const isRequested = !isFunded && funding?.status === "funding-requested";

      const kyc = kycByTrader.get(c.traderId);
      const kycStatus = kyc?.status ?? "not_submitted";
      const kycApproved = kycStatus === "approved";

      const openBreachRules = openBreachesByTrader.get(c.traderId) ?? [];
      const openBreachCount = openBreachRules.length;

      const contract =
        contractByTrader.get(c.traderId) ??
        contractByTrader.get(c.traderName.toLowerCase());
      const contractSigned = Boolean(contract && !contract.reSignRequired);
      const taxFormType = contract?.formType ?? null;

      const fundingBlockers: string[] = [];
      if (openBreachCount > 0) {
        fundingBlockers.push(`${openBreachCount} open risk breach(es)`);
      }
      if (!kycApproved) {
        fundingBlockers.push(`KYC status: ${kycStatus}`);
      }

      let fundingStage: FundingStage;
      if (isFunded) fundingStage = "funded";
      else if (isRequested) fundingStage = "funding_requested";
      else if (fundingBlockers.length > 0) fundingStage = "blocked";
      else fundingStage = "ready_to_fund";

      const payoutEligible =
        c.currentProfit > 0 && kycApproved && openBreachCount === 0;
      const estimatedTraderPayout80Usd = Math.round(
        Math.max(0, c.currentProfit) * 0.8,
      );

      return {
        ...c,
        fundingStage,
        isFunded,
        payoutRef: funding?.payoutRef,
        fundedAt: funding?.fundedAt,
        kycStatus,
        kycApproved,
        contractSigned,
        taxFormType,
        openBreachCount,
        openBreachRules,
        fundingBlockers,
        payoutEligible,
        estimatedTraderPayout80Usd,
        operatorNotes: c.operatorNotes ?? [],
      };
    });
}

export function computePassedChallengesMetrics(
  items: readonly PassedChallengeRecord[],
): PassedChallengesMetrics {
  let readyToFundCount = 0;
  let blockedCount = 0;
  let fundingRequestedCount = 0;
  let fundedCount = 0;
  let awaitingCapitalUsd = 0;
  let fundedCapitalUsd = 0;
  let payoutEligibleCount = 0;
  let estimatedPayoutPool80Usd = 0;

  for (const r of items) {
    if (r.fundingStage === "funded") {
      fundedCount += 1;
      fundedCapitalUsd += r.accountSize;
    } else {
      awaitingCapitalUsd += r.accountSize;
      if (r.fundingStage === "ready_to_fund") readyToFundCount += 1;
      else if (r.fundingStage === "blocked") blockedCount += 1;
      else if (r.fundingStage === "funding_requested") fundingRequestedCount += 1;
    }

    if (r.payoutEligible) {
      payoutEligibleCount += 1;
      estimatedPayoutPool80Usd += r.estimatedTraderPayout80Usd;
    }
  }

  return {
    totalPassed: items.length,
    readyToFundCount,
    blockedCount,
    fundingRequestedCount,
    fundedCount,
    awaitingCapitalUsd,
    fundedCapitalUsd,
    payoutEligibleCount,
    estimatedPayoutPool80Usd,
  };
}

const STAGE_ORDER: Record<FundingStage, number> = {
  ready_to_fund: 0,
  funding_requested: 1,
  blocked: 2,
  funded: 3,
};

export function filterAndSortPassedChallenges(
  items: readonly PassedChallengeRecord[],
  opts: {
    stage: PassedStageFilter;
    query: string;
    sort: PassedSortKey;
  },
): PassedChallengeRecord[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = items.filter((r) => {
    if (opts.stage === "payout_eligible" && !r.payoutEligible) return false;
    if (
      opts.stage !== "all" &&
      opts.stage !== "payout_eligible" &&
      r.fundingStage !== opts.stage
    ) {
      return false;
    }
    if (!q) return true;
    const hay = `${r.id} ${r.traderName} ${r.name} ${r.kycStatus} ${r.payoutRef ?? ""}`.toLowerCase();
    return hay.includes(q);
  });

  const sorted = [...filtered];
  if (opts.sort === "stage_priority") {
    sorted.sort(
      (a, b) =>
        STAGE_ORDER[a.fundingStage] - STAGE_ORDER[b.fundingStage] ||
        b.currentProfit - a.currentProfit,
    );
  } else if (opts.sort === "profit_desc") {
    sorted.sort((a, b) => b.currentProfit - a.currentProfit);
  } else if (opts.sort === "capital_desc") {
    sorted.sort((a, b) => b.accountSize - a.accountSize);
  } else {
    sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return sorted;
}

export function validatePromoteToFunded(input: {
  record: PassedChallengeRecord;
  payoutRef: string;
  bridgeId: string;
  bridgeStatus?: "online" | "degraded" | "offline";
  complianceOverrideKyc: boolean;
}): string | null {
  if (input.record.isFunded) {
    return "This challenge has already been promoted to Funded.";
  }
  if (input.record.openBreachCount > 0) {
    return `Cannot fund while ${input.record.openBreachCount} open risk breach(es) remain unresolved.`;
  }
  if (!input.bridgeId.trim()) {
    return "Select a target bridge server for funded account provisioning.";
  }
  if (input.bridgeStatus === "offline") {
    return "Selected target bridge server is offline.";
  }
  if (!input.record.kycApproved && !input.complianceOverrideKyc) {
    return `KYC status is "${input.record.kycStatus}". Approve KYC or confirm compliance override.`;
  }
  if (input.payoutRef.trim().length < 3) {
    return "Enter a valid funding reference ID (e.g., FND-2026-01).";
  }
  return null;
}

export function validateBulkPayoutBatch(input: {
  targets: readonly PassedChallengeRecord[];
  splitPct: number;
  typedPhrase: string;
}): {
  expectedPhrase: string;
  totalPayoutUsd: number;
  valid: boolean;
  error: string | null;
} {
  const expectedPhrase = `PAYOUT ${input.targets.length}`;
  const pct = Math.max(0, Math.min(100, input.splitPct));
  const totalPayoutUsd = input.targets.reduce(
    (sum, r) => sum + Math.round(Math.max(0, r.currentProfit) * (pct / 100)),
    0,
  );

  if (input.targets.length === 0) {
    return {
      expectedPhrase,
      totalPayoutUsd,
      valid: false,
      error: "No compliant payout-eligible evaluations selected.",
    };
  }
  if (input.splitPct < 50 || input.splitPct > 95) {
    return {
      expectedPhrase,
      totalPayoutUsd,
      valid: false,
      error: "Profit split must be between 50% and 95%.",
    };
  }
  const ineligible = input.targets.filter((r) => !r.payoutEligible);
  if (ineligible.length > 0) {
    return {
      expectedPhrase,
      totalPayoutUsd,
      valid: false,
      error: `${ineligible.length} target(s) failed KYC/risk/profit payout eligibility.`,
    };
  }
  if (input.typedPhrase.trim().toUpperCase() !== expectedPhrase) {
    return {
      expectedPhrase,
      totalPayoutUsd,
      valid: false,
      error: `Type "${expectedPhrase}" to confirm batch payout queueing.`,
    };
  }

  return { expectedPhrase, totalPayoutUsd, valid: true, error: null };
}

export function buildPassedCertificateJson(
  record: PassedChallengeRecord,
  tenantName: string,
): Record<string, unknown> {
  return {
    certificateType: "EVALUATION_PASSED",
    certificateVersion: "1.0",
    certificateId: `CERT-${record.id.toUpperCase()}`,
    issuedAt: new Date().toISOString(),
    firm: tenantName,
    trader: {
      id: record.traderId,
      name: record.traderName,
    },
    evaluation: {
      challengeId: record.id,
      programName: record.name,
      accountSizeUsd: record.accountSize,
      profitTargetUsd: record.profitTarget,
      profitAchievedUsd: record.currentProfit,
      fundingStage: record.fundingStage,
      payoutRef: record.payoutRef ?? null,
      fundedAt: record.fundedAt ?? null,
    },
    complianceVerification: {
      kycApproved: record.kycApproved,
      kycStatus: record.kycStatus,
      openBreachCount: record.openBreachCount,
      contractSigned: record.contractSigned,
      taxFormType: record.taxFormType,
    },
  };
}

export function buildPassedChallengesCsvRows(
  items: readonly PassedChallengeRecord[],
): Record<string, string | number>[] {
  return items.map((r) => ({
    challenge_id: r.id,
    trader_name: r.traderName,
    program_name: r.name,
    account_size_usd: r.accountSize,
    profit_usd: r.currentProfit,
    est_payout_80_usd: r.estimatedTraderPayout80Usd,
    funding_stage: r.fundingStage,
    kyc_status: r.kycStatus,
    contract_signed: r.contractSigned ? "yes" : "no",
    tax_form: r.taxFormType ?? "missing",
    open_breaches: r.openBreachCount,
    payout_eligible: r.payoutEligible ? "yes" : "no",
    payout_ref: r.payoutRef ?? "",
    blockers: r.fundingBlockers.join("; "),
  }));
}
