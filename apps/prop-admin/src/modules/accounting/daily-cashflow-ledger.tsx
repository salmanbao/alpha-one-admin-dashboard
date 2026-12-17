"use client";

/**
 * Daily Financial Reconciliation & Net Cash-Flow Ledger
 *
 * Blends real tenant transactions (`getTenantTransactions`) & payouts
 * (`getTenantPayouts` + `effectivePayoutStatus`) with daily tier/rail breakdown,
 * PSP Fees & Rolling Reserve, A-Book LP Hedge PnL, expandable daily drill-down,
 * 7d / 14d / 30d date-range selector, and QuickBooks/Xero Double-Entry GL Journal CSV Export.
 */

import { Fragment, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getTenantPayouts, getTenantTransactions, hashStr } from "@/lib/platform/mock-data";
import { effectivePayoutStatus, usePayoutVersion } from "@/modules/payouts/payout-store";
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
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronRight,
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
type RangeDays = 7 | 14 | 30;

interface LedgerSeedEntry {
  date: string;
  tier: Exclude<ChallengeTierFilter, "All">;
  rail: Exclude<PaymentRailFilter, "All">;
  challengeSales: number;
  refundsChargebacks: number;
  approvedPayouts: number;
  affiliateCommissions: number;
  pspFeesAndReserve: number;
  lpHedgePnl: number;
}

export interface DailyCashflowRow {
  date: string;
  challengeSales: number;
  refundsChargebacks: number;
  approvedPayouts: number;
  affiliateCommissions: number;
  pspFeesAndReserve: number;
  lpHedgePnl: number;
  netCashFlow: number;
  cumulativeNetCashFlow: number;
  orderCount: number;
  liveTxnCount: number;
  livePayoutCount: number;
  breakdown: LedgerSeedEntry[];
}

function railFromPayoutMethod(method: string): Exclude<PaymentRailFilter, "All"> {
  if (method === "crypto") return "Match2Pay Crypto";
  if (method === "bank-transfer") return "Bank Wire";
  return "Rise";
}

