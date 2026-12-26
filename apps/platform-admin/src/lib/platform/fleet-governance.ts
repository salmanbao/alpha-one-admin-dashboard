/**
 * Pure domain helpers for fleet-wide PFaaS governance:
 *   1. Cross-tenant funded capital & drawdown exposure rollups
 *   2. Trading server & liquidity bridge cluster utilization
 *   3. Platform financial & invoice line-item breakdown
 *   4. Cross-tenant live queue rollups (KYC / Risk / Payouts / Support)
 */

import type { TenantContext } from "./types";

export interface AccountSnapshot {
  id: string;
  tenantId: string;
  platform: string;
  type: "challenge" | "funded" | "demo";
  balance: number;
  equity: number;
  status: string;
}

export interface BreachSnapshot {
  id: string;
  tenantId: string;
  severity: "warning" | "critical";
  status: "open" | "acknowledged" | "resolved";
}

export interface PositionSnapshot {
  id: string;
  tenantId: string;
  pnl: number;
  volume: number;
}

export interface TenantRiskExposureRow {
  tenantId: string;
  tenantName: string;
  plan: string;
  status: string;
  fundedAccounts: number;
  challengeAccounts: number;
  breachedAccounts: number;
  fundedCapital: number;
  floatingPnl: number;
  netEquity: number;
  utilizationPct: number;
  openBreaches: number;
  criticalBreaches: number;
  riskTier: "healthy" | "elevated" | "critical";
}

export interface FleetRiskSummary {
  totalFundedCapital: number;
  totalFundedAccounts: number;
  totalChallengeAccounts: number;
  totalFloatingPnl: number;
  totalOpenBreaches: number;
  criticalFirms: number;
  rows: TenantRiskExposureRow[];
}

export function computeFleetRiskExposure(
  tenants: ReadonlyArray<Pick<TenantContext, "id" | "name" | "plan" | "status">>,
  accounts: ReadonlyArray<AccountSnapshot>,
  breaches: ReadonlyArray<BreachSnapshot>,
  positions: ReadonlyArray<PositionSnapshot>,
  riskProfiles?: ReadonlyArray<{ tenantId: string; fundedCapitalCapUsd: number }>,
): FleetRiskSummary {
  const firms = tenants.filter((t) => t.id !== "platform");
  const profileMap = new Map((riskProfiles ?? []).map((p) => [p.tenantId, p]));
  const rows: TenantRiskExposureRow[] = firms.map((t) => {
    const tAcc = accounts.filter((a) => a.tenantId === t.id);
    const funded = tAcc.filter((a) => a.type === "funded");
    const challenge = tAcc.filter((a) => a.type === "challenge");
    const breached = tAcc.filter((a) => a.status === "breached");

    const fundedCapital = funded.reduce((s, a) => s + a.balance, 0);
    const netEquity = tAcc.reduce((s, a) => s + a.equity, 0);
    const floatingPnl = positions
      .filter((p) => p.tenantId === t.id)
      .reduce((s, p) => s + p.pnl, 0);

    const openBreachesList = breaches.filter((b) => b.tenantId === t.id && b.status !== "resolved");
    const criticalBreaches = openBreachesList.filter((b) => b.severity === "critical").length;

    const fallbackCap = t.plan === "enterprise" ? 2_500_000 : t.plan === "scale" ? 1_200_000 : t.plan === "growth" ? 600_000 : 250_000;
    const capLimit = profileMap.get(t.id)?.fundedCapitalCapUsd ?? fallbackCap;
    const utilizationPct = capLimit > 0 ? Math.min(100, Math.round((fundedCapital / capLimit) * 100)) : 0;

    const riskTier: TenantRiskExposureRow["riskTier"] =
      criticalBreaches >= 2 || utilizationPct >= 90 || breached.length >= 6
        ? "critical"
        : openBreachesList.length >= 3 || utilizationPct >= 65
        ? "elevated"
        : "healthy";

    return {
      tenantId: t.id,
      tenantName: t.name,
      plan: t.plan,
      status: t.status,
      fundedAccounts: funded.length,
      challengeAccounts: challenge.length,
      breachedAccounts: breached.length,
      fundedCapital,
      floatingPnl,
      netEquity,
      utilizationPct,
      openBreaches: openBreachesList.length,
      criticalBreaches,
      riskTier,
    };
  });

  rows.sort((a, b) => b.fundedCapital - a.fundedCapital);

  return {
    totalFundedCapital: rows.reduce((s, r) => s + r.fundedCapital, 0),
    totalFundedAccounts: rows.reduce((s, r) => s + r.fundedAccounts, 0),
    totalChallengeAccounts: rows.reduce((s, r) => s + r.challengeAccounts, 0),
    totalFloatingPnl: rows.reduce((s, r) => s + r.floatingPnl, 0),
    totalOpenBreaches: rows.reduce((s, r) => s + r.openBreaches, 0),
    criticalFirms: rows.filter((r) => r.riskTier === "critical").length,
    rows,
  };
}

