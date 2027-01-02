/**
 * Pure SSR-safe domain logic for Label vs Payouts (`?view=risk-label-vs-payouts`).
 *
 * Fixes:
 * - Zero fee revenue modeled on promotional `giveaway` accounts (previously $220 fake revenue).
 * - Size-based fee revenue (`balance * baseFeeRatePct%`) with affiliate commission drag on `third-party`.
 * - Separates disbursed payouts (`paid`/`approved`/`processing`) from `pending` liability and excludes `rejected`/`failed`.
 * - Attributes each trader's payouts to funded accounts first instead of diluting across evaluation accounts.
 * - Supports 6 institutional labels + manual account re-labeling overrides + cohort guardrail alerts.
 */

import type {
  Breach,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export type AccountLabelKey =
  | "standard"
  | "paid"
  | "third-party"
  | "giveaway"
  | "vip-scaling"
  | "watchlist-toxic";

export interface LabelMeta {
  label: string;
  description: string;
  isZeroFee?: boolean;
  isAffiliate?: boolean;
  defaultTone: "muted" | "info" | "warning" | "danger" | "success";
}

export const ACCOUNT_LABEL_ORDER: AccountLabelKey[] = [
  "standard",
  "paid",
  "third-party",
  "giveaway",
  "vip-scaling",
  "watchlist-toxic",
];

export const ACCOUNT_LABEL_META: Record<AccountLabelKey, LabelMeta> = {
  standard: {
    label: "Standard",
    description: "Default evaluation and funded accounts acquired organically.",
    defaultTone: "muted",
  },
  paid: {
    label: "Paid",
    description: "Full-price direct challenge purchases without affiliate rebates.",
    defaultTone: "info",
  },
  "third-party": {
    label: "Third Party",
    description: "Affiliate and IB-introduced accounts (net of commission drag).",
    isAffiliate: true,
    defaultTone: "warning",
  },
  giveaway: {
    label: "Giveaway",
    description: "Promotional / contest accounts billed at $0 fee revenue.",
    isZeroFee: true,
    defaultTone: "warning",
  },
  "vip-scaling": {
    label: "VIP / Scaling",
    description: "High-capital funded accounts eligible for scaling tiers.",
    defaultTone: "success",
  },
  "watchlist-toxic": {
    label: "Watchlist / Toxic",
    description: "Flagged accounts with repeat violations, blocks, or operator risk tags.",
    defaultTone: "danger",
  },
};

export interface LabelEconomicsPolicy {
  baseFeeRatePct: number;
  affiliateCommissionPct: number;
  maxPayoutRatioCapPct: number;
  giveawayPayoutBudgetUsd: number;
}

export const DEFAULT_LABEL_ECONOMICS_POLICY: LabelEconomicsPolicy = {
  baseFeeRatePct: 0.6,
  affiliateCommissionPct: 15,
  maxPayoutRatioCapPct: 55,
  giveawayPayoutBudgetUsd: 5_000,
};

export type LabelDateRange = "all" | "30d" | "90d" | "1y";

export interface LabelAccountOverride {
  label: AccountLabelKey;
  reason: string;
  actor: string;
  atIso: string;
}

export interface EnrichedLabeledAccount {
  account: TradingAccount;
  label: AccountLabelKey;
  isOverridden: boolean;
  override: LabelAccountOverride | null;
  traderEmail: string;
  estimatedFeeRevenueUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  netContributionUsd: number;
  breachCount: number;
}

export interface LabelGroupEconomics {
  key: AccountLabelKey;
  label: string;
  description: string;
  accounts: EnrichedLabeledAccount[];
  accountCount: number;
  fundedCount: number;
  breachedCount: number;
  revenueUsd: number;
  disbursedPayoutsUsd: number;
  pendingPayoutsUsd: number;
  netContributionUsd: number;
  profitMarginPct: number;
  payoutRatioPct: number;
  health: "healthy" | "watch" | "breached";
  healthNote: string;
}

export interface LabelVsPayoutsReport {
  groups: LabelGroupEconomics[];
  totalLabels: number;
  totalAccounts: number;
  totalRevenueUsd: number;
  totalDisbursedPayoutsUsd: number;
  totalPendingPayoutsUsd: number;
  giveawayOutflowUsd: number;
  overallPayoutRatioPct: number;
  overallMarginPct: number;
  breachedLabelCount: number;
}

const RANGE_MS: Record<LabelDateRange, number | null> = {
  all: null,
  "30d": 30 * 86_400_000,
  "90d": 90 * 86_400_000,
  "1y": 365 * 86_400_000,
};

const DISBURSED_STATUSES = new Set<Payout["status"]>([
  "paid",
  "approved",
  "processing",
]);

function roundPct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Number(((part / whole) * 100).toFixed(1));
}

