"use client";

/**
 * Accounting — Institutional Profit & Loss Statement page.
 *
 * True GAAP/IFRS waterfall ordering:
 *   Gross Revenue → Contra-Revenue (Refunds & Chargebacks) → Net Revenue →
 *   COGS (Payouts + LP/Bridge Fees + Affiliate + Payment Fees) → Gross Profit →
 *   OpEx → Operating Profit (EBIT) → Tax & Interest → Net Profit.
 *
 * Features all 7 functional period selectors (including Custom date range),
 * reconciled 12-month trend chart (summing exactly to annual figures),
 * tenant currency formatting, Prior-Period Variance (Δ$ & Δ%), CSV & Print/PDF export.
 */

import { useMemo, useState } from "react";
import { formatCompactCurrencyValue } from "@pfaas/platform-core";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { AreaSeries } from "@/components/platform/charts";
import { formatCurrency } from "@/components/platform/status";
import { LabelWithHelp } from "@/components/platform/contextual-help";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TrendingUp, TrendingDown, DollarSign, Percent, Download, Printer } from "lucide-react";

/* ---------------------------------------------------------------- */
/* Annual baseline (deterministic — reconciles with 12m trend)      */
/* ---------------------------------------------------------------- */

const ANNUAL_PL = {
  revenue: {
    challengeSales: 412_000,
    addonSales: 34_800,
    subscriptionRevenue: 28_400,
    otherIncome: 4_800,
  },
  contraRevenue: {
    refunds: 14_200,
    chargebacks: 5_800,
  },
  cogs: {
    payoutsToTraders: 186_000,
    lpBridgeFees: 16_400,
    affiliateCommissions: 24_600,
    paymentFees: 9_800,
  },
  opex: {
    marketing: 28_400,
    personnel: 64_200,
    software: 9_600,
    kycServices: 5_400,
    officeAdmin: 4_800,
  },
  other: {
    interestExpense: 1_800,
    taxProvision: 22_400,
  },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Monthly weights sum to exact 1.000 so the 12-month trend reconciles with annual P&L totals
const MONTH_WEIGHTS = [0.068, 0.072, 0.079, 0.081, 0.085, 0.082, 0.084, 0.086, 0.088, 0.091, 0.092, 0.092];

const PERIODS = [
  { value: "this-month", label: "This Month" },
  { value: "last-month", label: "Last Month" },
  { value: "this-quarter", label: "This Quarter" },
  { value: "last-quarter", label: "Last Quarter" },
  { value: "this-year", label: "This Year" },
  { value: "last-year", label: "Last Year" },
  { value: "custom", label: "Custom Range" },
] as const;

type PeriodId = (typeof PERIODS)[number]["value"];

const EMERALD = "#059669";
const ROSE = "#e11d48";
const SLATE = "#475569";

interface StatementLine {
  section: string;
  label: string;
  amount: number;
  prior: number;
  help?: string;
  isSubtotal?: boolean;
  tone?: "emerald" | "rose" | "slate";
}

function pct(amount: number, base: number): string {
  if (!base) return "0.0%";
  return `${((amount / base) * 100).toFixed(1)}%`;
}

function fmtVariance(current: number, prior: number, currency: string, invertGood = false) {
  const diff = current - prior;
  const pctVal = prior !== 0 ? (diff / Math.abs(prior)) * 100 : 0;
  const isFavorable = invertGood ? diff <= 0 : diff >= 0;
  return {
    diffLabel: `${diff >= 0 ? "+" : ""}${formatCurrency(diff, currency)}`,
    pctLabel: `${pctVal >= 0 ? "+" : ""}${pctVal.toFixed(1)}%`,
    colorClass: isFavorable ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
  };
}

function resolvePeriodScales(
  period: PeriodId,
  customStart: string,
  customEnd: string,
): { currentScale: number; priorScale: number; periodLabel: string } {
  switch (period) {
    case "this-month":
      return { currentScale: 0.092, priorScale: 0.088, periodLabel: "This Month (vs Prior Month)" };
    case "last-month":
      return { currentScale: 0.088, priorScale: 0.084, periodLabel: "Last Month (vs Month Prior)" };
    case "this-quarter":
      return { currentScale: 0.275, priorScale: 0.258, periodLabel: "This Quarter (vs Prior Quarter)" };
    case "last-quarter":
      return { currentScale: 0.258, priorScale: 0.242, periodLabel: "Last Quarter (vs Quarter Prior)" };
    case "last-year":
      return { currentScale: 0.86, priorScale: 0.74, periodLabel: "Last Year (vs FY-2)" };
    case "custom": {
      const s = new Date(customStart).getTime();
      const e = new Date(customEnd).getTime();
      const days = Number.isFinite(s) && Number.isFinite(e) && e >= s
        ? Math.max(1, Math.round((e - s) / 86_400_000) + 1)
        : 30;
      const scale = Math.min(2, Math.max(1 / 365, days / 365));
      return {
        currentScale: scale,
        priorScale: scale * 0.93,
        periodLabel: `Custom (${customStart} → ${customEnd}, ${days}d)`,
      };
    }
    case "this-year":
    default:
      return { currentScale: 1.0, priorScale: 0.86, periodLabel: "This Year (vs Last Year)" };
  }
}

export function AccountingPlPage() {
  const { runtime, tenant } = usePlatform();
  const term = makeTermResolver(tenant);
  const currency = runtime.tenant?.currency ?? "USD";

  const [period, setPeriod] = useState<PeriodId>("this-year");
  const [customStart, setCustomStart] = useState(() =>
    new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10),
  );
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const { currentScale, priorScale, periodLabel } = useMemo(
    () => resolvePeriodScales(period, customStart, customEnd),
    [period, customStart, customEnd],
  );

  const calcBlock = (scale: number) => {
    const challengeSales = Math.round(ANNUAL_PL.revenue.challengeSales * scale);
    const addonSales = Math.round(ANNUAL_PL.revenue.addonSales * scale);
    const subscriptionRevenue = Math.round(ANNUAL_PL.revenue.subscriptionRevenue * scale);
    const otherIncome = Math.round(ANNUAL_PL.revenue.otherIncome * scale);
    const grossRevenue = challengeSales + addonSales + subscriptionRevenue + otherIncome;

    const refunds = Math.round(ANNUAL_PL.contraRevenue.refunds * scale);
    const chargebacks = Math.round(ANNUAL_PL.contraRevenue.chargebacks * scale);
    const totalContra = refunds + chargebacks;
    const netRevenue = grossRevenue - totalContra;

    const payoutsToTraders = Math.round(ANNUAL_PL.cogs.payoutsToTraders * scale);
    const lpBridgeFees = Math.round(ANNUAL_PL.cogs.lpBridgeFees * scale);
    const affiliateCommissions = Math.round(ANNUAL_PL.cogs.affiliateCommissions * scale);
    const paymentFees = Math.round(ANNUAL_PL.cogs.paymentFees * scale);
    const totalCogs = payoutsToTraders + lpBridgeFees + affiliateCommissions + paymentFees;

    const grossProfit = netRevenue - totalCogs;

    const marketing = Math.round(ANNUAL_PL.opex.marketing * scale);
    const personnel = Math.round(ANNUAL_PL.opex.personnel * scale);
    const software = Math.round(ANNUAL_PL.opex.software * scale);
    const kycServices = Math.round(ANNUAL_PL.opex.kycServices * scale);
    const officeAdmin = Math.round(ANNUAL_PL.opex.officeAdmin * scale);
    const totalOpex = marketing + personnel + software + kycServices + officeAdmin;

    const operatingProfit = grossProfit - totalOpex;

    const interestExpense = Math.round(ANNUAL_PL.other.interestExpense * scale);
    const taxProvision = Math.round(ANNUAL_PL.other.taxProvision * scale);
    const totalOther = interestExpense + taxProvision;

    const netProfit = operatingProfit - totalOther;
    const totalExpenses = totalContra + totalCogs + totalOpex + totalOther;
    const margin = netRevenue > 0 ? (netProfit / netRevenue) * 100 : 0;

    return {
      challengeSales,
      addonSales,
      subscriptionRevenue,
      otherIncome,
      grossRevenue,
      refunds,
      chargebacks,
      totalContra,
      netRevenue,
      payoutsToTraders,
      lpBridgeFees,
      affiliateCommissions,
      paymentFees,
      totalCogs,
      grossProfit,
      marketing,
      personnel,
      software,
      kycServices,
      officeAdmin,
      totalOpex,
      operatingProfit,
      interestExpense,
      taxProvision,
      totalOther,
      netProfit,
      totalExpenses,
      margin,
    };
  };

  const cur = useMemo(() => calcBlock(currentScale), [currentScale]);
  const prev = useMemo(() => calcBlock(priorScale), [priorScale]);

  // Reconciled 12-month trend: sums directly to exact annual Net Revenue & Expenses
  const trend12m = useMemo(() => {
    const annual = calcBlock(period === "last-year" ? 0.86 : 1.0);
    return MONTHS.map((label, i) => {
      const w = MONTH_WEIGHTS[i];
      const rev = Math.round(annual.netRevenue * w);
      const exp = Math.round((annual.totalCogs + annual.totalOpex + annual.totalOther) * w);
      return {
        label,
        revenue: rev,
        expenses: exp,
        margin: rev > 0 ? Math.round(((rev - exp) / rev) * 1000) / 10 : 0,
      };
    });
  }, [period]);

  // Ordered GAAP/IFRS Waterfall Rows for both UI and CSV export
  const waterfallSections = useMemo(
    () => [
      {
        title: "1. Gross Revenue",
        invertVariance: false,
        rows: [
          {
            section: "Revenue",
            label: `${term("challenge")} Sales`,
            amount: cur.challengeSales,
            prior: prev.challengeSales,
            help: "Registration fees collected on initial evaluations and resets.",
          },
          {
            section: "Revenue",
            label: "Add-On Sales",
            amount: cur.addonSales,
            prior: prev.addonSales,
            help: "Express payout, weekend trading, and profit-split booster add-ons.",
          },
          {
            section: "Revenue",
            label: "Subscription Revenue",
            amount: cur.subscriptionRevenue,
            prior: prev.subscriptionRevenue,
            help: "Recurring monthly platform fees.",
          },
          {
            section: "Revenue",
            label: "Other Income",
            amount: cur.otherIncome,
            prior: prev.otherIncome,
          },
        ] as StatementLine[],
        subtotal: {
          label: "Total Gross Revenue",
          amount: cur.grossRevenue,
          prior: prev.grossRevenue,
          tone: "slate" as const,
        },
      },
      {
        title: "2. Contra-Revenue (Refunds & Chargebacks)",
        invertVariance: true,
        rows: [
          {
            section: "Contra-Revenue",
            label: "Customer Refunds",
            amount: cur.refunds,
            prior: prev.refunds,
            help: "Voluntary and policy challenge refunds issued before trading.",
          },
          {
            section: "Contra-Revenue",
            label: "PSP Chargebacks & Disputes",
            amount: cur.chargebacks,
            prior: prev.chargebacks,
            help: "Unrecovered card disputes and acquirer chargeback debits.",
          },
        ] as StatementLine[],
        subtotal: {
          label: "Net Revenue (Gross − Contra)",
          amount: cur.netRevenue,
          prior: prev.netRevenue,
          tone: "emerald" as const,
          isHighlight: true,
        },
      },
      {
        title: "3. Cost of Goods Sold (COGS)",
        invertVariance: true,
        rows: [
          {
            section: "COGS",
            label: `${plural(term("payout"))} to ${plural(term("account"))}`,
            amount: cur.payoutsToTraders,
            prior: prev.payoutsToTraders,
            help: "Funded trader profit-split disbursements.",
          },
          {
            section: "COGS",
            label: "LP & Bridge Infrastructure Fees",
            amount: cur.lpBridgeFees,
            prior: prev.lpBridgeFees,
            help: "A-Book STP prime liquidity fees, PrimeXM/OneZero bridge & MT5/cTrader server licensing.",
          },
          {
            section: "COGS",
            label: "Affiliate Commissions",
            amount: cur.affiliateCommissions,
            prior: prev.affiliateCommissions,
          },
          {
            section: "COGS",
            label: "Payment Processing Fees",
            amount: cur.paymentFees,
            prior: prev.paymentFees,
          },
        ] as StatementLine[],
        subtotal: {
          label: "Total COGS",
          amount: cur.totalCogs,
          prior: prev.totalCogs,
          tone: "rose" as const,
        },
        afterBridge: {
          label: "Gross Profit (Net Revenue − COGS)",
          amount: cur.grossProfit,
          prior: prev.grossProfit,
          invertVariance: false,
        },
      },
      {
        title: "4. Operating Expenses (OpEx)",
        invertVariance: true,
        rows: [
          { section: "OpEx", label: "Marketing & Acquisition", amount: cur.marketing, prior: prev.marketing },
          { section: "OpEx", label: "Personnel & Dealing Desk", amount: cur.personnel, prior: prev.personnel },
          { section: "OpEx", label: "Software & Hosting", amount: cur.software, prior: prev.software },
          { section: "OpEx", label: "KYC / AML Screening Vendors", amount: cur.kycServices, prior: prev.kycServices },
          { section: "OpEx", label: "Legal, Office & Admin", amount: cur.officeAdmin, prior: prev.officeAdmin },
        ] as StatementLine[],
        subtotal: {
          label: "Total OpEx",
          amount: cur.totalOpex,
          prior: prev.totalOpex,
          tone: "rose" as const,
        },
        afterBridge: {
          label: "Operating Profit (EBIT = Gross Profit − OpEx)",
          amount: cur.operatingProfit,
          prior: prev.operatingProfit,
          invertVariance: false,
        },
      },
      {
        title: "5. Tax & Interest",
        invertVariance: true,
        rows: [
          { section: "Tax & Interest", label: "Interest Expense", amount: cur.interestExpense, prior: prev.interestExpense },
          { section: "Tax & Interest", label: "Corporate Tax Provision", amount: cur.taxProvision, prior: prev.taxProvision },
        ] as StatementLine[],
        subtotal: {
          label: "Total Tax & Interest",
          amount: cur.totalOther,
          prior: prev.totalOther,
          tone: "rose" as const,
        },
      },
    ],
    [cur, prev, term],
  );

  function exportPl() {
    const csvRows: Array<{
      section: string;
      label: string;
      current: number;
      prior: number;
      varianceUsd: number;
      variancePct: string;
      pctOfNetRev: string;
    }> = [];
    for (const sec of waterfallSections) {
      for (const r of sec.rows) {
        const diff = r.amount - r.prior;
        csvRows.push({
          section: sec.title,
          label: r.label,
          current: r.amount,
          prior: r.prior,
          varianceUsd: diff,
          variancePct: r.prior ? `${((diff / Math.abs(r.prior)) * 100).toFixed(1)}%` : "0.0%",
          pctOfNetRev: pct(r.amount, cur.netRevenue),
        });
      }
      const sDiff = sec.subtotal.amount - sec.subtotal.prior;
      csvRows.push({
        section: sec.title,
        label: sec.subtotal.label,
        current: sec.subtotal.amount,
        prior: sec.subtotal.prior,
        varianceUsd: sDiff,
        variancePct: sec.subtotal.prior ? `${((sDiff / Math.abs(sec.subtotal.prior)) * 100).toFixed(1)}%` : "0.0%",
        pctOfNetRev: pct(sec.subtotal.amount, cur.netRevenue),
      });
      if (sec.afterBridge) {
        const bDiff = sec.afterBridge.amount - sec.afterBridge.prior;
        csvRows.push({
          section: "Waterfall Subtotal",
          label: sec.afterBridge.label,
          current: sec.afterBridge.amount,
          prior: sec.afterBridge.prior,
          varianceUsd: bDiff,
          variancePct: sec.afterBridge.prior ? `${((bDiff / Math.abs(sec.afterBridge.prior)) * 100).toFixed(1)}%` : "0.0%",
          pctOfNetRev: pct(sec.afterBridge.amount, cur.netRevenue),
        });
      }
    }
    const netDiff = cur.netProfit - prev.netProfit;
    csvRows.push({
      section: "Bottom Line",
      label: "NET PROFIT",
      current: cur.netProfit,
      prior: prev.netProfit,
      varianceUsd: netDiff,
      variancePct: prev.netProfit ? `${((netDiff / Math.abs(prev.netProfit)) * 100).toFixed(1)}%` : "0.0%",
      pctOfNetRev: pct(cur.netProfit, cur.netRevenue),
    });

    exportToCsv(
      csvRows,
      [
        { key: "section", header: "Section", value: (r) => r.section },
        { key: "label", header: "Line Item", value: (r) => r.label },
        { key: "current", header: `Current (${currency})`, value: (r) => r.current },
        { key: "prior", header: `Prior Period (${currency})`, value: (r) => r.prior },
        { key: "varianceUsd", header: `Variance (${currency})`, value: (r) => r.varianceUsd },
        { key: "variancePct", header: "Variance %", value: (r) => r.variancePct },
        { key: "pctOfNetRev", header: "% of Net Revenue", value: (r) => r.pctOfNetRev },
      ],
      `profit-and-loss-${period}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  }

  const netVar = fmtVariance(cur.netProfit, prev.netProfit, currency, false);
  const revVar = fmtVariance(cur.netRevenue, prev.netRevenue, currency, false);

  return (
    <Page>
      <PageHeader
        title="P&L Statement"
        description="Institutional Income Statement waterfall with prior-period variance, reconciled 12-month trend, and Print/PDF export."
        icon={TrendingUp}
        term={`${plural(term("account"))} · ${periodLabel}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Select value={period} onValueChange={(v) => setPeriod(v as PeriodId)}>
              <SelectTrigger size="sm" className="w-[155px]" aria-label="Select period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PERIODS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {period === "custom" && (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-8 w-36 text-xs"
                  aria-label="Custom period start date"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-8 w-36 text-xs"
                  aria-label="Custom period end date"
                />
              </div>
            )}
            <Button size="sm" variant="outline" onClick={() => typeof window !== "undefined" && window.print()}>
              <Printer className="mr-1 h-4 w-4" /> Print / PDF
            </Button>
            <Button size="sm" variant="outline" onClick={exportPl}>
              <Download className="mr-1 h-4 w-4" /> Export CSV
            </Button>
          </div>
        }
      />
      <PageContent>
        {/* KPI row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Net Revenue"
            value={formatCurrency(cur.netRevenue, currency)}
            icon={DollarSign}
            tone="positive"
            deltaLabel={`${revVar.diffLabel} (${revVar.pctLabel}) vs prior`}
          />
          <MetricCard
            label="Gross Profit"
            value={formatCurrency(cur.grossProfit, currency)}
            icon={TrendingUp}
            tone="positive"
            deltaLabel={`${pct(cur.grossProfit, cur.netRevenue)} gross margin`}
          />
          <MetricCard
            label="Operating Profit (EBIT)"
            value={formatCurrency(cur.operatingProfit, currency)}
            icon={TrendingDown}
            tone={cur.operatingProfit >= 0 ? "positive" : "negative"}
            deltaLabel={`${pct(cur.operatingProfit, cur.netRevenue)} EBIT margin`}
          />
          <MetricCard
            label="Net Profit"
            value={formatCurrency(cur.netProfit, currency)}
            icon={Percent}
            tone={cur.netProfit >= 0 ? "positive" : "negative"}
            deltaLabel={`${cur.margin.toFixed(1)}% margin · ${netVar.pctLabel} vs prior`}
          />
        </div>

        {/* True Waterfall Income Statement */}
        <div className="rounded-lg border bg-card p-4 md:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Income Statement Waterfall
              </h2>
              <p className="text-xs text-muted-foreground">{periodLabel}</p>
            </div>
            <div className="hidden sm:grid sm:grid-cols-[110px_110px_125px_64px] gap-2 text-right text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>Current</span>
              <span>Prior</span>
              <span>Variance (Δ$ / Δ%)</span>
              <span>% Net Rev</span>
            </div>
          </div>

          <div className="space-y-5">
            {waterfallSections.map((sec) => {
              const subVar = fmtVariance(
                sec.subtotal.amount,
                sec.subtotal.prior,
                currency,
                sec.subtotal.isHighlight ? false : sec.invertVariance,
              );
              const bridgeVar = sec.afterBridge
                ? fmtVariance(
                    sec.afterBridge.amount,
                    sec.afterBridge.prior,
                    currency,
                    sec.afterBridge.invertVariance,
                  )
                : null;
              return (
                <section key={sec.title} className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {sec.title}
                  </p>
                  <div className="space-y-1">
                    {sec.rows.map((r) => {
                      const v = fmtVariance(r.amount, r.prior, currency, sec.invertVariance);
                      return (
                        <div
                          key={r.label}
                          className="grid grid-cols-1 sm:grid-cols-[1fr_110px_110px_125px_64px] items-center gap-2 py-1 text-sm"
                        >
                          <span className="flex items-center gap-1 text-muted-foreground">
                            {r.help ? <LabelWithHelp help={r.help}>{r.label}</LabelWithHelp> : r.label}
                          </span>
                          <span className="text-right tabular-nums text-foreground">
                            {formatCurrency(r.amount, currency)}
                          </span>
                          <span className="hidden sm:block text-right tabular-nums text-xs text-muted-foreground">
                            {formatCurrency(r.prior, currency)}
                          </span>
                          <span className={`hidden sm:block text-right font-mono text-xs tabular-nums ${v.colorClass}`}>
                            {v.diffLabel} ({v.pctLabel})
                          </span>
                          <span className="hidden sm:block text-right text-xs tabular-nums text-muted-foreground">
                            {pct(r.amount, cur.netRevenue)}
                          </span>
                        </div>
                      );
                    })}

                    {/* Section Subtotal */}
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_110px_125px_64px] items-center gap-2 border-t pt-2 text-sm font-semibold">
                      <span className="text-foreground">{sec.subtotal.label}</span>
                      <span
                        className="text-right tabular-nums"
                        style={{
                          color:
                            sec.subtotal.tone === "rose"
                              ? ROSE
                              : sec.subtotal.tone === "emerald"
                                ? EMERALD
                                : "var(--foreground)",
                        }}
                      >
                        {formatCurrency(sec.subtotal.amount, currency)}
                      </span>
                      <span className="hidden sm:block text-right tabular-nums text-xs text-muted-foreground">
                        {formatCurrency(sec.subtotal.prior, currency)}
                      </span>
                      <span className={`hidden sm:block text-right font-mono text-xs tabular-nums ${subVar.colorClass}`}>
                        {subVar.diffLabel} ({subVar.pctLabel})
                      </span>
                      <span className="hidden sm:block text-right text-xs tabular-nums text-muted-foreground">
                        {pct(sec.subtotal.amount, cur.netRevenue)}
                      </span>
                    </div>
                  </div>

                  {/* Inline Waterfall Bridge (Gross Profit right after COGS; EBIT right after OpEx) */}
                  {sec.afterBridge && bridgeVar && (
                    <div className="mt-2 rounded-md border bg-muted/20 px-3 py-2">
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_110px_125px_64px] items-center gap-2 text-sm font-bold">
                        <span className="text-foreground">{sec.afterBridge.label}</span>
                        <span
                          className="text-right tabular-nums"
                          style={{ color: sec.afterBridge.amount >= 0 ? EMERALD : ROSE }}
                        >
                          {formatCurrency(sec.afterBridge.amount, currency)}
                        </span>
                        <span className="hidden sm:block text-right tabular-nums text-xs text-muted-foreground">
                          {formatCurrency(sec.afterBridge.prior, currency)}
                        </span>
                        <span className={`hidden sm:block text-right font-mono text-xs tabular-nums ${bridgeVar.colorClass}`}>
                          {bridgeVar.diffLabel} ({bridgeVar.pctLabel})
                        </span>
                        <span className="hidden sm:block text-right text-xs tabular-nums text-muted-foreground">
                          {pct(sec.afterBridge.amount, cur.netRevenue)}
                        </span>
                      </div>
                    </div>
                  )}
                  <Separator />
                </section>
              );
            })}

            {/* NET PROFIT — bottom line */}
            <section className="rounded-lg border bg-muted/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    6. Net Profit (Bottom Line)
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Operating Profit (EBIT) − Interest &amp; Corporate Tax
                  </span>
                </div>
                <div className="flex items-baseline gap-4 tabular-nums">
                  <span className={`font-mono text-xs font-medium ${netVar.colorClass}`}>
                    {netVar.diffLabel} ({netVar.pctLabel}) vs prior
                  </span>
                  <span
                    className="text-2xl font-bold"
                    style={{ color: cur.netProfit >= 0 ? EMERALD : ROSE }}
                  >
                    {formatCurrency(cur.netProfit, currency)}
                  </span>
                  <span
                    className="text-sm font-medium"
                    style={{ color: cur.netProfit >= 0 ? EMERALD : ROSE }}
                  >
                    {pct(cur.netProfit, cur.netRevenue)}
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* Reconciled 12-Month Charts Row */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">Net Revenue vs Total Expenses</p>
              <span className="text-xs text-muted-foreground">
                Reconciled 12-mo annual ({formatCurrency(trend12m.reduce((s, m) => s + m.revenue, 0), currency)})
              </span>
            </div>
            <div style={{ width: "100%", height: 240 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend12m} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    tickLine={false}
                    axisLine={false}
                    width={54}
                    tickFormatter={(v) => formatCompactCurrencyValue(Number(v), currency)}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: "var(--radius)",
                      fontSize: 12,
                      color: "var(--popover-foreground)",
                    }}
                    formatter={(v: number) => formatCurrency(Number(v), currency)}
                    cursor={{ fill: "var(--muted)" }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 11 }}
                    formatter={(value) => (
                      <span style={{ color: "var(--muted-foreground)" }}>{value}</span>
                    )}
                  />
                  <Bar dataKey="revenue" name="Net Revenue" fill={EMERALD} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="COGS + OpEx + Tax" fill={ROSE} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border bg-card p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">Net Profit Margin Trend</p>
              <span className="text-xs text-muted-foreground">12-month %</span>
            </div>
            <AreaSeries
              data={trend12m}
              xKey="label"
              yKey="margin"
              color={EMERALD}
              height={240}
              formatValue={(v) => `${Number(v).toFixed(1)}%`}
            />
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Waterfall order: Gross Revenue − Contra-Revenue = Net Revenue − COGS = Gross Profit − OpEx = EBIT − Tax &amp; Interest = Net Profit.{" "}
          <span style={{ color: SLATE }}>Slate</span> = neutral ·{" "}
          <span style={{ color: EMERALD }}>emerald</span> = favorable ·{" "}
          <span style={{ color: ROSE }}>rose</span> = unfavorable.
        </p>
      </PageContent>
    </Page>
  );
}
