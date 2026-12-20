"use client";

import { useState } from "react";
import { ArrowRightLeft, Percent, ShieldAlert } from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";

interface CryptoFundingAuditRow {
  id: string;
  traderName: string;
  symbol: string;
  venue: "Bybit" | "Binance" | "OKX" | "Hyperliquid";
  grossTradingPnlUsd: number;
  fundingPaidUsd: number;
  washScorePct: number;
  status: "clean" | "flagged_wash" | "deducted";
}

const INITIAL_AUDIT_ROWS: CryptoFundingAuditRow[] = [
  {
    id: "cf-1",
    traderName: "Elena Volkov",
    symbol: "BTCUSDT-PERP",
    venue: "Bybit",
    grossTradingPnlUsd: 8420,
    fundingPaidUsd: 412,
    washScorePct: 9,
    status: "clean",
  },
  {
    id: "cf-2",
    traderName: "Liam Patel",
    symbol: "SOLUSDT-PERP",
    venue: "Hyperliquid",
    grossTradingPnlUsd: 5910,
    fundingPaidUsd: 185,
    washScorePct: 84,
    status: "flagged_wash",
  },
  {
    id: "cf-3",
    traderName: "Tariq Al-Mansoor",
    symbol: "ETHUSDT-PERP",
    venue: "OKX",
    grossTradingPnlUsd: 4120,
    fundingPaidUsd: -260,
    washScorePct: 14,
    status: "clean",
  },
];

export function CryptoFundingWashAuditPage() {
  const { tenant } = usePlatform();
  const [rows, setRows] = useState<CryptoFundingAuditRow[]>(INITIAL_AUDIT_ROWS);

  const totalGross = rows.reduce((s, r) => s + r.grossTradingPnlUsd, 0);
  const totalFunding = rows.reduce((s, r) => s + r.fundingPaidUsd, 0);
  const flaggedCount = rows.filter((r) => r.status === "flagged_wash").length;

  return (
    <Page>
      <PageHeader
        title="Crypto Perpetual Funding Attribution & Wash-Trade Audit"
        description="Reconcile 24/7 perpetual swap funding-rate P&L adjustments before payout approval and detect multi-venue mirror or wash trading."
        icon={Percent}
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Gross Perps Trading P&L"
            value={formatCurrency(totalGross, tenant.currency)}
            deltaLabel="Before 8h / 1h funding fees"
            icon={ArrowRightLeft}
          />
          <MetricCard
            label="Net Funding Fee Impact"
            value={formatCurrency(totalFunding, tenant.currency)}
            deltaLabel="Attributed across Bybit · OKX · Hyperliquid"
            icon={Percent}
          />
          <MetricCard
            label="Wash-Trading Flags"
            value={flaggedCount}
            deltaLabel="Cross-account / opposite-leg alerts"
            icon={ShieldAlert}
            tone={flaggedCount > 0 ? "negative" : "positive"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Perpetual Funding Ledger &amp; Wash Score</CardTitle>
            <CardDescription>
              Verify net payable profit (Gross P&amp;L minus accrued funding fees) and quarantine correlated wash-trade legs.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Trader &amp; Venue</th>
                    <th className="px-4 py-2.5">Contract</th>
                    <th className="px-4 py-2.5 text-right">Gross P&amp;L</th>
                    <th className="px-4 py-2.5 text-right">Funding Fee</th>
                    <th className="px-4 py-2.5 text-right">Net Payable</th>
                    <th className="px-4 py-2.5 text-right">Wash Score</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => {
                    const net = r.grossTradingPnlUsd - r.fundingPaidUsd;
                    return (
                      <tr key={r.id} className="hover:bg-muted/20">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold">{r.traderName}</div>
                          <div className="text-[11px] text-muted-foreground">{r.venue}</div>
                        </td>
                        <td className="px-4 py-2.5 font-mono">{r.symbol}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatCurrency(r.grossTradingPnlUsd, tenant.currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatCurrency(r.fundingPaidUsd, tenant.currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                          {formatCurrency(net, tenant.currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.washScorePct}%</td>
                        <td className="px-4 py-2.5">
                          <Badge
                            variant={
                              r.status === "clean"
                                ? "default"
                                : r.status === "flagged_wash"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {r.status.replace("_", " ")}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => {
                              setRows((prev) =>
                                prev.map((row) =>
                                  row.id === r.id ? { ...row, status: "deducted" } : row,
                                ),
                              );
                              toast({
                                title: "Wash-trade leg deducted",
                                description: `Adjusted payable split for ${r.traderName}.`,
                              });
                            }}
                          >
                            Apply Deduction
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