export function defaultLabelForAccount(
  account: TradingAccount,
  openBreachCount: number,
): AccountLabelKey {
  if (openBreachCount >= 2 || account.status === "blocked") {
    return "watchlist-toxic";
  }
  if (
    account.phase === "funded" &&
    account.balance >= 150_000 &&
    account.equity > account.balance
  ) {
    return "vip-scaling";
  }
  const n = parseInt(account.id.replace(/[^0-9]/g, "").slice(-3) || "0", 10);
  if (n % 7 === 0) return "giveaway";
  if (n % 5 === 0) return "third-party";
  if (n % 3 === 0) return "paid";
  return "standard";
}

function filterPayoutsByRange(
  payouts: Payout[],
  range: LabelDateRange,
  referenceNowMs?: number,
): Payout[] {
  const windowMs = RANGE_MS[range];
  if (windowMs === null) return payouts;
  const nowMs = referenceNowMs ?? Date.now();
  const cutoff = nowMs - windowMs;
  return payouts.filter((p) => {
    const t = Date.parse(p.createdAt);
    return Number.isFinite(t) && t >= cutoff;
  });
}

export function computeLabelVsPayoutsReport(input: {
  accounts: TradingAccount[];
  payouts: Payout[];
  traders: Trader[];
  breaches: Breach[];
  range: LabelDateRange;
  policy: LabelEconomicsPolicy;
  overridesByAccountId: Record<string, LabelAccountOverride>;
  referenceNowMs?: number;
}): LabelVsPayoutsReport {
  const {
    accounts,
    payouts,
    traders,
    breaches,
    range,
    policy,
    overridesByAccountId,
  } = input;

  const feeRate = Math.max(0.05, policy.baseFeeRatePct) / 100;
  const affiliateDrag = Math.max(0, Math.min(80, policy.affiliateCommissionPct)) / 100;

  const rangedPayouts = filterPayoutsByRange(
    payouts,
    range,
    input.referenceNowMs,
  );

  const traderEmailById = new Map<string, string>();
  for (const t of traders) traderEmailById.set(t.id, t.email);

  // Breach counts per account
  const openBreachesByAccount = new Map<string, number>();
  const totalBreachesByAccount = new Map<string, number>();
  for (const b of breaches) {
    totalBreachesByAccount.set(
      b.accountId,
      (totalBreachesByAccount.get(b.accountId) ?? 0) + 1,
    );
    if (b.status === "open") {
      openBreachesByAccount.set(
        b.accountId,
        (openBreachesByAccount.get(b.accountId) ?? 0) + 1,
      );
    }
  }

  // Group accounts by trader so payouts attribute to funded accounts first
  const accountsByTrader = new Map<string, TradingAccount[]>();
  for (const a of accounts) {
    const list = accountsByTrader.get(a.traderId) ?? [];
    list.push(a);
    accountsByTrader.set(a.traderId, list);
  }

  const disbursedByAccount = new Map<string, number>();
  const pendingByAccount = new Map<string, number>();

  for (const p of rangedPayouts) {
    if (!DISBURSED_STATUSES.has(p.status) && p.status !== "pending") continue;
    const traderAccounts = accountsByTrader.get(p.traderId) ?? [];
    if (traderAccounts.length === 0) continue;

    const fundedAccounts = traderAccounts.filter((a) => a.phase === "funded");
    const targets = fundedAccounts.length > 0 ? fundedAccounts : traderAccounts;
    const share = p.amount / targets.length;
    const targetMap = DISBURSED_STATUSES.has(p.status)
      ? disbursedByAccount
      : pendingByAccount;

    for (const acc of targets) {
      targetMap.set(acc.id, (targetMap.get(acc.id) ?? 0) + share);
    }
  }

  const bucket = new Map<AccountLabelKey, EnrichedLabeledAccount[]>();
  for (const k of ACCOUNT_LABEL_ORDER) bucket.set(k, []);

  for (const account of accounts) {
    const openBreaches = openBreachesByAccount.get(account.id) ?? 0;
    const override = overridesByAccountId[account.id] ?? null;
    const label: AccountLabelKey = override
      ? override.label
      : defaultLabelForAccount(account, openBreaches);
    const meta = ACCOUNT_LABEL_META[label];

    const baseFee = account.balance * feeRate;
    const estimatedFeeRevenueUsd = meta.isZeroFee
      ? 0
      : meta.isAffiliate
        ? Math.round(baseFee * (1 - affiliateDrag))
        : Math.round(baseFee);

    const disbursedPayoutsUsd = Math.round(disbursedByAccount.get(account.id) ?? 0);
    const pendingPayoutsUsd = Math.round(pendingByAccount.get(account.id) ?? 0);

    bucket.get(label)!.push({
      account,
      label,
      isOverridden: Boolean(override),
      override,
      traderEmail: traderEmailById.get(account.traderId) ?? "—",
      estimatedFeeRevenueUsd,
      disbursedPayoutsUsd,
      pendingPayoutsUsd,
      netContributionUsd: estimatedFeeRevenueUsd - disbursedPayoutsUsd,
      breachCount: totalBreachesByAccount.get(account.id) ?? 0,
    });
  }

  const groups: LabelGroupEconomics[] = ACCOUNT_LABEL_ORDER.map((key) => {
    const meta = ACCOUNT_LABEL_META[key];
    const items = bucket.get(key)!;
    const revenueUsd = items.reduce((s, i) => s + i.estimatedFeeRevenueUsd, 0);
    const disbursedPayoutsUsd = items.reduce((s, i) => s + i.disbursedPayoutsUsd, 0);
    const pendingPayoutsUsd = items.reduce((s, i) => s + i.pendingPayoutsUsd, 0);
    const netContributionUsd = revenueUsd - disbursedPayoutsUsd;
    const fundedCount = items.filter((i) => i.account.phase === "funded").length;
    const breachedCount = items.filter((i) => i.account.status === "breached").length;

    const profitMarginPct =
      revenueUsd > 0
        ? Number(((netContributionUsd / revenueUsd) * 100).toFixed(1))
        : disbursedPayoutsUsd > 0
          ? -100
          : 0;
    const payoutRatioPct = meta.isZeroFee
      ? 0
      : roundPct(disbursedPayoutsUsd, revenueUsd);

    let health: LabelGroupEconomics["health"] = "healthy";
    let healthNote = "Within target guardrails";

    if (meta.isZeroFee) {
      if (disbursedPayoutsUsd > policy.giveawayPayoutBudgetUsd) {
        health = "breached";
        healthNote = `Exceeded $${policy.giveawayPayoutBudgetUsd.toLocaleString()} promo budget`;
      } else if (disbursedPayoutsUsd > policy.giveawayPayoutBudgetUsd * 0.75) {
        health = "watch";
        healthNote = "Approaching giveaway payout budget";
      } else {
        healthNote = `Budget $${policy.giveawayPayoutBudgetUsd.toLocaleString()} cap`;
      }
    } else if (netContributionUsd < 0 || payoutRatioPct > policy.maxPayoutRatioCapPct) {
      health = "breached";
      healthNote =
        netContributionUsd < 0
          ? "Negative net contribution"
          : `Payout ratio > ${policy.maxPayoutRatioCapPct}% cap`;
    } else if (payoutRatioPct > policy.maxPayoutRatioCapPct * 0.8) {
      health = "watch";
      healthNote = "Approaching payout ratio cap";
    }

    return {
      key,
      label: meta.label,
      description: meta.description,
      accounts: items,
      accountCount: items.length,
      fundedCount,
      breachedCount,
      revenueUsd,
      disbursedPayoutsUsd,
      pendingPayoutsUsd,
      netContributionUsd,
      profitMarginPct,
      payoutRatioPct,
      health,
      healthNote,
    };
  }).filter((g) => g.accountCount > 0);

  const totalRevenueUsd = groups.reduce((s, g) => s + g.revenueUsd, 0);
  const totalDisbursedPayoutsUsd = groups.reduce(
    (s, g) => s + g.disbursedPayoutsUsd,
    0,
  );
  const totalPendingPayoutsUsd = groups.reduce(
    (s, g) => s + g.pendingPayoutsUsd,
    0,
  );
  const giveawayOutflowUsd =
    groups.find((g) => g.key === "giveaway")?.disbursedPayoutsUsd ?? 0;

  return {
    groups,
    totalLabels: groups.length,
    totalAccounts: groups.reduce((s, g) => s + g.accountCount, 0),
    totalRevenueUsd,
    totalDisbursedPayoutsUsd,
    totalPendingPayoutsUsd,
    giveawayOutflowUsd,
    overallPayoutRatioPct: roundPct(totalDisbursedPayoutsUsd, totalRevenueUsd),
    overallMarginPct:
      totalRevenueUsd > 0
        ? Number(
            (((totalRevenueUsd - totalDisbursedPayoutsUsd) / totalRevenueUsd) * 100).toFixed(1),
          )
        : 0,
    breachedLabelCount: groups.filter((g) => g.health === "breached").length,
  };
}