function buildSeedEntries(tenantId: string, rangeDays: RangeDays): LedgerSeedEntry[] {
  const entries: LedgerSeedEntry[] = [];
  const tiers = CHALLENGE_TIERS.slice(1) as Exclude<ChallengeTierFilter, "All">[];
  const rails = PAYMENT_RAILS.slice(1) as Exclude<PaymentRailFilter, "All">[];
  const baseSeed = hashStr(tenantId || "platform");

  for (let dayOffset = rangeDays - 1; dayOffset >= 0; dayOffset--) {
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
      const refundsChargebacks =
        h % 5 === 0 ? Math.round(challengeSales * 0.08) : Math.round(challengeSales * 0.02);
      const approvedPayouts = Math.round(challengeSales * (0.28 + ((h >>> 3) % 24) / 100));
      const affiliateCommissions = Math.round(challengeSales * (0.09 + ((h >>> 6) % 6) / 100));
      // PSP processing (~2.9% card / 1% crypto) + 4% rolling reserve on card rails
      const feeRate = rail === "Card / Stripe" ? 0.069 : rail === "Bank Wire" ? 0.015 : 0.012;
      const pspFeesAndReserve = Math.round(challengeSales * feeRate);
      // A-Book LP Hedge PnL (signed: positive or negative hedge offset)
      const lpHedgePnl = Math.round(((h % 11) - 4) * 145 * tierScale);

      entries.push({
        date,
        tier,
        rail,
        challengeSales,
        refundsChargebacks,
        approvedPayouts,
        affiliateCommissions,
        pspFeesAndReserve,
        lpHedgePnl,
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
  const payoutV = usePayoutVersion();

  const [rangeDays, setRangeDays] = useState<RangeDays>(14);
  const [tierFilter, setTierFilter] = useState<ChallengeTierFilter>("All");
  const [railFilter, setRailFilter] = useState<PaymentRailFilter>("All");
  const [expandedDate, setExpandedDate] = useState<string | null>(null);

  const seedEntries = useMemo(() => buildSeedEntries(tid, rangeDays), [tid, rangeDays]);
  const liveTxns = useMemo(() => getTenantTransactions(tid), [tid]);
  const livePayouts = useMemo(() => {
    void payoutV;
    return getTenantPayouts(tid).map((p) => ({ ...p, status: effectivePayoutStatus(p) }));
  }, [tid, payoutV]);

  const rows = useMemo<DailyCashflowRow[]>(() => {
    const filtered = seedEntries.filter((e) => {
      if (tierFilter !== "All" && e.tier !== tierFilter) return false;
      if (railFilter !== "All" && e.rail !== railFilter) return false;
      return true;
    });

    const byDate = new Map<
      string,
      {
        sales: number;
        refunds: number;
        payouts: number;
        commissions: number;
        pspFees: number;
        lpHedge: number;
        count: number;
        liveTxnCount: number;
        livePayoutCount: number;
        breakdown: LedgerSeedEntry[];
      }
    >();

    for (const e of filtered) {
      const prev = byDate.get(e.date) ?? {
        sales: 0,
        refunds: 0,
        payouts: 0,
        commissions: 0,
        pspFees: 0,
        lpHedge: 0,
        count: 0,
        liveTxnCount: 0,
        livePayoutCount: 0,
        breakdown: [],
      };
      prev.sales += e.challengeSales;
      prev.refunds += e.refundsChargebacks;
      prev.payouts += e.approvedPayouts;
      prev.commissions += e.affiliateCommissions;
      prev.pspFees += e.pspFeesAndReserve;
      prev.lpHedge += e.lpHedgePnl;
      prev.count += 1;
      prev.breakdown.push(e);
      byDate.set(e.date, prev);
    }

    // Blend real tenant transactions & payouts into matching date buckets
    for (const t of liveTxns) {
      const dKey = t.date.slice(0, 10);
      const bucket = byDate.get(dKey);
      if (!bucket) continue;
      if (t.type === "challenge-fee" || t.type === "subscription") {
        bucket.sales += t.amount;
        bucket.pspFees += Math.round(t.amount * 0.029);
      } else if (t.type === "refund") {
        bucket.refunds += t.amount;
      } else if (t.type === "commission") {
        bucket.commissions += t.amount;
      }
      bucket.liveTxnCount += 1;
    }

    for (const p of livePayouts) {
      if (p.status !== "approved" && p.status !== "processing" && p.status !== "paid") continue;
      const dKey = (p.processedAt ?? p.createdAt).slice(0, 10);
      const bucket = byDate.get(dKey);
      if (!bucket) continue;
      if (railFilter !== "All" && railFromPayoutMethod(p.method) !== railFilter) continue;
      bucket.payouts += p.amount;
      bucket.livePayoutCount += 1;
    }

    const sortedDates = [...byDate.keys()].sort((a, b) => a.localeCompare(b));
    let cumulative = 0;
    const out: DailyCashflowRow[] = [];
    for (const date of sortedDates) {
      const b = byDate.get(date)!;
      const net =
        b.sales - b.refunds - b.payouts - b.commissions - b.pspFees + b.lpHedge;
      cumulative += net;
      out.push({
        date,
        challengeSales: b.sales,
        refundsChargebacks: b.refunds,
        approvedPayouts: b.payouts,
        affiliateCommissions: b.commissions,
        pspFeesAndReserve: b.pspFees,
        lpHedgePnl: b.lpHedge,
        netCashFlow: net,
        cumulativeNetCashFlow: cumulative,
        orderCount: b.count * 4 + b.liveTxnCount + b.livePayoutCount,
        liveTxnCount: b.liveTxnCount,
        livePayoutCount: b.livePayoutCount,
        breakdown: b.breakdown,
      });
    }
    return out.reverse(); // most recent day first
  }, [seedEntries, tierFilter, railFilter, liveTxns, livePayouts]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        sales: acc.sales + r.challengeSales,
        refunds: acc.refunds + r.refundsChargebacks,
        payouts: acc.payouts + r.approvedPayouts,
        commissions: acc.commissions + r.affiliateCommissions,
        pspFees: acc.pspFees + r.pspFeesAndReserve,
        lpHedge: acc.lpHedge + r.lpHedgePnl,
        net: acc.net + r.netCashFlow,
      }),
      { sales: 0, refunds: 0, payouts: 0, commissions: 0, pspFees: 0, lpHedge: 0, net: 0 },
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
        { key: "affiliateCommissions", header: "Affiliate Commissions", value: (r) => r.affiliateCommissions },
        { key: "pspFeesAndReserve", header: "PSP Fees & Rolling Reserve", value: (r) => r.pspFeesAndReserve },
        { key: "lpHedgePnl", header: "A-Book LP Hedge PnL", value: (r) => r.lpHedgePnl },
        { key: "netCashFlow", header: "Daily Net Cash Flow", value: (r) => r.netCashFlow },
        { key: "cumulativeNetCashFlow", header: "Cumulative Net Cash Flow", value: (r) => r.cumulativeNetCashFlow },
      ],
      `daily-net-cashflow-${rangeDays}d-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  /** QuickBooks / Xero balanced Double-Entry GL Journal CSV Export */
  const handleExportGlJournal = () => {
    const journalRows: Array<{
      journalNo: string;
      date: string;
      accountCode: string;
      accountName: string;
      debit: number;
      credit: number;
      memo: string;
    }> = [];

    for (const r of [...rows].reverse()) {
      const jNo = `GL-${r.date.replace(/-/g, "")}`;
      // 1. Challenge Sales -> Dr 1010 Operating Cash / Cr 4000 Challenge Fee Revenue
      journalRows.push(
        { journalNo: jNo, date: r.date, accountCode: "1010", accountName: "Operating Cash & PSP Clearing", debit: r.challengeSales, credit: 0, memo: `Challenge sales (${r.date})` },
        { journalNo: jNo, date: r.date, accountCode: "4000", accountName: "Challenge & Evaluation Revenue", debit: 0, credit: r.challengeSales, memo: `Challenge sales (${r.date})` },
      );
      // 2. Refunds & Chargebacks -> Dr 4050 Contra-Revenue Refunds / Cr 1010 Operating Cash
      if (r.refundsChargebacks > 0) {
        journalRows.push(
          { journalNo: jNo, date: r.date, accountCode: "4050", accountName: "Contra-Revenue: Refunds & Chargebacks", debit: r.refundsChargebacks, credit: 0, memo: `Refunds & CBs (${r.date})` },
          { journalNo: jNo, date: r.date, accountCode: "1010", accountName: "Operating Cash & PSP Clearing", debit: 0, credit: r.refundsChargebacks, memo: `Refunds & CBs (${r.date})` },
        );
      }
      // 3. Approved Payouts -> Dr 5100 Trader Payouts COGS / Cr 1010 Operating Cash
      if (r.approvedPayouts > 0) {
        journalRows.push(
          { journalNo: jNo, date: r.date, accountCode: "5100", accountName: "COGS: Funded Trader Payouts", debit: r.approvedPayouts, credit: 0, memo: `Trader payouts (${r.date})` },
          { journalNo: jNo, date: r.date, accountCode: "1010", accountName: "Operating Cash & PSP Clearing", debit: 0, credit: r.approvedPayouts, memo: `Trader payouts (${r.date})` },
        );
      }
      // 4. Affiliate Commissions -> Dr 5200 Affiliate Commissions / Cr 2150 Accrued Affiliate Payable
      if (r.affiliateCommissions > 0) {
        journalRows.push(
          { journalNo: jNo, date: r.date, accountCode: "5200", accountName: "COGS: Affiliate Commissions", debit: r.affiliateCommissions, credit: 0, memo: `Accrued affiliate comm (${r.date})` },
          { journalNo: jNo, date: r.date, accountCode: "2150", accountName: "Accrued Affiliate Payable", debit: 0, credit: r.affiliateCommissions, memo: `Accrued affiliate comm (${r.date})` },
        );
      }
      // 5. PSP Fees & Rolling Reserve -> Dr 5300 PSP Fees & Reserve / Cr 1010 Operating Cash
      if (r.pspFeesAndReserve > 0) {
        journalRows.push(
          { journalNo: jNo, date: r.date, accountCode: "5300", accountName: "PSP Processing Fees & Rolling Reserve", debit: r.pspFeesAndReserve, credit: 0, memo: `PSP fees & reserve (${r.date})` },
          { journalNo: jNo, date: r.date, accountCode: "1010", accountName: "Operating Cash & PSP Clearing", debit: 0, credit: r.pspFeesAndReserve, memo: `PSP fees & reserve (${r.date})` },
        );
      }
      // 6. A-Book LP Hedge PnL (positive = Cr 5400 / Dr 1050 LP Margin; negative = Dr 5400 / Cr 1050 LP Margin)
      if (r.lpHedgePnl !== 0) {
        const absPnl = Math.abs(r.lpHedgePnl);
        if (r.lpHedgePnl > 0) {
          journalRows.push(
            { journalNo: jNo, date: r.date, accountCode: "1050", accountName: "LP Prime Margin Account", debit: absPnl, credit: 0, memo: `A-Book LP hedge gain (${r.date})` },
            { journalNo: jNo, date: r.date, accountCode: "5400", accountName: "A-Book LP Hedge PnL", debit: 0, credit: absPnl, memo: `A-Book LP hedge gain (${r.date})` },
          );
        } else {
          journalRows.push(
            { journalNo: jNo, date: r.date, accountCode: "5400", accountName: "A-Book LP Hedge PnL", debit: absPnl, credit: 0, memo: `A-Book LP hedge loss (${r.date})` },
            { journalNo: jNo, date: r.date, accountCode: "1050", accountName: "LP Prime Margin Account", debit: 0, credit: absPnl, memo: `A-Book LP hedge loss (${r.date})` },
          );
        }
      }
    }

    exportToCsv(
      journalRows,
      [
        { key: "journalNo", header: "JournalNo", value: (r) => r.journalNo },
        { key: "date", header: "JournalDate", value: (r) => r.date },
        { key: "accountCode", header: "AccountCode", value: (r) => r.accountCode },
        { key: "accountName", header: "AccountName", value: (r) => r.accountName },
        { key: "debit", header: `Debit (${currency})`, value: (r) => r.debit },
        { key: "credit", header: `Credit (${currency})`, value: (r) => r.credit },
        { key: "memo", header: "Description", value: (r) => r.memo },
      ],
      `gl-journal-qbo-xero-${rangeDays}d-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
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
          label="PSP Fees & Res."
          value={`-${formatCurrency(totals.pspFees, currency)}`}
          icon={TrendingUp}
          tone="warning"
        />
        <MetricCard
          label="A-Book LP Hedge"
          value={`${totals.lpHedge >= 0 ? "+" : ""}${formatCurrency(totals.lpHedge, currency)}`}
          icon={TrendingUp}
          tone={totals.lpHedge >= 0 ? "positive" : "negative"}
        />
        <MetricCard
          label={`Net Cash (${rangeDays}d)`}
          value={formatCurrency(totals.net, currency)}
          icon={Wallet}
          tone={totals.net >= 0 ? "positive" : "negative"}
        />
      </div>

      {/* Filters & Export bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date-Range Picker (7d / 14d / 30d) */}
          <div className="flex items-center gap-1" role="group" aria-label="Cashflow date range">
            {([7, 14, 30] as const).map((d) => (
              <Button
                key={d}
                size="sm"
                variant={rangeDays === d ? "default" : "outline"}
                className="h-8 px-2.5 text-xs"
                onClick={() => setRangeDays(d)}
              >
                {d}d
              </Button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Tier:</span>
            <Select
              value={tierFilter}
              onValueChange={(v) => setTierFilter(v as ChallengeTierFilter)}
            >
              <SelectTrigger className="h-8 w-28 text-xs">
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
            <span className="text-xs font-medium text-muted-foreground">Rail:</span>
            <Select
              value={railFilter}
              onValueChange={(v) => setRailFilter(v as PaymentRailFilter)}
            >
              <SelectTrigger className="h-8 w-40 text-xs">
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
              Reset
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={handleExportGlJournal}
            title="Balanced Debit/Credit double-entry journal formatted for QuickBooks Online & Xero import"
          >
            <BookOpen className="h-3.5 w-3.5" /> Export GL Journal (QB/Xero)
          </Button>
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Daily accounting breakdown table with expandable drill-down */}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5 text-right">Sales</th>
              <th className="px-3 py-2.5 text-right">Refunds/CB</th>
              <th className="px-3 py-2.5 text-right">Payouts</th>
              <th className="px-3 py-2.5 text-right">Affiliate</th>
              <th className="px-3 py-2.5 text-right">PSP Fees &amp; Res.</th>
              <th className="px-3 py-2.5 text-right">A-Book LP PnL</th>
              <th className="px-3 py-2.5 text-right">Net Cash Flow</th>
              <th className="px-3 py-2.5 text-right">Cumulative</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                  No ledger entries match the selected tier and payment rail.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const isExpanded = expandedDate === r.date;
                return (
                  <Fragment key={r.date}>
                    <tr
                      className="cursor-pointer hover:bg-muted/30"
                      onClick={() => setExpandedDate(isExpanded ? null : r.date)}
                    >
                      <td className="px-3 py-2.5 font-mono font-medium text-foreground whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                          {r.date}
                        </span>
                        <Badge variant="outline" className="ml-2 text-[9px] font-normal">
                          {r.orderCount} txns
                        </Badge>
                        {r.liveTxnCount + r.livePayoutCount > 0 ? (
                          <Badge variant="secondary" className="ml-1 text-[9px]">
                            +{r.liveTxnCount + r.livePayoutCount} live
                          </Badge>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        +{formatCurrency(r.challengeSales, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-rose-600 dark:text-rose-400">
                        -{formatCurrency(r.refundsChargebacks, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-rose-600 dark:text-rose-400">
                        -{formatCurrency(r.approvedPayouts, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-amber-600 dark:text-amber-400">
                        -{formatCurrency(r.affiliateCommissions, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-amber-700 dark:text-amber-400">
                        -{formatCurrency(r.pspFeesAndReserve, currency)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-medium ${
                          r.lpHedgePnl >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {r.lpHedgePnl >= 0 ? "+" : ""}
                        {formatCurrency(r.lpHedgePnl, currency)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-bold ${
                          r.netCashFlow >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }`}
                      >
                        {r.netCashFlow >= 0 ? "+" : ""}
                        {formatCurrency(r.netCashFlow, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-foreground">
                        {formatCurrency(r.cumulativeNetCashFlow, currency)}
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-muted/20">
                        <td colSpan={9} className="px-6 py-3">
                          <div className="space-y-2 text-[11px]">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-foreground">
                                {r.date} — Tier &amp; Payment Rail Drill-Down ({r.breakdown.length} segments · {r.liveTxnCount} live ledger txns · {r.livePayoutCount} live payouts)
                              </span>
                            </div>
                            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                              {r.breakdown.map((b) => (
                                <div key={`${b.tier}-${b.rail}`} className="rounded border bg-card p-2 space-y-0.5">
                                  <div className="flex items-center justify-between font-semibold">
                                    <span>{b.tier} · {b.rail}</span>
                                    <span className="font-mono text-emerald-600">+{formatCurrency(b.challengeSales, currency)}</span>
                                  </div>
                                  <div className="flex flex-wrap justify-between text-[10px] text-muted-foreground font-mono">
                                    <span>PO: -{formatCurrency(b.approvedPayouts, currency)}</span>
                                    <span>PSP: -{formatCurrency(b.pspFeesAndReserve, currency)}</span>
                                    <span>LP: {b.lpHedgePnl >= 0 ? "+" : ""}{formatCurrency(b.lpHedgePnl, currency)}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
          {rows.length > 0 ? (
            <tfoot className="border-t-2 bg-muted/40 font-mono text-xs font-bold">
              <tr>
                <td className="px-3 py-2.5 font-sans text-foreground">{rangeDays}-Day Total</td>
                <td className="px-3 py-2.5 text-right text-emerald-600">
                  +{formatCurrency(totals.sales, currency)}
                </td>
                <td className="px-3 py-2.5 text-right text-rose-600">
                  -{formatCurrency(totals.refunds, currency)}
                </td>
                <td className="px-3 py-2.5 text-right text-rose-600">
                  -{formatCurrency(totals.payouts, currency)}
                </td>
                <td className="px-3 py-2.5 text-right text-amber-600">
                  -{formatCurrency(totals.commissions, currency)}
                </td>
                <td className="px-3 py-2.5 text-right text-amber-700">
                  -{formatCurrency(totals.pspFees, currency)}
                </td>
                <td className={`px-3 py-2.5 text-right ${totals.lpHedge >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                  {totals.lpHedge >= 0 ? "+" : ""}
                  {formatCurrency(totals.lpHedge, currency)}
                </td>
                <td className="px-3 py-2.5 text-right text-foreground">
                  {totals.net >= 0 ? "+" : ""}
                  {formatCurrency(totals.net, currency)}
                </td>
                <td className="px-3 py-2.5 text-right text-foreground">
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
        description="Daily netting of Challenge Sales − Refunds/CB − Payouts − Affiliate Comm − PSP Fees/Reserve + A-Book LP Hedge PnL with QuickBooks/Xero GL export."
        icon={Calculator}
      />
      <PageContent>
        <DailyCashflowLedgerPanel />
      </PageContent>
    </Page>
  );
}