export interface BrokerServerCluster {
  id: string;
  name: string;
  engine:
    | "MT4"
    | "MT5"
    | "cTrader"
    | "TradeLocker"
    | "DXTrade"
    | "Match-Trader"
    | "Rithmic"
    | "Tradovate"
    | "CQG"
    | "DAS Trader"
    | "Sterling Trader"
    | "Bybit Institutional";
  region: string;
  primaryBridge: string;
  failoverBridge: string;
  status: "operational" | "degraded" | "draining" | "offline";
  latencyMs: number;
  tickRatePerSec: number;
  licenseCapacity: number;
  assignedTenantIds: string[];
}

export const DEFAULT_BROKER_CLUSTERS: BrokerServerCluster[] = [
  {
    id: "srv-mt4-ld4",
    name: "MT4-Live-LD4-Cluster-A",
    engine: "MT4",
    region: "eu-west-1 (LD4)",
    primaryBridge: "oneZero Hub LD4",
    failoverBridge: "PrimeXM LD4",
    status: "operational",
    latencyMs: 16,
    tickRatePerSec: 3420,
    licenseCapacity: 4000,
    assignedTenantIds: ["tenant-alpha"],
  },
  {
    id: "srv-mt5-ny4",
    name: "MT5-Live-NY4-Cluster-A",
    engine: "MT5",
    region: "us-east-1 (NY4)",
    primaryBridge: "oneZero Hub NY4",
    failoverBridge: "PrimeXM LD4",
    status: "operational",
    latencyMs: 14,
    tickRatePerSec: 4820,
    licenseCapacity: 5000,
    assignedTenantIds: ["tenant-alpha", "tenant-gamma"],
  },
  {
    id: "srv-mt5-ld4",
    name: "MT5-Live-LD4-Cluster-B",
    engine: "MT5",
    region: "eu-west-1 (LD4)",
    primaryBridge: "PrimeXM LD4",
    failoverBridge: "oneZero Hub NY4",
    status: "degraded",
    latencyMs: 68,
    tickRatePerSec: 3910,
    licenseCapacity: 5000,
    assignedTenantIds: ["tenant-beta"],
  },
  {
    id: "srv-trl-eu",
    name: "TradeLocker-FX-EU-01",
    engine: "TradeLocker",
    region: "eu-central-1 (FR2)",
    primaryBridge: "TradeLocker Bridge",
    failoverBridge: "oneZero Hub LD4",
    status: "operational",
    latencyMs: 18,
    tickRatePerSec: 2380,
    licenseCapacity: 3500,
    assignedTenantIds: ["tenant-alpha"],
  },
  {
    id: "srv-dxt-us",
    name: "DXTrade-Inst-US-01",
    engine: "DXTrade",
    region: "us-east-1 (NY4)",
    primaryBridge: "Devexperts FIX",
    failoverBridge: "Currenex NY4",
    status: "operational",
    latencyMs: 19,
    tickRatePerSec: 2650,
    licenseCapacity: 3000,
    assignedTenantIds: ["tenant-alpha", "tenant-beta", "tenant-delta"],
  },
  {
    id: "srv-ctr-ty3",
    name: "cTrader-APAC-TY3",
    engine: "cTrader",
    region: "ap-southeast-1 (TY3/SG1)",
    primaryBridge: "Spotware Cloud SG",
    failoverBridge: "Spotware Cloud LD4",
    status: "operational",
    latencyMs: 27,
    tickRatePerSec: 2140,
    licenseCapacity: 2500,
    assignedTenantIds: ["tenant-alpha"],
  },
  {
    id: "srv-mtr-eu",
    name: "MatchTrader-EU-01",
    engine: "Match-Trader",
    region: "eu-central-1 (FR2)",
    primaryBridge: "Match-Liquidity Bridge",
    failoverBridge: "Brokeree Bridge",
    status: "operational",
    latencyMs: 22,
    tickRatePerSec: 1790,
    licenseCapacity: 2000,
    assignedTenantIds: [],
  },
  {
    id: "srv-rith-chi",
    name: "Rithmic-CME-Aurora-01",
    engine: "Rithmic",
    region: "us-central-1 (Aurora IL)",
    primaryBridge: "CME Globex Rithmic",
    failoverBridge: "CQG Aurora Backup",
    status: "operational",
    latencyMs: 6,
    tickRatePerSec: 9120,
    licenseCapacity: 6000,
    assignedTenantIds: ["tenant-gamma"],
  },
  {
    id: "srv-trdv-chi",
    name: "Tradovate-CME-01",
    engine: "Tradovate",
    region: "us-central-1 (Aurora IL)",
    primaryBridge: "Tradovate Execution API",
    failoverBridge: "CME Globex Rithmic",
    status: "operational",
    latencyMs: 9,
    tickRatePerSec: 6440,
    licenseCapacity: 4000,
    assignedTenantIds: ["tenant-gamma"],
  },
  {
    id: "srv-cqg-chi",
    name: "CQG-Futures-01",
    engine: "CQG",
    region: "us-central-1 (Chicago)",
    primaryBridge: "CQG Integrated Client",
    failoverBridge: "Rithmic Aurora Backup",
    status: "operational",
    latencyMs: 11,
    tickRatePerSec: 5280,
    licenseCapacity: 3000,
    assignedTenantIds: ["tenant-gamma"],
  },
  {
    id: "srv-das-nj",
    name: "DAS-Equities-NJ2-01",
    engine: "DAS Trader",
    region: "us-east-1 (Carteret NJ2)",
    primaryBridge: "Nasdaq TotalView + OPRA",
    failoverBridge: "CTA/UTP SIP Backup",
    status: "operational",
    latencyMs: 8,
    tickRatePerSec: 8250,
    licenseCapacity: 2500,
    assignedTenantIds: ["tenant-delta"],
  },
  {
    id: "srv-stl-ny",
    name: "Sterling-Options-NY4-01",
    engine: "Sterling Trader",
    region: "us-east-1 (NY4)",
    primaryBridge: "OPRA Direct + Locate API",
    failoverBridge: "Cboe One Feed",
    status: "operational",
    latencyMs: 12,
    tickRatePerSec: 5940,
    licenseCapacity: 2000,
    assignedTenantIds: ["tenant-delta"],
  },
  {
    id: "srv-byb-sg",
    name: "Bybit-Crypto-SG1-01",
    engine: "Bybit Institutional",
    region: "ap-southeast-1 (SG1)",
    primaryBridge: "Bybit UTA WebSocket",
    failoverBridge: "Coinbase Prime FIX",
    status: "operational",
    latencyMs: 15,
    tickRatePerSec: 11400,
    licenseCapacity: 8000,
    assignedTenantIds: ["tenant-beta"],
  },
];