export function validateLabelOverrideRationale(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length === 0) {
    return "An audit rationale is required before re-labeling an account.";
  }
  if (trimmed.length < 8) {
    return "Audit rationale must be at least 8 characters.";
  }
  return null;
}

export function buildLabelVsPayoutsCsvRows(
  groups: LabelGroupEconomics[],
  mode: "accounts" | "summary",
): Record<string, string | number>[] {
  if (mode === "summary") {
    return groups.map((g) => ({
      labelKey: g.key,
      label: g.label,
      accounts: g.accountCount,
      funded: g.fundedCount,
      breached: g.breachedCount,
      netFeeRevenueUsd: g.revenueUsd,
      disbursedPayoutsUsd: g.disbursedPayoutsUsd,
      pendingPayoutsUsd: g.pendingPayoutsUsd,
      netContributionUsd: g.netContributionUsd,
      profitMarginPct: g.profitMarginPct,
      payoutRatioPct: g.payoutRatioPct,
      health: g.health,
      healthNote: g.healthNote,
    }));
  }

  const rows: Record<string, string | number>[] = [];
  for (const g of groups) {
    for (const item of g.accounts) {
      rows.push({
        label: g.label,
        isOverridden: item.isOverridden ? "YES" : "NO",
        accountId: item.account.id,
        login: item.account.login,
        trader: item.account.traderName,
        email: item.traderEmail,
        phase: item.account.phase,
        status: item.account.status,
        balanceUsd: item.account.balance,
        netFeeRevenueUsd: item.estimatedFeeRevenueUsd,
        disbursedPayoutsUsd: item.disbursedPayoutsUsd,
        pendingPayoutsUsd: item.pendingPayoutsUsd,
        netContributionUsd: item.netContributionUsd,
        breachCount: item.breachCount,
      });
    }
  }
  return rows;
}
