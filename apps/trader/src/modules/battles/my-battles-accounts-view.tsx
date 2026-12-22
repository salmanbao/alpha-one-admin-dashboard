"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Layers,
  Play,
  Trophy,
} from "lucide-react";
import {
  computeReturnPct,
  type BattleDemoAccount,
  type EffectiveBattlesPolicy,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatUsd } from "@/components/trader/shared";

function statusClass(status: BattleDemoAccount["status"]): string {
  switch (status) {
    case "ACTIVE":
      return "text-emerald-600 dark:text-emerald-400";
    case "STANDBY":
      return "text-amber-600 dark:text-amber-400";
    case "BREACHED":
      return "text-destructive";
    case "SETTLED":
      return "text-primary";
  }
}

export function MyBattlesAccountsView({
  demoAccounts,
  policy,
  onOpenTerminal,
}: {
  demoAccounts: BattleDemoAccount[];
  policy: EffectiveBattlesPolicy;
  onOpenTerminal: (accountCode: string) => void;
}) {
  const [filter, setFilter] = useState<"all" | "ACTIVE" | "STANDBY" | "SETTLED">("all");
  const [expandedCode, setExpandedCode] = useState<string | null>(null);

  const visible = demoAccounts.filter((a) =>
    filter === "all" ? true : a.status === filter,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            My Battles & Auto-Provisioned Demo Accounts
          </h2>
          <p className="text-xs text-muted-foreground">
            Every tournament or Arena match auto-provisions an isolated $10,000 BTL demo account with full trade audit receipts.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {(
            [
              { id: "all", label: `All (${demoAccounts.length})` },
              {
                id: "ACTIVE",
                label: `Active (${demoAccounts.filter((a) => a.status === "ACTIVE").length})`,
              },
              {
                id: "STANDBY",
                label: `Upcoming (${demoAccounts.filter((a) => a.status === "STANDBY").length})`,
              },
              {
                id: "SETTLED",
                label: `History (${demoAccounts.filter((a) => a.status === "SETTLED").length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                filter === tab.id
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
            <Layers className="h-7 w-7 opacity-60" />
            <p>No battle demo accounts in this view yet. Join a tournament or Arena duel to start.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((acc) => {
            const retPct = computeReturnPct(acc.equityUsd, acc.startingBalanceUsd);
            const isExpanded = expandedCode === acc.accountCode;
            return (
              <Card key={acc.accountCode}>
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-foreground">
                          {acc.accountCode}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <span className={`font-semibold uppercase ${statusClass(acc.status)}`}>
                          {acc.status}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <span className="text-muted-foreground">{acc.modeLabel}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-foreground">{acc.battleTitle}</h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setExpandedCode(isExpanded ? null : acc.accountCode)
                        }
                      >
                        <FileText className="mr-1.5 h-3.5 w-3.5" />
                        Audit Log ({acc.closedTrades.length})
                        {isExpanded ? (
                          <ChevronUp className="ml-1 h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="ml-1 h-3.5 w-3.5" />
                        )}
                      </Button>
                      {policy.subModules.battle_web_terminal && (
                        <Button
                          size="sm"
                          variant={acc.status === "ACTIVE" ? "default" : "secondary"}
                          onClick={() => onOpenTerminal(acc.accountCode)}
                        >
                          <Play className="mr-1.5 h-3.5 w-3.5" />
                          {acc.status === "ACTIVE" ? "Trade Now" : "Inspect Terminal"}
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 pt-0">
                  <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-muted/25 p-3 text-xs sm:grid-cols-5 font-mono tabular-nums">
                    <div>
                      <span className="font-sans text-muted-foreground">Equity</span>
                      <p className="text-sm font-semibold text-foreground">
                        {formatUsd(acc.equityUsd)}
                      </p>
                    </div>
                    <div>
                      <span className="font-sans text-muted-foreground">% Return</span>
                      <p
                        className={`text-sm font-semibold ${
                          retPct >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive"
                        }`}
                      >
                        {retPct >= 0 ? "+" : ""}
                        {retPct.toFixed(2)}%
                      </p>
                    </div>
                    <div>
                      <span className="font-sans text-muted-foreground">Live Rank</span>
                      <p className="flex items-center gap-1 text-sm font-semibold text-foreground">
                        <Trophy className="h-3.5 w-3.5 text-amber-500" />#{acc.currentRank} /{" "}
                        {acc.totalParticipants}
                      </p>
                    </div>
                    <div>
                      <span className="font-sans text-muted-foreground">Max DD Used</span>
                      <p className="text-sm font-semibold text-foreground">
                        {acc.maxIntradayDrawdownPct.toFixed(2)}% / {acc.maxAllowedDrawdownPct}%
                      </p>
                    </div>
                    <div>
                      <span className="font-sans text-muted-foreground">Trades / Min</span>
                      <p className="flex items-center gap-1 text-sm font-semibold text-foreground">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        {acc.closedTrades.length} / {acc.minTradesRequired}
                      </p>
                    </div>
                  </div>

                  {acc.settlementSummary && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3.5 py-2 text-xs font-mono tabular-nums">
                      <span className="font-sans font-medium text-foreground">
                        Settled Receipt · Final Rank #{acc.settlementSummary.finalRank}
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        Payout {formatUsd(acc.settlementSummary.payoutUsd)} · ELO{" "}
                        {acc.settlementSummary.eloDelta >= 0 ? "+" : ""}
                        {acc.settlementSummary.eloDelta} · +{acc.settlementSummary.seasonPointsEarned} Season Pts
                      </span>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="rounded-lg border border-border">
                      <div className="border-b border-border bg-muted/30 px-3.5 py-2 text-xs font-semibold text-muted-foreground">
                        Closed Position Audit Log — {acc.accountCode}
                      </div>
                      {acc.closedTrades.length === 0 ? (
                        <div className="px-3.5 py-5 text-center text-xs text-muted-foreground">
                          No closed trades recorded yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-border">
                          {acc.closedTrades.map((tr) => (
                            <div
                              key={tr.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs font-mono tabular-nums"
                            >
                              <span>
                                <strong>{tr.symbol}</strong> {tr.side} {tr.volumeLots} lots (
                                {tr.entryPrice} → {tr.exitPrice})
                              </span>
                              <span className="text-muted-foreground">
                                {tr.holdSeconds}s · {tr.closeReason.replace("_", " ")}
                              </span>
                              <span
                                className={`font-semibold ${
                                  tr.realizedPnlUsd >= 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-destructive"
                                }`}
                              >
                                {tr.realizedPnlUsd >= 0 ? "+" : ""}
                                {formatUsd(tr.realizedPnlUsd)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