export interface ClusterUtilizationRow extends BrokerServerCluster {
  activeAccounts: number;
  utilizationPct: number;
}

export function computeClusterUtilization(
  clusters: ReadonlyArray<BrokerServerCluster>,
  accounts: ReadonlyArray<Pick<AccountSnapshot, "tenantId" | "platform" | "status">>,
): ClusterUtilizationRow[] {
  return clusters.map((cluster) => {
    const activeAccounts = accounts.filter(
      (a) =>
        cluster.assignedTenantIds.includes(a.tenantId) &&
        a.platform.toLowerCase() === cluster.engine.toLowerCase() &&
        a.status !== "breached",
    ).length;
    const utilizationPct =
      cluster.licenseCapacity > 0
        ? Math.min(100, Math.round((activeAccounts / cluster.licenseCapacity) * 100))
        : 0;
    return {
      ...cluster,
      activeAccounts,
      utilizationPct,
    };
  });
}

export interface InvoiceInput {
  id: string;
  tenantId: string;
  tenantName?: string;
  status: string;
  total: number;
  subtotal?: number;
  tax?: number;
  lines: ReadonlyArray<{ description: string; amount: number }>;
}

export interface FinancialBreakdown {
  mrr: number;
  arr: number;
  planRevenue: number;
  usageRevenue: number;
  taxAndFeesRevenue: number;
  planPct: number;
  usagePct: number;
  taxAndFeesPct: number;
  paidCount: number;
  pendingCount: number;
  pastDueCount: number;
  disputedCount: number;
  outstandingTotal: number;
}

