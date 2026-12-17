"use client";

import { useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Radio,
  RefreshCw,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

interface FuturesRenewalItem {
  id: string;
  traderName: string;
  accountId: string;
  planName: string;
  monthlyFeeUsd: number;
  activationFeeStatus: "not_due" | "pending_149" | "paid_149";
  exchangeFeed: "CME Non-Pro ($18/mo)" | "CME Full Bundle ($39/mo)" | "CME Pro ($135/mo)";
  billingStatus: "active" | "dunning_grace" | "paused";
  nextRebill: string;
}

const INITIAL_FUTURES_BILLING: FuturesRenewalItem[] = [
  {
    id: "FUT-SUB-901",
    traderName: "Alex Rivera",
    accountId: "FUT-50K-01",
    planName: "50K EOD Futures Combine",
    monthlyFeeUsd: 165,
    activationFeeStatus: "pending_149",
    exchangeFeed: "CME Non-Pro ($18/mo)",
    billingStatus: "active",
    nextRebill: "Auto-stops upon $149 Funded Activation",
  },
  {
    id: "FUT-SUB-904",
    traderName: "Claire Beaumont",
    accountId: "FUT-150K-09",
    planName: "150K Intraday Futures Pro",
    monthlyFeeUsd: 325,
    activationFeeStatus: "not_due",
    exchangeFeed: "CME Full Bundle ($39/mo)",
    billingStatus: "dunning_grace",
    nextRebill: "48h Grace · Retry 2/3 in 6h",
  },
  {
    id: "FUT-SUB-912",
    traderName: "Kenji Takahashi",
    accountId: "FUT-100K-14",
    planName: "100K EOD Futures Combine",
    monthlyFeeUsd: 245,
    activationFeeStatus: "paid_149",
    exchangeFeed: "CME Non-Pro ($18/mo)",
    billingStatus: "active",
    nextRebill: "Funded · $0 Monthly Eval Fee",
  },
  {
    id: "FUT-SUB-918",
    traderName: "Omar Al-Mansoor",
    accountId: "FUT-50K-22",
    planName: "50K EOD Futures Combine",
    monthlyFeeUsd: 165,
    activationFeeStatus: "not_due",
    exchangeFeed: "CME Pro ($135/mo)",
    billingStatus: "dunning_grace",
    nextRebill: "48h Grace · Card Expired",
  },
];

export function FuturesBillingPage() {
  const { tenant, user } = usePlatform();
  const [items, setItems] = useState<FuturesRenewalItem[]>(INITIAL_FUTURES_BILLING);

  const handleRetryDunning = (row: FuturesRenewalItem) => {
    setItems((prev) =>
      prev.map((r) =>
        r.id === row.id
          ? { ...r, billingStatus: "active", nextRebill: "Recovered · Next rebill +30d" }
          : r,
      ),
    );
    emitLifecycle({
      entity: { kind: "futures", id: row.id },
      name: "futures.subscription-updated",
      actor: "prop-admin",
      payload: {
        accountId: row.accountId,
        monthlyFeeUsd: row.monthlyFeeUsd,
        outcome: "dunning-recovered",
        tenantId: tenant.id,
        actorName: user.name,
      },
      key: `rebill:${row.id}`,
    });
    recordAudit({
      action: "futures.dunning_retry",
      target: row.id,
      detail: `Retried card & recovered ${formatCurrency(row.monthlyFeeUsd)} renewal for ${row.accountId}.`,
    });
    toast({
      title: `Rebill Recovered (${row.accountId})`,
      description: `Collected ${formatCurrency(row.monthlyFeeUsd)} and preserved Rithmic/Tradovate data seat.`,
    });
  };

  const handleCollectActivation = (row: FuturesRenewalItem) => {
    setItems((prev) =>
      prev.map((r) =>
        r.id === row.id
          ? {
              ...r,
              activationFeeStatus: "paid_149",
              nextRebill: "Funded · Monthly Rebill Cancelled",
            }
          : r,
      ),
    );
    emitLifecycle({
      entity: { kind: "futures", id: row.accountId },
      name: "futures.activation-paid",
      actor: "prop-admin",
      payload: {
        accountId: row.accountId,
        amountUsd: 149,
        tenantId: tenant.id,
        actorName: user.name,
      },
      key: `activation:${row.accountId}`,
    });
    toast({
      title: "$149 Funded Activation Reconciled",
      description: `${row.traderName} transitioned to Funded Futures and recurring eval subscription stopped.`,
    });
  };

  const dunningCount = items.filter((i) => i.billingStatus === "dunning_grace").length;
  const mrrUsd = items
    .filter((i) => i.activationFeeStatus !== "paid_149")
    .reduce((sum, i) => sum + i.monthlyFeeUsd, 0);

  return (
    <Page>
      <PageHeader
        title="Futures Subscriptions, Dunning & Exchange Seats"
        description="Manage recurring monthly Futures evaluation renewals, 48-hour dunning grace recovery, $149 Funded Activation reconciliation, and CME/Rithmic/Tradovate market-data seat costs."
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Futures Eval MRR"
            value={formatCurrency(mrrUsd * 42)}
            deltaLabel="Auto-cancels upon Funded activation"
            tone="positive"
            icon={CalendarClock}
          />
          <MetricCard
            label="48h Dunning Grace Queue"
            value={String(dunningCount)}
            deltaLabel="Preserves eval progress during card retry"
            tone={dunningCount > 0 ? "warning" : "positive"}
            icon={AlertTriangle}
          />
          <MetricCard
            label="CME / Rithmic Active Seats"
            value="418 Seats"
            deltaLabel="$8,940/mo pass-through exchange COGS"
            icon={Radio}
          />
          <MetricCard
            label="$149 Activation Fees (30d)"
            value={formatCurrency(149 * 74)}
            deltaLabel="74 newly funded futures traders"
            tone="positive"
            icon={CreditCard}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly Renewal, Activation &amp; Exchange Seat Ledger</CardTitle>
            <CardDescription>
              Retry failed renewals inside the 48h grace window before Rithmic/Tradovate logins auto-suspend.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Subscription &amp; Trader</th>
                    <th className="px-4 py-2.5">Program &amp; Exchange Seat</th>
                    <th className="px-4 py-2.5 text-right">Monthly Fee</th>
                    <th className="px-4 py-2.5">Activation ($149)</th>
                    <th className="px-4 py-2.5">Billing Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {items.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{row.traderName}</div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">
                          {row.id} · {row.accountId}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{row.planName}</div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">
                          {row.exchangeFeed}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(row.monthlyFeeUsd)}/mo
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            row.activationFeeStatus === "paid_149"
                              ? "default"
                              : row.activationFeeStatus === "pending_149"
                                ? "secondary"
                                : "outline"
                          }
                          className="text-[10px]"
                        >
                          {row.activationFeeStatus === "paid_149"
                            ? "PAID ($149)"
                            : row.activationFeeStatus === "pending_149"
                              ? "DUE ($149)"
                              : "EVAL PHASE"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={row.billingStatus === "dunning_grace" ? "destructive" : "outline"}
                          className="text-[10px]"
                        >
                          {row.billingStatus.replace("_", " ").toUpperCase()}
                        </Badge>
                        <div className="mt-1 text-[10.5px] text-muted-foreground">
                          {row.nextRebill}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {row.billingStatus === "dunning_grace" ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-7 text-[11px]"
                              onClick={() => handleRetryDunning(row)}
                            >
                              <RefreshCw className="mr-1 h-3 w-3" />
                              Retry Card Now
                            </Button>
                          ) : null}
                          {row.activationFeeStatus === "pending_149" ? (
                            <Button
                              size="sm"
                              className="h-7 text-[11px]"
                              onClick={() => handleCollectActivation(row)}
                            >
                              <CheckCircle2 className="mr-1 h-3 w-3" />
                              Reconcile $149
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
