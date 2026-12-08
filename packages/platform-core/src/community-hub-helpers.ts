export interface PartnerTierSpec {
  id: "bronze" | "silver" | "gold" | "institutional";
  label: string;
  minReferrals: number;
  ratePct: number;
  payoutSla: string;
}

export const PARTNER_TIERS: PartnerTierSpec[] = [
  { id: "bronze", label: "Bronze Partner", minReferrals: 0, ratePct: 10, payoutSla: "48h Settlement" },
  { id: "silver", label: "Silver Partner", minReferrals: 10, ratePct: 15, payoutSla: "Same-Day USDC" },
  { id: "gold", label: "Gold Partner", minReferrals: 25, ratePct: 18, payoutSla: "Instant Rail (<2h)" },
  { id: "institutional", label: "Institutional Desk", minReferrals: 50, ratePct: 20, payoutSla: "Dedicated Account Mgr" },
];

export interface PartnerTierStatus {
  currentTier: PartnerTierSpec;
  nextTier: PartnerTierSpec | null;
  referralsToNextTier: number;
  progressToNextPct: number;
}

export function resolvePartnerTier(referredTraders: number): PartnerTierStatus {
  const count = Math.max(0, Math.floor(referredTraders));
  let currentTier = PARTNER_TIERS[0];
  let currentIndex = 0;

  for (let i = 0; i < PARTNER_TIERS.length; i += 1) {
    if (count >= PARTNER_TIERS[i].minReferrals) {
      currentTier = PARTNER_TIERS[i];
      currentIndex = i;
    }
  }

  const nextTier = PARTNER_TIERS[currentIndex + 1] ?? null;
  if (!nextTier) {
    return {
      currentTier,
      nextTier: null,
      referralsToNextTier: 0,
      progressToNextPct: 100,
    };
  }

  const span = Math.max(1, nextTier.minReferrals - currentTier.minReferrals);
  const covered = Math.max(0, count - currentTier.minReferrals);
  return {
    currentTier,
    nextTier,
    referralsToNextTier: Math.max(0, nextTier.minReferrals - count),
    progressToNextPct: Math.min(100, Math.round((covered / span) * 100)),
  };
}

export function estimateRecurringCommission(
  monthlyEnrollments: number,
  avgChallengeFeeUsd: number,
  commissionRatePct: number,
): {
  monthlyCommissionUsd: number;
  annualCommissionUsd: number;
  effectiveRatePct: number;
} {
  const safeEnrollments = Math.max(0, monthlyEnrollments);
  const safeFee = Math.max(0, avgChallengeFeeUsd);
  const safeRate = Math.max(0, Math.min(100, commissionRatePct));
  const monthlyCommissionUsd = Number(
    ((safeEnrollments * safeFee * safeRate) / 100).toFixed(2),
  );
  return {
    monthlyCommissionUsd,
    annualCommissionUsd: Number((monthlyCommissionUsd * 12).toFixed(2)),
    effectiveRatePct: safeRate,
  };
}

export interface ReferralLedgerRecord {
  id: string;
  traderMask: string;
  country: string;
  planName: string;
  accountPhase: "Funded Live" | "Evaluation";
  orderUsd: number;
  commissionUsd: number;
  payoutStatus: "Settled" | "Claimable";
  enrolledAt: string;
}

export type ReferralLedgerFilter = "ALL" | "Funded Live" | "Evaluation" | "Claimable";

export function filterReferralLedger<T extends ReferralLedgerRecord>(
  records: T[],
  filter: ReferralLedgerFilter,
  query = "",
): T[] {
  const normalized = query.trim().toLowerCase();
  return records.filter((item) => {
    if (filter === "Funded Live" && item.accountPhase !== "Funded Live") return false;
    if (filter === "Evaluation" && item.accountPhase !== "Evaluation") return false;
    if (filter === "Claimable" && item.payoutStatus !== "Claimable") return false;
    if (
      normalized &&
      !`${item.id} ${item.traderMask} ${item.country} ${item.planName}`
        .toLowerCase()
        .includes(normalized)
    ) {
      return false;
    }
    return true;
  });
}

export interface AnnouncementFeedRecord {
  id: string;
  tag: string;
  title: string;
  summary: string;
  date: string;
  pinned: boolean;
}

export function filterAnnouncementsFeed<T extends AnnouncementFeedRecord>(
  items: T[],
  options: {
    tagFilter: string;
    query?: string;
    pinnedOnly?: boolean;
  },
): T[] {
  const { tagFilter, query = "", pinnedOnly = false } = options;
  const normalized = query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (tagFilter !== "ALL" && item.tag !== tagFilter) return false;
    if (pinnedOnly && !item.pinned) return false;
    if (
      normalized &&
      !`${item.title} ${item.summary} ${item.tag} ${item.date}`
        .toLowerCase()
        .includes(normalized)
    ) {
      return false;
    }
    return true;
  });
  return [...filtered].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date));
}

export function countAnnouncementsByTag(items: AnnouncementFeedRecord[]): {
  total: number;
  pinned: number;
  byTag: Record<string, number>;
} {
  const byTag: Record<string, number> = {};
  let pinned = 0;
  for (const item of items) {
    byTag[item.tag] = (byTag[item.tag] ?? 0) + 1;
    if (item.pinned) pinned += 1;
  }
  return { total: items.length, pinned, byTag };
}