export function computeInvoiceFinancialBreakdown(
  invoices: ReadonlyArray<InvoiceInput>,
): FinancialBreakdown {
  const activeInvoices = invoices.filter((i) => i.status !== "cancelled");
  const mrr = activeInvoices.reduce((s, inv) => s + inv.total, 0);
  const arr = mrr * 12;

  let planRevenue = 0;
  let usageRevenue = 0;
  let slaCredits = 0;
  let lineTotal = 0;

  for (const inv of activeInvoices) {
    for (const line of inv.lines) {
      lineTotal += line.amount;
      if (line.amount < 0 && /sla|credit|discount/i.test(line.description)) {
        slaCredits += line.amount;
      } else if (/overage|usage|storage|api|sms|email/i.test(line.description)) {
        usageRevenue += line.amount;
      } else {
        planRevenue += line.amount;
      }
    }
  }

  const taxAndFeesRevenue = Math.max(0, mrr - lineTotal);
  const grossDenom = Math.max(1, planRevenue + usageRevenue + taxAndFeesRevenue);

  const paidCount = activeInvoices.filter((i) => i.status === "paid").length;
  const pendingCount = activeInvoices.filter((i) => i.status === "draft" || i.status === "sent").length;
  const pastDueCount = activeInvoices.filter((i) => i.status === "past due").length;
  const disputedCount = activeInvoices.filter((i) => i.status === "disputed").length;

  const outstandingTotal = activeInvoices
    .filter((i) => i.status !== "paid")
    .reduce((s, i) => s + i.total, 0);

  return {
    mrr,
    arr,
    planRevenue: Math.round(planRevenue),
    usageRevenue: Math.round(usageRevenue),
    taxAndFeesRevenue: Math.round(taxAndFeesRevenue),
    planPct: mrr > 0 ? Math.round((planRevenue / grossDenom) * 100) : 0,
    usagePct: mrr > 0 ? Math.round((usageRevenue / grossDenom) * 100) : 0,
    taxAndFeesPct:
      mrr > 0
        ? Math.max(
            0,
            100 -
              Math.round((planRevenue / grossDenom) * 100) -
              Math.round((usageRevenue / grossDenom) * 100),
          )
        : 0,
    paidCount,
    pendingCount,
    pastDueCount,
    disputedCount,
    outstandingTotal: Math.max(0, outstandingTotal + slaCredits * 0),
  };
}

export interface LiveQueueMetric {
  count: number;
  oldestHours: number;
  slaBreached: boolean;
}

export interface LiveQueueRollup {
  kyc: LiveQueueMetric;
  risk: LiveQueueMetric;
  payouts: LiveQueueMetric;
  support: LiveQueueMetric;
  totalOpen: number;
}

function oldestAgeHours(timestamps: string[], nowMs: number): number {
  let maxHours = 0;
  for (const iso of timestamps) {
    const ts = new Date(iso).getTime();
    if (!Number.isFinite(ts)) continue;
    const h = Math.max(0, Math.floor((nowMs - ts) / 3_600_000));
    if (h > maxHours) maxHours = h;
  }
  return maxHours;
}

export function computeLiveQueueRollup(
  input: {
    kycTimestamps: string[];
    riskTimestamps: string[];
    payoutTimestamps: string[];
    supportTimestamps: string[];
  },
  nowMs: number = Date.now(),
): LiveQueueRollup {
  const kycAge = oldestAgeHours(input.kycTimestamps, nowMs);
  const riskAge = oldestAgeHours(input.riskTimestamps, nowMs);
  const payoutAge = oldestAgeHours(input.payoutTimestamps, nowMs);
  const supportAge = oldestAgeHours(input.supportTimestamps, nowMs);

  return {
    kyc: { count: input.kycTimestamps.length, oldestHours: kycAge, slaBreached: kycAge > 24 },
    risk: { count: input.riskTimestamps.length, oldestHours: riskAge, slaBreached: riskAge > 12 },
    payouts: { count: input.payoutTimestamps.length, oldestHours: payoutAge, slaBreached: payoutAge > 24 },
    support: { count: input.supportTimestamps.length, oldestHours: supportAge, slaBreached: supportAge > 24 },
    totalOpen:
      input.kycTimestamps.length +
      input.riskTimestamps.length +
      input.payoutTimestamps.length +
      input.supportTimestamps.length,
  };
}
