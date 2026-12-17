"use client";

import { useMemo, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  DEFAULT_FUTURES_BILLING_STATE,
  getFuturesBillingVersion,
  mutateFuturesSubscription,
  publishCrossAppEvent,
  readFuturesBillingState,
  subscribeFuturesBilling,
  type SharedFuturesSubscription,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

export function FuturesBillingPage() {
  const { tenant, user } = usePlatform();

  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const billingVersion = useSyncExternalStore(
    subscribeFuturesBilling,
    getFuturesBillingVersion,
    () => 0,
  );

  const sharedState = useMemo(() => {
    void billingVersion;
    return isHydrated ? readFuturesBillingState() : DEFAULT_FUTURES_BILLING_STATE;
  }, [isHydrated, billingVersion]);

  const items = sharedState.subscriptions;
  const attestations = useMemo(
    () => Object.values(sharedState.attestations),
    [sharedState.attestations],
  );

  const handleRetryDunning = (row: SharedFuturesSubscription) => {
    mutateFuturesSubscription(row.id, "retry_dunning");
    emitLifecycle({
      entity: { kind: "futures", id: row.id },
      name: "futures.subscription-updated",
      actor: "prop-admin",
      payload: {
        accountId: row.id,
        monthlyFeeUsd: row.monthlyFeeUsd,
        outcome: "dunning-recovered",
        tenantId: tenant.id,
        actorName: user.name,
      },
      key: `rebill:${row.id}`,
    });
    publishCrossAppEvent({
      type: "futures.billing-updated",
      source: "prop-admin",
      tenantId: tenant.id,
      actor: user.name,
      severity: "info",
      title: `Futures Rebill Recovered (${row.id})`,
      detail: `Collected ${formatCurrency(row.monthlyFeeUsd)} and preserved ${row.platform} data seat for ${row.traderName}.`,
      targetView: "futures-billing",
    });
    recordAudit({
      action: "futures.dunning_retry",
      target: row.id,
      detail: `Retried card & recovered ${formatCurrency(row.monthlyFeeUsd)} renewal for ${row.id}.`,
    });
    toast({
      title: `Rebill Recovered (${row.id})`,
      description: `Collected ${formatCurrency(row.monthlyFeeUsd)} and preserved ${row.platform} data seat.`,
    });
  };

  const handleCollectActivation = (row: SharedFuturesSubscription) => {
    mutateFuturesSubscription(row.id, "pay_activation");
    emitLifecycle({
      entity: { kind: "futures", id: row.id },
      name: "futures.activation-paid",
      actor: "prop-admin",
      payload: {
        accountId: row.id,
        amountUsd: row.activationFeeUsd,
        tenantId: tenant.id,
        actorName: user.name,
      },
      key: `activation:${row.id}`,
    });
    recordAudit({
      action: "futures.activation_reconciled",
      target: row.id,
      detail: `Reconciled $${row.activationFeeUsd} Funded Activation for ${row.traderName} (${row.id}) and cancelled recurring eval rebill.`,
    });
    toast({
      title: `$${row.activationFeeUsd} Funded Activation Reconciled`,
      description: `${row.traderName} transitioned to Funded Futures and recurring eval subscription stopped.`,
    });
  };

  const handleTogglePause = (row: SharedFuturesSubscription, action: "pause" | "resume") => {
    mutateFuturesSubscription(row.id, action);
    emitLifecycle({
      entity: { kind: "futures", id: row.id },
      name: "futures.subscription-updated",
      actor: "prop-admin",
      payload: {
        accountId: row.id,
        action,
        tenantId: tenant.id,
        actorName: user.name,
      },
    });
    recordAudit({
      action: `futures.subscription_${action}`,
      target: row.id,
      detail: `${action === "pause" ? "Paused" : "Resumed"} monthly rebill for ${row.traderName} (${row.id}).`,
    });
    toast({
      title: action === "pause" ? `Subscription Paused (${row.id})` : `Subscription Resumed (${row.id})`,
      description: `Live billing status synced to ${row.traderName}'s Futures Hub.`,
    });
  };

  const dunningCount = items.filter((i) => i.status === "dunning_grace").length;
  const activeEvalMrrUsd = items
    .filter((i) => !i.activationPaid && i.status !== "paused")
    .reduce((sum, i) => sum + i.monthlyFeeUsd, 0);
  const certifiedAttestations = attestations.filter((a) => a.signed).length;
  const totalExchangeCogsUsd = attestations.reduce(
    (sum, a) => sum + (a.signed ? a.monthlyExchangeFeeUsd : 0),
    0,
  );
  const activationPaidCount = items.filter((i) => i.activationPaid).length;
  const activationCollectedUsd = items
    .filter((i) => i.activationPaid)
    .reduce((sum, i) => sum + i.activationFeeUsd, 0);

  return (
    <Page>
      <PageHeader
        title="Futures Subscriptions, Dunning & Exchange Seats"
        description="Live shared ledger synchronized with Trader Futures Hub — manage monthly Futures evaluation renewals, 48-hour dunning grace recovery, $149 Funded Activation reconciliation, and CME market-data attestations."
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Futures Eval MRR"
            value={formatCurrency(activeEvalMrrUsd)}
            deltaLabel={`${items.filter((i) => !i.activationPaid).length} active/grace combines`}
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
            label="CME Attestations Certified"
            value={`${certifiedAttestations} / ${attestations.length}`}
            deltaLabel={
              totalExchangeCogsUsd > 0
                ? `${formatCurrency(totalExchangeCogsUsd)}/mo Pro exchange fees`
                : "Non-Pro ($0/mo bundled)"
            }
            tone={certifiedAttestations === attestations.length ? "positive" : "warning"}
            icon={Radio}
          />
          <MetricCard
            label="Activation Fees Reconciled"
            value={formatCurrency(activationCollectedUsd)}
            deltaLabel={`${activationPaidCount} funded futures account${activationPaidCount === 1 ? "" : "s"}`}
            tone="positive"
            icon={CreditCard}
          />
        </div>

        {/* Live CME Market Data Attestation Compliance Panel */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Live CME Group Market Data Attestations
            </CardTitle>
            <CardDescription>
              Updates instantaneously when a trader certifies Non-Professional or Professional subscriber status in Trader Futures Hub.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3">
            {attestations.map((att) => (
              <div
                key={att.traderId}
                className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-muted/20 p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-foreground">{att.traderName}</div>
                    <div className="font-mono text-[10.5px] text-muted-foreground">
                      {att.traderId} · {att.traderEmail}
                    </div>
                  </div>
                  <Badge
                    variant={att.signed ? "default" : "destructive"}
                    className="shrink-0 text-[10px]"
                  >
                    {att.signed ? "CERTIFIED" : "ACTION NEEDED"}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                  <span className="font-medium text-foreground">
                    {att.subscriberType === "non_professional" ? "Non-Pro ($0/mo)" : `Pro ($${att.monthlyExchangeFeeUsd}/mo)`}
                  </span>
                  <span className="font-mono text-[10.5px] text-muted-foreground">
                    {att.exchanges.join(" · ") || "None"}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly Renewal, Activation &amp; Exchange Seat Ledger</CardTitle>
            <CardDescription>
              Retry failed renewals inside the 48h grace window, reconcile $149 Funded Activation fees, or pause/resume rebills — synced live with Trader /futures-hub.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Account &amp; Trader</th>
                    <th className="px-4 py-2.5">Program &amp; Exchange Seat</th>
                    <th className="px-4 py-2.5 text-right">Monthly Fee</th>
                    <th className="px-4 py-2.5">Activation Fee</th>
                    <th className="px-4 py-2.5">Billing Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {items.map((row) => {
                    const traderAtt = sharedState.attestations[row.traderId];
                    return (
                      <tr key={row.id} className="hover:bg-muted/20">
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-foreground">{row.traderName}</span>
                            {traderAtt && !traderAtt.signed ? (
                              <Badge variant="outline" className="border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400">
                                CME Pending
                              </Badge>
                            ) : null}
                          </div>
                          <div className="font-mono text-[10.5px] text-muted-foreground">
                            {row.id} · {row.platform}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">{row.planName}</div>
                          <div className="font-mono text-[10.5px] text-muted-foreground">
                            {row.exchangeFeedLabel}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                          {row.activationPaid ? "$0/mo" : `${formatCurrency(row.monthlyFeeUsd)}/mo`}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              row.activationPaid
                                ? "default"
                                : row.status === "passed_awaiting_activation"
                                  ? "secondary"
                                  : "outline"
                            }
                            className="text-[10px]"
                          >
                            {row.activationPaid
                              ? `PAID ($${row.activationFeeUsd})`
                              : row.status === "passed_awaiting_activation"
                                ? `DUE ($${row.activationFeeUsd})`
                                : "EVAL PHASE"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              row.status === "dunning_grace"
                                ? "destructive"
                                : row.status === "paused"
                                  ? "secondary"
                                  : "outline"
                            }
                            className="text-[10px]"
                          >
                            {row.activationPaid
                              ? "FUNDED LIVE"
                              : row.status.replace(/_/g, " ").toUpperCase()}
                          </Badge>
                          <div className="mt-1 text-[10.5px] text-muted-foreground">
                            {row.nextRebillDate}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {row.status === "dunning_grace" ? (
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
                            {row.status === "passed_awaiting_activation" && !row.activationPaid ? (
                              <Button
                                size="sm"
                                className="h-7 text-[11px]"
                                onClick={() => handleCollectActivation(row)}
                              >
                                <CheckCircle2 className="mr-1 h-3 w-3" />
                                Reconcile ${row.activationFeeUsd}
                              </Button>
                            ) : null}
                            {row.status === "active" && !row.activationPaid ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => handleTogglePause(row, "pause")}
                              >
                                <Pause className="mr-1 h-3 w-3" />
                                Pause
                              </Button>
                            ) : null}
                            {row.status === "paused" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => handleTogglePause(row, "resume")}
                              >
                                <Play className="mr-1 h-3 w-3" />
                                Resume
                              </Button>
                            ) : null}
                          </div>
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
