/**
 * Pure SSR-safe domain logic for Group vs Payouts (`?view=risk-group-vs-payouts`).
 *
 * Fixes:
 * - Silent payout loss: joins payouts against `accounts` (`payout.accountId` first,
 *   then trader's funded accounts, then trader's remaining accounts), explicitly
 *   tracking any orphan payouts in `unattributedPayoutsUsd`.
 * - Realistic fee rate: models evaluations at `baseFeeRatePct` (default 0.6%,
 *   matching industry ~$600 / $100k instead of legacy 2.2%).
 * - Excludes `rejected` and `failed` payout requests and separates `pending` liabilities.
 * - Replaces fabricated competitor broker names with real derived MT5/MT4/DXTrade
 *   server group paths and program cohorts.
 * - Adds cohort guardrail health scoring, governance actions, filtering, sorting,
 *   and CSV export shaping.
 */

import type {
  Breach,
  Challenge,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export type GroupDateRange = "all" | "7d" | "30d" | "90d" | "ytd";

export type GroupingLens = "server_group" | "program_cohort";

export type GroupHealth = "healthy" | "watch" | "breached";

export type GroupSortKey =
  | "payouts"
  | "revenue"
  | "payout_ratio"
  | "net_loss"
  | "breach_rate"
  | "accounts";

export type GroupGovernanceTag =
  | "route_a_book"
  | "tighten_spread_comm"
  | "cap_max_allocation"
  | "pause_new_enrollments"
  | "desk_verified";

export interface GroupEconomicsPolicy {
  baseFeeRatePct: number;
  maxPayoutRatioCapPct: number;
  minMarginFloorPct: number;
  maxBreachRateWarnPct: number;
}

export const DEFAULT_GROUP_ECONOMICS_POLICY: GroupEconomicsPolicy = {
  baseFeeRatePct: 0.6,
  maxPayoutRatioCapPct: 55,
  minMarginFloorPct: 25,
  maxBreachRateWarnPct: 45,
};

export interface GroupGovernanceMeta {
  label: string;
  shortLabel: string;
  tone: "success" | "warning" | "danger" | "info";
  description: string;
}

export const GROUP_GOVERNANCE_ORDER: GroupGovernanceTag[] = [
  "route_a_book",
  "tighten_spread_comm",
  "cap_max_allocation",
  "pause_new_enrollments",
  "desk_verified",
];

export const GROUP_GOVERNANCE_META: Record<
  GroupGovernanceTag,
  GroupGovernanceMeta
> = {
  route_a_book: {
    label: "Route Group to A-Book STP",
    shortLabel: "A-Book STP",
    tone: "success",
    description:
      "Shift funded execution flow on this server group to external LP/STP to hedge payout bleed.",
  },
  tighten_spread_comm: {
    label: "Tighten Spread / Commission",
    shortLabel: "Tighten Terms",
    tone: "warning",
    description:
      "Review markup pips and commission per lot with bridge ops to restore cohort unit margin.",
  },
  cap_max_allocation: {
    label: "Cap Max Allocation",
    shortLabel: "Cap Alloc",
    tone: "warning",
    description:
      "Throttle maximum concurrent funded capital allowed inside this group until ratios stabilize.",
  },
  pause_new_enrollments: {
    label: "Pause New Enrollments",
    shortLabel: "Paused",
    tone: "danger",
    description:
      "Temporarily stop routing new challenge purchases or funded promotions into this cohort.",
  },
  desk_verified: {
    label: "Desk Verified / Normal",
    shortLabel: "Verified",
    tone: "info",
    description:
      "Variance reviewed and cleared as expected seasonality or promotional cohort behavior.",
  },
};

export interface GroupGovernanceRecord {
  tag: GroupGovernanceTag;
  reason: string;
  actor: string;
  atIso: string;
}

export interface GroupMemberAccountRow {
  account: TradingAccount;
  traderEmail: string;
  accountSizeTierUsd: number;
  estimatedFeeRevenueUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  openBreachCount: number;
  netContributionUsd: number;
}

export interface GroupPayoutsRow {
  key: string;
  groupName: string;
  serverGroupPath: string;
  platform: string;
  phaseLabel: string;
  accountSizeTierUsd: number;
  accountCount: number;
  activeCount: number;
  fundedCount: number;
  breachedCount: number;
  openBreachCount: number;
  breachRatePct: number;
  payoutCount: number;
  avgPayoutUsd: number;
  estimatedFeeRevenueUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  excludedPayoutsCount: number;
  netContributionUsd: number;
  payoutRatioPct: number;
  profitMarginPct: number;
  payoutSharePct: number;
  health: GroupHealth;
  healthNote: string;
  governanceAction: GroupGovernanceRecord | null;
  members: GroupMemberAccountRow[];
}

export interface GroupVsPayoutsReport {
  rows: GroupPayoutsRow[];
  totalGroups: number;
  totalAccounts: number;
  totalRevenueUsd: number;
  totalDisbursedPayoutsUsd: number;
  totalPendingPayoutsUsd: number;
  unattributedPayoutsUsd: number;
  excludedPayoutsCount: number;
  netContributionUsd: number;
  overallPayoutRatioPct: number;
  overallMarginPct: number;
  avgGroupMarginPct: number;
  breachedGroupCount: number;
  watchGroupCount: number;
  worstBleedGroup: GroupPayoutsRow | null;
  bestMarginGroup: GroupPayoutsRow | null;
}

const DISBURSED_STATUSES = new Set<Payout["status"]>([
  "paid",
  "approved",
  "processing",
]);
const EXCLUDED_STATUSES = new Set<Payout["status"]>(["rejected", "failed"]);

const STANDARD_TIERS = [
  5_000, 10_000, 25_000, 50_000, 100_000, 200_000, 300_000,
] as const;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatTierShort(tierUsd: number): string {
  if (tierUsd >= 1_000) {
    return `${Math.round(tierUsd / 1_000)}k`;
  }
  return `${Math.round(tierUsd)}`;
}

function formatPhaseLabel(phase: TradingAccount["phase"]): string {
  switch (phase) {
    case "phase-1":
      return "Phase 1";
    case "phase-2":
      return "Phase 2";
    case "funded":
    default:
      return "Funded";
  }
}

export function normalizeAccountSizeTier(balance: number): number {
  if (!Number.isFinite(balance) || balance <= 0) return 5_000;
  let nearest: number = STANDARD_TIERS[0];
  let minDiff = Math.abs(balance - nearest);
  for (const tier of STANDARD_TIERS) {
    const diff = Math.abs(balance - tier);
    if (diff < minDiff) {
      minDiff = diff;
      nearest = tier;
    }
  }
  if (balance > 350_000) {
    return Math.round(balance / 50_000) * 50_000;
  }
  return nearest;
}

export function formatServerGroupPath(
  platform: string,
  phase: TradingAccount["phase"],
  tierUsd: number,
): string {
  const plat = platform.toLowerCase();
  const tier = formatTierShort(tierUsd);
  const envPrefix = phase === "funded" ? "real" : "demo";
  const phaseSlug =
    phase === "funded"
      ? "funded"
      : phase === "phase-2"
        ? "phase-2"
        : "phase-1";

  if (plat === "dxtrade") {
    return `dx\\${phaseSlug}-${tier}`;
  }
  if (plat === "mt4") {
    return `${envPrefix}\\mt4-${phaseSlug}-${tier}`;
  }
  return `${envPrefix}\\mt5-${phaseSlug}-${tier}`;
}

export function deriveProgramLabel(
  account: TradingAccount,
  traderChallenges: Challenge[],
): string {
  if (account.phaseConfigId === "pc-6") return "Instant / Funded Program";
  if (account.phaseConfigId === "pc-2") return "2-Step Verification";
  if (account.phaseConfigId === "pc-1") return "2-Step Evaluation";
  if (traderChallenges.length > 0) {
    const exactPhaseMatch = traderChallenges.find(
      (c) => c.phase === account.phase,
    );
    return (exactPhaseMatch ?? traderChallenges[0]).name;
  }
  if (account.phase === "funded") return "Funded Program";
  if (account.phase === "phase-2") return "Verification Phase";
  return "Evaluation Phase";
}

export function isWithinGroupDateRange(
  isoDate: string,
  range: GroupDateRange,
  referenceNowMs: number,
): boolean {
  if (range === "all") return true;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return false;
  const dayMs = 86_400_000;
  let cutoff = 0;
  switch (range) {
    case "7d":
      cutoff = referenceNowMs - 7 * dayMs;
      break;
    case "30d":
      cutoff = referenceNowMs - 30 * dayMs;
      break;
    case "90d":
      cutoff = referenceNowMs - 90 * dayMs;
      break;
    case "ytd":
      cutoff = new Date(new Date(referenceNowMs).getFullYear(), 0, 1).getTime();
      break;
  }
  return parsed >= cutoff && parsed <= referenceNowMs + dayMs;
}

export function computeGroupVsPayoutsReport(input: {
  accounts: TradingAccount[];
  challenges: Challenge[];
  payouts: Payout[];
  traders: Trader[];
  breaches: Breach[];
  lens: GroupingLens;
  range: GroupDateRange;
  policy: GroupEconomicsPolicy;
  actionsByGroupKey?: Record<string, GroupGovernanceRecord>;
  referenceNowMs?: number;
}): GroupVsPayoutsReport {
  const {
    accounts,
    challenges,
    payouts,
    traders,
    breaches,
    lens,
    range,
    policy,
    actionsByGroupKey = {},
    referenceNowMs = Date.now(),
  } = input;

  const feeRate = Math.max(0.05, policy.baseFeeRatePct) / 100;

  const traderEmailById = new Map<string, string>();
  for (const t of traders) traderEmailById.set(t.id, t.email);

  const accountById = new Map<string, TradingAccount>();
  const accountsByTrader = new Map<string, TradingAccount[]>();
  for (const a of accounts) {
    accountById.set(a.id, a);
    const list = accountsByTrader.get(a.traderId);
    if (list) list.push(a);
    else accountsByTrader.set(a.traderId, [a]);
  }

  const challengesByTrader = new Map<string, Challenge[]>();
  for (const c of challenges) {
    const list = challengesByTrader.get(c.traderId);
    if (list) list.push(c);
    else challengesByTrader.set(c.traderId, [c]);
  }

  const openBreachesByAccount = new Map<string, number>();
  for (const b of breaches) {
    if (b.status !== "open") continue;
    openBreachesByAccount.set(
      b.accountId,
      (openBreachesByAccount.get(b.accountId) ?? 0) + 1,
    );
  }

  // Attribute payouts to accounts (never drop funded-trader payouts).
  const disbursedByAccount = new Map<string, number>();
  const pendingByAccount = new Map<string, number>();
  const payoutCountByAccount = new Map<string, number>();
  const excludedCountByAccount = new Map<string, number>();

  let unattributedPayoutsUsd = 0;
  let globalExcludedCount = 0;

  for (const p of payouts) {
    const stamp = p.processedAt ?? p.createdAt;
    if (!isWithinGroupDateRange(stamp, range, referenceNowMs)) continue;

    // Resolve target accounts for attribution.
    let targets: TradingAccount[] = [];
    if (p.accountId && accountById.has(p.accountId)) {
      targets = [accountById.get(p.accountId)!];
    } else {
      const traderAccs = accountsByTrader.get(p.traderId) ?? [];
      const fundedAccs = traderAccs.filter((a) => a.phase === "funded");
      targets = fundedAccs.length > 0 ? fundedAccs : traderAccs;
    }

    if (EXCLUDED_STATUSES.has(p.status)) {
      globalExcludedCount += 1;
      for (const acc of targets) {
        excludedCountByAccount.set(
          acc.id,
          (excludedCountByAccount.get(acc.id) ?? 0) + 1 / targets.length,
        );
      }
      continue;
    }

    if (!DISBURSED_STATUSES.has(p.status) && p.status !== "pending") {
      continue;
    }

    if (targets.length === 0) {
      if (DISBURSED_STATUSES.has(p.status)) {
        unattributedPayoutsUsd += p.amount;
      }
      continue;
    }

    const share = p.amount / targets.length;
    if (DISBURSED_STATUSES.has(p.status)) {
      for (const acc of targets) {
        disbursedByAccount.set(
          acc.id,
          (disbursedByAccount.get(acc.id) ?? 0) + share,
        );
        payoutCountByAccount.set(
          acc.id,
          (payoutCountByAccount.get(acc.id) ?? 0) + 1 / targets.length,
        );
      }
    } else {
      for (const acc of targets) {
        pendingByAccount.set(
          acc.id,
          (pendingByAccount.get(acc.id) ?? 0) + share,
        );
      }
    }
  }

  interface Bucket {
    key: string;
    groupName: string;
    serverGroupPath: string;
    platforms: Set<string>;
    phaseLabel: string;
    accountSizeTierUsd: number;
    members: GroupMemberAccountRow[];
    payoutCountRaw: number;
    excludedRaw: number;
  }

  const buckets = new Map<string, Bucket>();

  for (const acc of accounts) {
    const tierUsd = normalizeAccountSizeTier(acc.balance);
    const tierShort = `$${formatTierShort(tierUsd).toUpperCase()}`;
    const phaseLabel = formatPhaseLabel(acc.phase);
    const traderChals = challengesByTrader.get(acc.traderId) ?? [];

    let key: string;
    let groupName: string;
    let serverGroupPath: string;
    let cohortPhaseLabel: string;

    if (lens === "server_group") {
      key = `srv::${acc.platform}::${acc.phase}::${tierUsd}`;
      groupName = `${acc.platform} · ${phaseLabel} · ${tierShort}`;
      serverGroupPath = formatServerGroupPath(acc.platform, acc.phase, tierUsd);
      cohortPhaseLabel = phaseLabel;
    } else {
      const prog = deriveProgramLabel(acc, traderChals);
      key = `prog::${prog}::${tierUsd}`;
      groupName = `${prog} · ${tierShort}`;
      serverGroupPath = `cohort\\${prog.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${formatTierShort(tierUsd)}`;
      cohortPhaseLabel = phaseLabel;
    }

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        groupName,
        serverGroupPath,
        platforms: new Set<string>(),
        phaseLabel: cohortPhaseLabel,
        accountSizeTierUsd: tierUsd,
        members: [],
        payoutCountRaw: 0,
        excludedRaw: 0,
      };
      buckets.set(key, bucket);
    }
    bucket.platforms.add(acc.platform);

    const estimatedFeeRevenueUsd = Math.max(35, Math.round(tierUsd * feeRate));
    const disbursedPayoutsUsd = round2(disbursedByAccount.get(acc.id) ?? 0);
    const pendingPayoutsUsd = round2(pendingByAccount.get(acc.id) ?? 0);
    const openBreachCount = openBreachesByAccount.get(acc.id) ?? 0;

    bucket.members.push({
      account: acc,
      traderEmail: traderEmailById.get(acc.traderId) ?? "—",
      accountSizeTierUsd: tierUsd,
      estimatedFeeRevenueUsd,
      disbursedPayoutsUsd,
      pendingPayoutsUsd,
      openBreachCount,
      netContributionUsd: round2(estimatedFeeRevenueUsd - disbursedPayoutsUsd),
    });

    bucket.payoutCountRaw += payoutCountByAccount.get(acc.id) ?? 0;
    bucket.excludedRaw += excludedCountByAccount.get(acc.id) ?? 0;
  }

  const rows: GroupPayoutsRow[] = [];

  for (const b of buckets.values()) {
    const accountCount = b.members.length;
    const activeCount = b.members.filter(
      (m) => m.account.status === "active",
    ).length;
    const fundedCount = b.members.filter(
      (m) => m.account.phase === "funded",
    ).length;
    const breachedCount = b.members.filter(
      (m) => m.account.status === "breached",
    ).length;
    const openBreachCount = b.members.reduce(
      (s, m) => s + m.openBreachCount,
      0,
    );
    const breachRatePct =
      accountCount > 0 ? round1((breachedCount / accountCount) * 100) : 0;

    const estimatedFeeRevenueUsd = round2(
      b.members.reduce((s, m) => s + m.estimatedFeeRevenueUsd, 0),
    );
    const disbursedPayoutsUsd = round2(
      b.members.reduce((s, m) => s + m.disbursedPayoutsUsd, 0),
    );
    const pendingPayoutsUsd = round2(
      b.members.reduce((s, m) => s + m.pendingPayoutsUsd, 0),
    );
    const netContributionUsd = round2(
      estimatedFeeRevenueUsd - disbursedPayoutsUsd,
    );

    const payoutCount = Math.round(b.payoutCountRaw);
    const avgPayoutUsd =
      payoutCount > 0 ? round2(disbursedPayoutsUsd / payoutCount) : 0;
    const excludedPayoutsCount = Math.round(b.excludedRaw);

    const payoutRatioPct =
      estimatedFeeRevenueUsd > 0
        ? round1((disbursedPayoutsUsd / estimatedFeeRevenueUsd) * 100)
        : disbursedPayoutsUsd > 0
          ? 100
          : 0;
    const profitMarginPct =
      estimatedFeeRevenueUsd > 0
        ? round1((netContributionUsd / estimatedFeeRevenueUsd) * 100)
        : disbursedPayoutsUsd > 0
          ? -100
          : 0;

    let health: GroupHealth = "healthy";
    let healthNote = "Within cohort guardrails";
    if (netContributionUsd < 0) {
      health = "breached";
      healthNote = "Negative net contribution (payouts > fees)";
    } else if (payoutRatioPct > policy.maxPayoutRatioCapPct) {
      health = "breached";
      healthNote = `Payout ratio ${payoutRatioPct}% exceeds ${policy.maxPayoutRatioCapPct}% cap`;
    } else if (
      disbursedPayoutsUsd > 0 &&
      profitMarginPct < policy.minMarginFloorPct
    ) {
      health = "breached";
      healthNote = `Margin ${profitMarginPct}% below ${policy.minMarginFloorPct}% floor`;
    } else if (payoutRatioPct > policy.maxPayoutRatioCapPct * 0.8) {
      health = "watch";
      healthNote = `Approaching ${policy.maxPayoutRatioCapPct}% payout ratio cap`;
    } else if (breachRatePct >= policy.maxBreachRateWarnPct) {
      health = "watch";
      healthNote = `Elevated breach rate (${breachRatePct}%)`;
    }

    const platform =
      b.platforms.size === 1
        ? Array.from(b.platforms)[0]
        : "Multi-Platform";

    // Sort members inside group by disbursed payouts desc, then balance desc.
    const sortedMembers = [...b.members].sort((x, y) => {
      if (y.disbursedPayoutsUsd !== x.disbursedPayoutsUsd) {
        return y.disbursedPayoutsUsd - x.disbursedPayoutsUsd;
      }
      return y.account.balance - x.account.balance;
    });

    rows.push({
      key: b.key,
      groupName: b.groupName,
      serverGroupPath: b.serverGroupPath,
      platform,
      phaseLabel: b.phaseLabel,
      accountSizeTierUsd: b.accountSizeTierUsd,
      accountCount,
      activeCount,
      fundedCount,
      breachedCount,
      openBreachCount,
      breachRatePct,
      payoutCount,
      avgPayoutUsd,
      estimatedFeeRevenueUsd,
      disbursedPayoutsUsd,
      pendingPayoutsUsd,
      excludedPayoutsCount,
      netContributionUsd,
      payoutRatioPct,
      profitMarginPct,
      payoutSharePct: 0,
      health,
      healthNote,
      governanceAction: actionsByGroupKey[b.key] ?? null,
      members: sortedMembers,
    });
  }

  // Primary sort: disbursed payouts desc, tie-break fee revenue desc.
  rows.sort((a, b) => {
    if (b.disbursedPayoutsUsd !== a.disbursedPayoutsUsd) {
      return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
    }
    if (b.estimatedFeeRevenueUsd !== a.estimatedFeeRevenueUsd) {
      return b.estimatedFeeRevenueUsd - a.estimatedFeeRevenueUsd;
    }
    return a.groupName.localeCompare(b.groupName);
  });

  const totalDisbursedPayoutsUsd = round2(
    rows.reduce((s, r) => s + r.disbursedPayoutsUsd, 0),
  );
  const totalPendingPayoutsUsd = round2(
    rows.reduce((s, r) => s + r.pendingPayoutsUsd, 0),
  );
  const totalRevenueUsd = round2(
    rows.reduce((s, r) => s + r.estimatedFeeRevenueUsd, 0),
  );
  const netContributionUsd = round2(totalRevenueUsd - totalDisbursedPayoutsUsd);

  for (const r of rows) {
    r.payoutSharePct =
      totalDisbursedPayoutsUsd > 0
        ? round1((r.disbursedPayoutsUsd / totalDisbursedPayoutsUsd) * 100)
        : 0;
  }

  const overallPayoutRatioPct =
    totalRevenueUsd > 0
      ? round1((totalDisbursedPayoutsUsd / totalRevenueUsd) * 100)
      : 0;
  const overallMarginPct =
    totalRevenueUsd > 0
      ? round1((netContributionUsd / totalRevenueUsd) * 100)
      : 0;
  const avgGroupMarginPct =
    rows.length > 0
      ? round1(rows.reduce((s, r) => s + r.profitMarginPct, 0) / rows.length)
      : 0;

  const payoutRows = rows.filter((r) => r.disbursedPayoutsUsd > 0);
  const worstBleedGroup =
    payoutRows.length > 0
      ? [...payoutRows].sort(
          (a, b) => a.netContributionUsd - b.netContributionUsd,
        )[0]
      : null;

  const bestMarginGroup =
    rows.length > 0
      ? [...rows].sort((a, b) => b.netContributionUsd - a.netContributionUsd)[0]
      : null;

  return {
    rows,
    totalGroups: rows.length,
    totalAccounts: rows.reduce((s, r) => s + r.accountCount, 0),
    totalRevenueUsd,
    totalDisbursedPayoutsUsd,
    totalPendingPayoutsUsd,
    unattributedPayoutsUsd: round2(unattributedPayoutsUsd),
    excludedPayoutsCount: globalExcludedCount,
    netContributionUsd,
    overallPayoutRatioPct,
    overallMarginPct,
    avgGroupMarginPct,
    breachedGroupCount: rows.filter((r) => r.health === "breached").length,
    watchGroupCount: rows.filter((r) => r.health === "watch").length,
    worstBleedGroup,
    bestMarginGroup,
  };
}

