"use client";

/**
 * Daily Financial Reconciliation & Net Cash-Flow Ledger
 *
 * Nets daily:
 *   Challenge Sales − Refunds/Chargebacks − Approved Payouts − Accrued Affiliate Commissions = Net Cash Flow
 * with cumulative running net cash-flow column, Challenge Tier + Payment Rail
 * filters, and CSV export.
 *
 * Mounted as a reusable tab panel on AccountingOverviewPage & ReconciliationPage
 * and exposed as route-only view `daily-cashflow-ledger`.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { exportToCsv } from "@/lib/platform/export-utils";
import { hashStr } from "@/lib/platform/mock-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  Download,
  ExternalLink,
  TrendingUp,
  Wallet,
} from "lucide-react";

const CHALLENGE_TIERS = ["All", "$10K", "$25K", "$50K", "$100K", "$200K", "Instant"] as const;
const PAYMENT_RAILS = [
  "All",
  "Card / Stripe",
  "Match2Pay Crypto",
  "NOWPayments",
  "Bank Wire",
  "Rise",
] as const;

type ChallengeTierFilter = (typeof CHALLENGE_TIERS)[number];
type PaymentRailFilter = (typeof PAYMENT_RAILS)[number];

interface LedgerSeedEntry {
  date: string;
  tier: Exclude<ChallengeTierFilter, "All">;
  rail: Exclude<PaymentRailFilter, "All">;
  challengeSales: number;
  refundsChargebacks: number;
  approvedPayouts: number;
  affiliateCommissions: number;
}

export interface DailyCashflowRow {
  date: string;
  challengeSales: number;
  refundsChargebacks: number;
  approvedPayouts: number;
  affiliateCommissions: number;
  netCashFlow: number;
  cumulativeNetCashFlow: number;
  orderCount: number;
}

function buildSeedEntries(tenantId: string): LedgerSeedEntry[] {
  const entries: LedgerSeedEntry[] = [];
  const tiers = CHALLENGE_TIERS.slice(1) as Exclude<ChallengeTierFilter, "All">[];
  const rails = PAYMENT_RAILS.slice(1) as Exclude<PaymentRailFilter, "All">[];
  const baseSeed = hashStr(tenantId || "platform");

  for (let dayOffset = 13; dayOffset >= 0; dayOffset--) {
    const d = new Date();
    d.setDate(d.getDate() - dayOffset);
    const date = d.toISOString().slice(0, 10);

    for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
      const tier = tiers[tIdx];
      const rail = rails[(dayOffset + tIdx + baseSeed) % rails.length];
      const h = hashStr(`${tenantId}:${date}:${tier}:${rail}`);

      const tierScale =
        tier === "$200K"
          ? 2.2
          : tier === "$100K"
            ? 1.9
            : tier === "Instant"
              ? 1.5
              : tier === "$50K"
                ? 1.3
                : tier === "$25K"
                  ? 0.9
                  : 0.6;

      const challengeSales = Math.round((1400 + (h % 2600)) * tierScale);
      const refundsChargebacks = (h % 5 === 0) ? Math.round(challengeSales * 0.08) : Math.round(challengeSales * 0.02);
      const approvedPayouts = Math.round(challengeSales * (0.28 + ((h >>> 3) % 24) / 100));
      const affiliateCommissions = Math.round(challengeSales * (0.09 + ((h >>> 6) % 6) / 100));

      entries.push({
        date,
        tier,
        rail,
        challengeSales,
        refundsChargebacks,
        approvedPayouts,
        affiliateCommissions,
      });
    }
  }
  return entries;
}

export function DailyCashflowLedgerPanel({
  showOpenFullLink = false,
}: {
  showOpenFullLink?: boolean;
}) {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";

  const [tierFilter, setTierFilter] = useState<ChallengeTierFilter>("All");
  const [railFilter, setRailFilter] = useState<PaymentRailFilter>("All");

  const seedEntries = useMemo(() => buildSeedEntries(tid), [tid]);

  const rows = useMemo<DailyCashflowRow[]>(() => {
    const filtered = seedEntries.filter((e) => {
      if (tierFilter !== "All" && e.tier !== tierFilter) return false;
      if (railFilter !== "All" && e.rail !== railFilter) return false;
      return true;
    });

    const byDate = new Map<
      string,
      { sales: number; refunds: number; payouts: number; commissions: number; count: number }
    >();
    for (const e of filtered) {
      const prev = byDate.get(e.date) ?? {
        sales: 0,
        refunds: 0,
        payouts: 0,
        commissions: 0,
        count: 0,
      };
      byDate.set(e.date, {
        sales: prev.sales + e.challengeSales,
        refunds: prev.refunds + e.refundsChargebacks,
        payouts: prev.payouts + e.approvedPayouts,
        commissions: prev.commissions + e.affiliateCommissions,
        count: prev.count + 1,
      });
    }

    const sortedDates = [...byDate.keys()].sort((a, b) => a.localeCompare(b));
    let cumulative = 0;
    const out: DailyCashflowRow[] = [];
    for (const date of sortedDates) {
      const b = byDate.get(date)!;
      const net = b.sales - b.refunds - b.payouts - b.commissions;
      cumulative += net;
      out.push({
        date,
        challengeSales: b.sales,
        refundsChargebacks: b.refunds,
        approvedPayouts: b.payouts,
        affiliateCommissions: b.commissions,
        netCashFlow: net,
        cumulativeNetCashFlow: cumulative,
        orderCount: b.count * 4,
      });
    }
    return out.reverse(); // most recent day first
  }, [seedEntries, tierFilter, railFilter]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        sales: acc.sales + r.challengeSales,
        refunds: acc.refunds + r.refundsChargebacks,
        payouts: acc.payouts + r.approvedPayouts,
        commissions: acc.commissions + r.affiliateCommissions,
        net: acc.net + r.netCashFlow,
      }),
      { sales: 0, refunds: 0, payouts: 0, commissions: 0, net: 0 },
    );
  }, [rows]);

  const handleExportCsv = () => {
    exportToCsv(
      rows,
      [
        { key: "date", header: "Date", value: (r) => r.date },
        { key: "challengeSales", header: "Challenge Sales", value: (r) => r.challengeSales },
        { key: "refundsChargebacks", header: "Refunds & Chargebacks", value: (r) => r.refundsChargebacks },
        { key: "approvedPayouts", header: "Approved Payouts", value: (r) => r.approvedPayouts },
        { key: "affiliateCommissions", header: "Accrued Affiliate Commissions", value: (r) => r.affiliateCommissions },
        { key: "netCashFlow", header: "Daily Net Cash Flow", value: (r) => r.netCashFlow },
        { key: "cumulativeNetCashFlow", header: "Cumulative Net Cash Flow", value: (r) => r.cumulativeNetCashFlow },
      ],
      `daily-net-cashflow-${tierFilter.replace(/\W+/g, "")}-${railFilter.replace(/\W+/g, "")}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <MetricCard
          label="Challenge Sales"
          value={formatCurrency(totals.sales, currency)}
          icon={ArrowUpCircle}
          tone="positive"
        />
        <MetricCard
          label="Refunds / CBs"
          value={`-${formatCurrency(totals.refunds, currency)}`}
          icon={ArrowDownCircle}
          tone="negative"
        />
        <MetricCard
          label="Approved Payouts"
          value={`-${formatCurrency(totals.payouts, currency)}`}
          icon={ArrowDownCircle}
          tone="negative"
        />
        <MetricCard
          label="Affiliate Comm."
          value={`-${formatCurrency(totals.commissions, currency)}`}
          icon={TrendingUp}
          tone="warning"
        />
        <MetricCard
          label="Net Cash Flow (14d)"
          value={formatCurrency(totals.net, currency)}
          icon={Wallet}
          tone={totals.net >= 0 ? "positive" : "negative"}
        />
      </div>

      {/* Filters & Export bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Challenge Tier:</span>
            <Select
              value={tierFilter}
              onValueChange={(v) => setTierFilter(v as ChallengeTierFilter)}
            >
              <SelectTrigger className="h-8 w-32 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHALLENGE_TIERS.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Payment Rail:</span>
            <Select
              value={railFilter}
              onValueChange={(v) => setRailFilter(v as PaymentRailFilter)}
            >
              <SelectTrigger className="h-8 w-44 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_RAILS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {(tierFilter !== "All" || railFilter !== "All") && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={() => {
                setTierFilter("All");
                setRailFilter("All");
              }}
            >
              Reset filters
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {showOpenFullLink ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 gap-1 text-xs"
              onClick={() => navigate("daily-cashflow-ledger")}
            >
              <ExternalLink className="h-3.5 w-3.5" /> Full Ledger
            </Button>
          ) : null}
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Daily accounting breakdown table */}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3.5 py-2.5">Date</th>
              <th className="px-3.5 py-2.5 text-right">Challenge Sales</th>
              <th className="px-3.5 py-2.5 text-right">Refunds / CB</th>
              <th className="px-3.5 py-2.5 text-right">Approved Payouts</th>
              <th className="px-3.5 py-2.5 text-right">Affiliate Comm.</th>
              <th className="px-3.5 py-2.5 text-right">Net Cash Flow</th>
              <th className="px-3.5 py-2.5 text-right">Cumulative Net</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                  No ledger entries match the selected tier and payment rail.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.date} className="hover:bg-muted/30">
                  <td className="px-3.5 py-2.5 font-mono font-medium text-foreground">
                    {r.date}
                    <Badge variant="outline" className="ml-2 text-[9px] font-normal">
                      {r.orderCount} txns
                    </Badge>
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    +{formatCurrency(r.challengeSales, currency)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-rose-600 dark:text-rose-400">
                    -{formatCurrency(r.refundsChargebacks, currency)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-rose-600 dark:text-rose-400">
                    -{formatCurrency(r.approvedPayouts, currency)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-amber-600 dark:text-amber-400">
                    -{formatCurrency(r.affiliateCommissions, currency)}
                  </td>
                  <td
                    className={`px-3.5 py-2.5 text-right font-mono font-bold ${
                      r.netCashFlow >= 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-rose-700 dark:text-rose-400"
                    }`}
                  >
                    {r.netCashFlow >= 0 ? "+" : ""}
                    {formatCurrency(r.netCashFlow, currency)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-foreground">
                    {formatCurrency(r.cumulativeNetCashFlow, currency)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 ? (
            <tfoot className="border-t-2 bg-muted/40 font-mono text-xs font-bold">
              <tr>
                <td className="px-3.5 py-2.5 font-sans text-foreground">14-Day Total</td>
                <td className="px-3.5 py-2.5 text-right text-emerald-600">
                  +{formatCurrency(totals.sales, currency)}
                </td>
                <td className="px-3.5 py-2.5 text-right text-rose-600">
                  -{formatCurrency(totals.refunds, currency)}
                </td>
                <td className="px-3.5 py-2.5 text-right text-rose-600">
                  -{formatCurrency(totals.payouts, currency)}
                </td>
                <td className="px-3.5 py-2.5 text-right text-amber-600">
                  -{formatCurrency(totals.commissions, currency)}
                </td>
                <td className="px-3.5 py-2.5 text-right text-foreground">
                  {totals.net >= 0 ? "+" : ""}
                  {formatCurrency(totals.net, currency)}
                </td>
                <td className="px-3.5 py-2.5 text-right text-foreground">
                  {formatCurrency(totals.net, currency)}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}

export function DailyCashflowLedgerPage() {
  return (
    <Page>
      <PageHeader
        title="Daily Reconciliation & Net Cash-Flow Ledger"
        description="Daily netting of Challenge Sales − Refunds/Chargebacks − Approved Payouts − Accrued Affiliate Commissions with tier and payment rail slicing."
        icon={Calculator}
      />
      <PageContent>
        <DailyCashflowLedgerPanel />
      </PageContent>
    </Page>
  );
}
