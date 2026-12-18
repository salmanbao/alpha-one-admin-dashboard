"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Microscope,
  RotateCcw,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { exportToCsv } from "@/lib/platform/export-utils";
import { evaluateSlippageDispute } from "@/lib/platform/trader-desk-logic";
import {
  resolveForensicCase,
  useTraderDeskStore,
} from "@/lib/platform/trader-desk-store";

export function ExecutionForensicsPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();
  const [selectedId, setSelectedId] = useState<string>(store.forensicCases[0]?.id ?? "");

  const active = useMemo(
    () => store.forensicCases.find((c) => c.id === selectedId) ?? store.forensicCases[0],
    [store.forensicCases, selectedId],
  );

  const evalResult = useMemo(
    () =>
      active
        ? evaluateSlippageDispute({
            symbol: active.symbol,
            side: active.side,
            lots: active.lots,
            requestedPrice: active.requestedPrice,
            executedPrice: active.executedPrice,
            lpReferencePrice: active.lpReferencePrice,
            pipSize: active.pipSize,
            pipValuePerLotUsd: active.pipValuePerLotUsd,
          })
        : null,
    [active],
  );

  const chartBounds = useMemo(() => {
    if (!active) return null;
    const allPrices = active.ticks.flatMap((t) => [t.bid, t.ask, t.lpMid]);
    allPrices.push(active.requestedPrice, active.executedPrice, active.lpReferencePrice);
    const minP = Math.min(...allPrices);
    const maxP = Math.max(...allPrices);
    const pad = (maxP - minP || active.pipSize * 4) * 0.15;
    return { min: minP - pad, max: maxP + pad };
  }, [active]);

  const toY = (price: number) => {
    if (!chartBounds) return 100;
    const ratio = (price - chartBounds.min) / (chartBounds.max - chartBounds.min || 1);
    return 180 - ratio * 150;
  };

  const handleExportProof = () => {
    if (!active || !evalResult) return;
    exportToCsv(
      `${active.disputeRef}-tick-forensics.csv`,
      active.ticks.map((t) => ({
        disputeRef: active.disputeRef,
        accountId: active.accountId,
        trader: active.traderName,
        symbol: active.symbol,
        serverCluster: active.serverCluster,
        fillTimestampMsUtc: active.timestampMsUtc,
        offsetMs: t.offsetMs,
        brokerBid: t.bid,
        brokerAsk: t.ask,
        lpReferenceMid: t.lpMid,
        requestedPrice: active.requestedPrice,
        executedPrice: active.executedPrice,
        lpDeviationPips: evalResult.lpDeviationPips,
        lpVerifiedFair: evalResult.lpVerifiedFair ? "YES" : "NO",
      })),
    );
  };

  return (
    <Page>
      <PageHeader
        title="Admin Tick-Level Trade Replay & Slippage Forensics"
        description="Millisecond bid/ask spread timeline overlaid with reference LP quotes (LMAX/PrimeXM) to adjudicate stop-hunt and slippage disputes with downloadable forensic proof."
        icon={Microscope}
        actions={
          <Button size="sm" variant="outline" onClick={handleExportProof} className="h-8 gap-1.5 text-xs">
            <Download className="h-3.5 w-3.5" />
            Export Forensic Proof
          </Button>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Open Execution Disputes"
            value={store.forensicCases.filter((c) => c.status === "open").length}
            deltaLabel={`${store.forensicCases.length} total cases`}
            tone="warning"
            icon={Microscope}
          />
          <MetricCard
            label="Observed Fill Slippage"
            value={evalResult ? `${evalResult.slippagePips} pips` : "0 pips"}
            deltaLabel={evalResult ? `LP deviation: ${evalResult.lpDeviationPips} pips` : undefined}
            tone={evalResult && !evalResult.lpVerifiedFair ? "negative" : "positive"}
            icon={ShieldAlert}
          />
          <MetricCard
            label="Reference LP Verdict"
            value={evalResult?.lpVerifiedFair ? "Fair Market Fill" : "LP Anomaly"}
            deltaLabel={active ? `${active.serverCluster} vs LMAX LD4` : undefined}
            tone={evalResult?.lpVerifiedFair ? "positive" : "negative"}
            icon={CheckCircle2}
          />
          <MetricCard
            label="Recommended Refund"
            value={evalResult ? formatCurrency(evalResult.recommendedRefundUsd, tenant.currency) : "$0"}
            deltaLabel={evalResult ? `Total adverse: ${formatCurrency(evalResult.adverseUsd, tenant.currency)}` : undefined}
            tone="default"
            icon={Wallet}
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
          <Card className="h-fit">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Disputed Executions</CardTitle>
              <CardDescription className="text-xs">
                Submitted from Trader Portal /trade-replay &amp; support escalations.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {store.forensicCases.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full rounded-md border p-3 text-left transition-colors ${
                    active?.id === item.id
                      ? "border-primary bg-primary/5"
                      : "border-border bg-card hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{item.traderName}</span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {item.symbol}
                    </Badge>
                  </div>
                  <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                    {item.disputeRef} · {item.orderType} · {item.lots}L
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <Badge
                      variant={item.status === "open" ? "secondary" : "default"}
                      className="text-[10px] capitalize"
                    >
                      {item.status.replace(/_/g, " ")}
                    </Badge>
                    <span className="font-mono text-[10px] text-muted-foreground">{item.serverCluster}</span>
                  </div>
                </button>
              ))}
            </CardContent>
          </Card>

          {active && evalResult ? (
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        Millisecond Spread Replay · {active.symbol} ({active.side} {active.lots}L)
                      </CardTitle>
                      <CardDescription className="font-mono text-xs">
                        {active.timestampMsUtc} · {active.serverCluster} · Req {active.requestedPrice} vs Fill{" "}
                        {active.executedPrice} vs LP Ref {active.lpReferencePrice}
                      </CardDescription>
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        evalResult.lpVerifiedFair
                          ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                          : "border-rose-500/40 text-rose-700 dark:text-rose-400"
                      }
                    >
                      {evalResult.lpVerifiedFair ? "Matches LP Quote" : `Excess +${evalResult.lpDeviationPips}p vs LP`}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Millisecond Tick Visualization */}
                  <div className="rounded-md border bg-muted/20 p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-rose-500" /> Broker Ask
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-sky-500" /> Broker Bid
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" /> LP Reference Mid
                      </span>
                      <span className="ml-auto font-mono text-[10.5px]">Fill at T=0ms</span>
                    </div>
                    <svg
                      viewBox="0 0 640 205"
                      className="h-52 w-full overflow-visible"
                      role="img"
                      aria-label="Millisecond bid ask spread timeline"
                    >
                      {/* Horizontal guide lines */}
                      {[35, 85, 135, 180].map((y) => (
                        <line
                          key={y}
                          x1="20"
                          y1={y}
                          x2="620"
                          y2={y}
                          stroke="currentColor"
                          className="text-border"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                        />
                      ))}
                      {/* Ask line */}
                      <polyline
                        fill="none"
                        stroke="#f43f5e"
                        strokeWidth="2"
                        points={active.ticks
                          .map((t, i) => {
                            const x = 30 + (i / Math.max(1, active.ticks.length - 1)) * 580;
                            return `${x},${toY(t.ask)}`;
                          })
                          .join(" ")}
                      />
                      {/* Bid line */}
                      <polyline
                        fill="none"
                        stroke="#0ea5e9"
                        strokeWidth="2"
                        points={active.ticks
                          .map((t, i) => {
                            const x = 30 + (i / Math.max(1, active.ticks.length - 1)) * 580;
                            return `${x},${toY(t.bid)}`;
                          })
                          .join(" ")}
                      />
                      {/* LP Mid line */}
                      <polyline
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2"
                        strokeDasharray="5 3"
                        points={active.ticks
                          .map((t, i) => {
                            const x = 30 + (i / Math.max(1, active.ticks.length - 1)) * 580;
                            return `${x},${toY(t.lpMid)}`;
                          })
                          .join(" ")}
                      />
                      {/* Fill marker at offsetMs === 0 */}
                      {active.ticks.map((t, i) => {
                        const x = 30 + (i / Math.max(1, active.ticks.length - 1)) * 580;
                        return (
                          <g key={t.offsetMs}>
                            <text
                              x={x}
                              y={198}
                              textAnchor="middle"
                              className="fill-muted-foreground font-mono text-[10px]"
                            >
                              {t.offsetMs >= 0 ? `+${t.offsetMs}ms` : `${t.offsetMs}ms`}
                            </text>
                            {t.offsetMs === 0 ? (
                              <>
                                <line
                                  x1={x}
                                  y1={20}
                                  x2={x}
                                  y2={182}
                                  stroke="#f59e0b"
                                  strokeWidth="1.5"
                                  strokeDasharray="3 2"
                                />
                                <circle cx={x} cy={toY(active.executedPrice)} r="5" fill="#f59e0b" />
                              </>
                            ) : null}
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  {/* Tick Table */}
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2">Offset (ms)</th>
                          <th className="px-3 py-2 text-right">Broker Bid</th>
                          <th className="px-3 py-2 text-right">Broker Ask</th>
                          <th className="px-3 py-2 text-right">Spread</th>
                          <th className="px-3 py-2 text-right">LP Ref Mid</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60 font-mono tabular-nums">
                        {active.ticks.map((t) => (
                          <tr key={t.offsetMs} className={t.offsetMs === 0 ? "bg-amber-500/10 font-semibold" : ""}>
                            <td className="px-3 py-1.5">
                              {t.offsetMs === 0 ? "0ms (EXECUTION)" : `${t.offsetMs > 0 ? "+" : ""}${t.offsetMs}ms`}
                            </td>
                            <td className="px-3 py-1.5 text-right">{t.bid}</td>
                            <td className="px-3 py-1.5 text-right">{t.ask}</td>
                            <td className="px-3 py-1.5 text-right">
                              {((t.ask - t.bid) / active.pipSize).toFixed(1)}p
                            </td>
                            <td className="px-3 py-1.5 text-right text-emerald-600 dark:text-emerald-400">
                              {t.lpMid}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* 1-Click Resolution Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      onClick={() => {
                        const refund = evalResult.recommendedRefundUsd || evalResult.adverseUsd;
                        resolveForensicCase(
                          active.id,
                          "refund_approved",
                          `Approved slippage balance credit of ${formatCurrency(refund, tenant.currency)} (${evalResult.lpDeviationPips}p LP deviation).`,
                        );
                        toast({
                          title: "Slippage Refund Approved",
                          description: `Credited ${formatCurrency(refund, tenant.currency)} to ${active.accountId}.`,
                        });
                      }}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Approve Slippage Refund ({formatCurrency(evalResult.recommendedRefundUsd || evalResult.adverseUsd, tenant.currency)})
                    </Button>
                    {active.stoppedOut ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          resolveForensicCase(
                            active.id,
                            "position_restored",
                            `Restored stopped-out ${active.symbol} position at requested price ${active.requestedPrice}.`,
                          );
                          toast({
                            title: "Stopped-Out Position Restored",
                            description: `Re-opened ${active.symbol} on ${active.accountId} at ${active.requestedPrice}.`,
                          });
                        }}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore Stopped-Out Position
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        resolveForensicCase(
                          active.id,
                          "rejected_fair_fill",
                          "Verified fill matches reference LP top-of-book quote; forensic proof sent to trader.",
                        );
                        toast({
                          title: "Dispute Closed — Fair Fill Verified",
                          description: `LP quote proof attached to ${active.disputeRef}.`,
                        });
                      }}
                      className="h-8 gap-1.5 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verify Fair Fill &amp; Close
                    </Button>
                  </div>
                  {active.resolutionNote ? (
                    <div className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">Resolution:</span> {active.resolutionNote}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </div>
          ) : null}
        </div>
      </PageContent>
    </Page>
  );
}