export interface GroupFilterOptions {
  search: string;
  platform: string;
  health: "all" | GroupHealth;
  sortKey: GroupSortKey;
}

export function filterAndSortGroupRows(
  rows: GroupPayoutsRow[],
  options: GroupFilterOptions,
): GroupPayoutsRow[] {
  const q = options.search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (options.platform !== "all" && r.platform !== options.platform) {
      return false;
    }
    if (options.health !== "all" && r.health !== options.health) {
      return false;
    }
    if (q) {
      const hay =
        `${r.groupName} ${r.serverGroupPath} ${r.platform} ${r.phaseLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (options.sortKey) {
      case "revenue":
        return b.estimatedFeeRevenueUsd - a.estimatedFeeRevenueUsd;
      case "payout_ratio":
        if (b.payoutRatioPct !== a.payoutRatioPct) {
          return b.payoutRatioPct - a.payoutRatioPct;
        }
        return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
      case "net_loss":
        return a.netContributionUsd - b.netContributionUsd;
      case "breach_rate":
        return b.breachRatePct - a.breachRatePct;
      case "accounts":
        return b.accountCount - a.accountCount;
      case "payouts":
      default:
        if (b.disbursedPayoutsUsd !== a.disbursedPayoutsUsd) {
          return b.disbursedPayoutsUsd - a.disbursedPayoutsUsd;
        }
        return b.estimatedFeeRevenueUsd - a.estimatedFeeRevenueUsd;
    }
  });
  return sorted;
}

export function validateGroupActionRationale(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide a rationale of at least 8 characters for the risk audit log.";
  }
  return null;
}

export function validateGroupPolicy(
  policy: GroupEconomicsPolicy,
): string | null {
  if (
    !Number.isFinite(policy.baseFeeRatePct) ||
    policy.baseFeeRatePct < 0.1 ||
    policy.baseFeeRatePct > 5
  ) {
    return "Base fee rate must be between 0.1% and 5.0%.";
  }
  if (
    !Number.isFinite(policy.maxPayoutRatioCapPct) ||
    policy.maxPayoutRatioCapPct < 10 ||
    policy.maxPayoutRatioCapPct > 150
  ) {
    return "Max payout ratio cap must be between 10% and 150%.";
  }
  if (
    !Number.isFinite(policy.minMarginFloorPct) ||
    policy.minMarginFloorPct < -50 ||
    policy.minMarginFloorPct > 90
  ) {
    return "Minimum margin floor must be between -50% and 90%.";
  }
  if (
    !Number.isFinite(policy.maxBreachRateWarnPct) ||
    policy.maxBreachRateWarnPct < 10 ||
    policy.maxBreachRateWarnPct > 95
  ) {
    return "Breach rate warning must be between 10% and 95%.";
  }
  return null;
}

export function buildGroupVsPayoutsCsvRows(
  rows: GroupPayoutsRow[],
): Record<string, string | number>[] {
  return rows.map((r) => ({
    groupKey: r.key,
    groupName: r.groupName,
    serverGroupPath: r.serverGroupPath,
    platform: r.platform,
    phase: r.phaseLabel,
    accountSizeTierUsd: r.accountSizeTierUsd,
    accounts: r.accountCount,
    fundedAccounts: r.fundedCount,
    breachedAccounts: r.breachedCount,
    breachRatePct: r.breachRatePct,
    estFeeRevenueUsd: r.estimatedFeeRevenueUsd,
    disbursedPayoutsUsd: r.disbursedPayoutsUsd,
    pendingPayoutsUsd: r.pendingPayoutsUsd,
    payoutSharePct: r.payoutSharePct,
    payoutCount: r.payoutCount,
    avgPayoutUsd: r.avgPayoutUsd,
    excludedPayoutsCount: r.excludedPayoutsCount,
    netContributionUsd: r.netContributionUsd,
    payoutRatioPct: r.payoutRatioPct,
    profitMarginPct: r.profitMarginPct,
    health: r.health,
    healthNote: r.healthNote,
    governanceAction: r.governanceAction?.tag ?? "",
    governanceReason: r.governanceAction?.reason ?? "",
  }));
}
