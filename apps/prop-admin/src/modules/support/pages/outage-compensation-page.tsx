"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RotateCcw,
  ServerCrash,
  Wallet,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { exportToCsv } from "@/lib/platform/export-utils";
import { matchOutageAffectedTrades } from "@/lib/platform/trader-desk-logic";
import {
  bulkCompensateOutageClaims,
  useTraderDeskStore,
} from "@/lib/platform/trader-desk-store";

export function OutageCompensationPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();

  const [serverCluster, setServerCluster] = useState("MT5-LD4-02");
  const [startIso, setStartIso] = useState("2026-12-17T14:02:00Z");
  const [endIso, setEndIso] = useState("2026-12-17T14:47:00Z");

  const matchSummary = useMemo(
    () =>
      matchOutageAffectedTrades(store.outageClaims, {
        serverCluster,
        startIso,
        endIso,
      }),
    [store.outageClaims, serverCluster, startIso, endIso],
  );

  const pendingMatchedIds = matchSummary.matched
    .filter((c) => c.status === "pending")
    .map((c) => c.claimId);

  return (
    <Page>
      <PageHeader
        title="Outage Incident & Bulk Trader Compensation Workbench"
        description="Operational counterpart to Trader Portal /outage-claim — define an incident outage window, auto-match affected SL/margin-out fills, and bulk-issue balance credits or breach reversals."
        icon={ServerCrash}
        actions={
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={() =>
              exportToCsv(
                `outage-compensation-${serverCluster}.csv`,
                matchSummary.matched.map((c) => ({
                  claimId: c.claimId,
                  accountId: c.accountId,
                  traderName: c.traderName,
                  serverCluster: c.serverCluster,
                  fillTimestampIso: c.fillTimestampIso,
                  claimedLossUsd: c.claimedLossUsd,
                  breachTriggered: c.breachTriggered ? "YES" : "NO",
                  status: c.status,
                })),
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            Export Incident Ledger
          </Button>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Matched Claims in Window"
            value={matchSummary.matched.length}
            deltaLabel={`${pendingMatchedIds.length} awaiting bulk payout`}
            tone="warning"
            icon={ServerCrash}
          />
          <MetricCard
            label="Computed Reimbursement"
            value={formatCurrency(matchSummary.totalReimbursementUsd, tenant.currency)}
            deltaLabel="Sum of verified window fills"
            tone="default"
            icon={Wallet}
          />
          <MetricCard
            label="Breach Reversals Needed"
            value={matchSummary.breachReversalsNeeded}
            deltaLabel="Outage-induced SL/DD breaches"
            tone={matchSummary.breachReversalsNeeded > 0 ? "negative" : "positive"}
            icon={AlertTriangle}
          />
          <MetricCard
            label="Resolved Claims"
            value={store.outageClaims.filter((c) => c.status !== "pending").length}
            deltaLabel={`${store.outageClaims.length} total submitted`}
            tone="positive"
            icon={CheckCircle2}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Define Bridge Outage Window</CardTitle>
            <CardDescription className="text-xs">
              Adjust server cluster and UTC timestamps to dynamically isolate affected trader claims and stop-outs.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-xs sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">Affected Server Cluster</Label>
              <Select value={serverCluster} onValueChange={setServerCluster}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MT5-LD4-02">MT5-LD4-02 (London Freeze)</SelectItem>
                  <SelectItem value="cTrader-NY4-01">cTrader-NY4-01</SelectItem>
                  <SelectItem value="ALL">All Clusters</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="outage-start" className="text-xs">Outage Start (UTC ISO)</Label>
              <Input
                id="outage-start"
                value={startIso}
                onChange={(e) => setStartIso(e.target.value)}
                className="h-9 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="outage-end" className="text-xs">Outage End (UTC ISO)</Label>
              <Input
                id="outage-end"
                value={endIso}
                onChange={(e) => setEndIso(e.target.value)}
                className="h-9 font-mono text-xs"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Auto-Matched Outage Claims ({matchSummary.matched.length})</CardTitle>
              <CardDescription className="text-xs">
                Bulk-credit exact fill losses or reverse outage-induced breaches across all matched accounts in one click.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={pendingMatchedIds.length === 0}
                onClick={() => {
                  bulkCompensateOutageClaims(
                    pendingMatchedIds,
                    "credited",
                    `Outage window ${serverCluster} (${startIso}–${endIso}) balance credit batch.`,
                  );
                  toast({
                    title: "Bulk Balance Credits Issued",
                    description: `Credited ${pendingMatchedIds.length} claim(s) totaling ${formatCurrency(matchSummary.totalReimbursementUsd, tenant.currency)}.`,
                  });
                }}
                className="h-8 gap-1.5 text-xs"
              >
                <Wallet className="h-3.5 w-3.5" />
                Bulk Issue Balance Credits ({pendingMatchedIds.length})
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={pendingMatchedIds.length === 0}
                onClick={() => {
                  bulkCompensateOutageClaims(
                    pendingMatchedIds,
                    "reversed",
                    `Reversed outage-triggered breaches and restored balances for ${serverCluster}.`,
                  );
                  toast({
                    title: "Breaches Reversed & Accounts Restored",
                    description: `Restored ${pendingMatchedIds.length} outage-affected account(s).`,
                  });
                }}
                className="h-8 gap-1.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Bulk Reverse Breaches &amp; Free Reset
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {/* Mobile 44px touch compensation claim cards */}
            <div className="space-y-3 p-4 md:hidden">
              {matchSummary.matched.length === 0 ? (
                <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                  No claims match the selected outage window.
                </div>
              ) : (
                matchSummary.matched.map((claim) => (
                  <div key={claim.claimId} className="rounded-xl border border-border bg-background p-3.5 shadow-xs space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{claim.traderName}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {claim.claimId} · {claim.accountId}
                        </p>
                      </div>
                      <Badge
                        variant={claim.status === "pending" ? "secondary" : "default"}
                        className="shrink-0 text-[10px] capitalize"
                      >
                        {claim.status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {claim.serverCluster} · {claim.fillTimestampIso}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        {formatCurrency(claim.claimedLossUsd, tenant.currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      {claim.breachTriggered ? (
                        <Badge variant="destructive" className="text-[10px]">
                          Breach Triggered
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px]">
                          SL Slippage Only
                        </Badge>
                      )}
                    </div>
                    {claim.status === "pending" ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          size="sm"
                          className="min-h-[44px] flex-1 gap-1.5 text-xs"
                          onClick={() => {
                            bulkCompensateOutageClaims(
                              [claim.claimId],
                              "credited",
                              `Mobile balance credit for ${claim.claimId} (${serverCluster}).`,
                            );
                            toast({
                              title: `Credited ${claim.traderName}`,
                              description: `Issued ${formatCurrency(claim.claimedLossUsd, tenant.currency)} balance credit.`,
                            });
                          }}
                        >
                          <Wallet className="h-4 w-4" /> Credit Loss
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          className="min-h-[44px] flex-1 gap-1.5 text-xs"
                          onClick={() => {
                            bulkCompensateOutageClaims(
                              [claim.claimId],
                              "reversed",
                              `Mobile breach reversal for ${claim.claimId} (${serverCluster}).`,
                            );
                            toast({
                              title: `Reversed ${claim.accountId}`,
                              description: "Outage-triggered breach reversed and account restored.",
                            });
                          }}
                        >
                          <RotateCcw className="h-4 w-4" /> Reverse Breach
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-start text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Claim &amp; Trader</th>
                    <th className="px-4 py-2.5">Server &amp; Fill Time</th>
                    <th className="px-4 py-2.5 text-end">Claimed Loss</th>
                    <th className="px-4 py-2.5">Breach Impact</th>
                    <th className="px-4 py-2.5 text-end">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {matchSummary.matched.map((claim) => (
                    <tr key={claim.claimId} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{claim.traderName}</div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">
                          {claim.claimId} · {claim.accountId}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div>{claim.serverCluster}</div>
                        <div className="text-muted-foreground">{claim.fillTimestampIso}</div>
                      </td>
                      <td className="px-4 py-3 text-end font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        {formatCurrency(claim.claimedLossUsd, tenant.currency)}
                      </td>
                      <td className="px-4 py-3">
                        {claim.breachTriggered ? (
                          <Badge variant="destructive" className="text-[10px]">
                            Breach Triggered
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            SL Slippage Only
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <Badge
                          variant={claim.status === "pending" ? "secondary" : "default"}
                          className="text-[10px] capitalize"
                        >
                          {claim.status}
                        </Badge>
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
