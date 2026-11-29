"use client";

import { AlertTriangle, ShieldCheck, TrendingDown, TrendingUp } from "lucide-react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { Badge } from "../ui/badge";
import { Progress } from "../ui/progress";
import { cn } from "../../lib/utils";

export interface PayoutTraderRisk {
  traderId: string;
  riskScore: number;
  riskTrend: "improving" | "stable" | "deteriorating";
  breaches: {
    total: number;
    open: number;
    critical: number;
    warning: number;
    recent: Array<{
      type: string;
      severity: string;
      triggeredAt: string;
      status: string;
    }>;
  };
  accountHealth: {
    equity: number;
    balance: number;
    dailyLossLimit: number;
    maxDrawdownLimit: number;
    dailyLossUsed: number;
    maxDrawdownUsed: number;
    consistencyScore: number;
  };
}

export function payoutRiskBandLabel(score: number): string {
  if (score < 25) return "Critical risk";
  if (score < 50) return "High risk";
  if (score < 70) return "Moderate risk";
  if (score < 85) return "Low risk";
  return "Very low risk";
}

export function RiskContextPanel({
  risk,
  currency = "USD",
}: {
  risk?: PayoutTraderRisk;
  currency?: string;
}) {
  if (!risk) return null;

  const dailyPct =
    risk.accountHealth.dailyLossLimit > 0
      ? Math.min(
          100,
          Math.round(
            (risk.accountHealth.dailyLossUsed / risk.accountHealth.dailyLossLimit) * 100,
          ),
        )
      : 0;
  const maxDdPct =
    risk.accountHealth.maxDrawdownLimit > 0
      ? Math.min(
          100,
          Math.round(
            (risk.accountHealth.maxDrawdownUsed / risk.accountHealth.maxDrawdownLimit) * 100,
          ),
        )
      : 0;

  const toneClass =
    risk.riskScore < 35
      ? "border-destructive/40 bg-destructive/5 text-destructive"
      : risk.riskScore < 65
        ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";

  return (
    <div className={cn("space-y-2.5 rounded-lg border p-3 text-xs", toneClass)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold">
          {risk.riskScore < 50 ? (
            <AlertTriangle className="h-3.5 w-3.5" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" />
          )}
          <span>
            {payoutRiskBandLabel(risk.riskScore)} · {risk.riskScore}/100
          </span>
        </div>
        <Badge variant="outline" className="gap-1 text-[10px] capitalize">
          {risk.riskTrend === "improving" ? (
            <TrendingUp className="h-3 w-3" />
          ) : risk.riskTrend === "deteriorating" ? (
            <TrendingDown className="h-3 w-3" />
          ) : null}
          {risk.riskTrend}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-2 text-foreground">
        <div className="rounded bg-background/80 p-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-muted-foreground">Daily loss used</span>
            <span className="font-medium tabular-nums">{dailyPct}%</span>
          </div>
          <Progress value={dailyPct} className="mt-1 h-1.5" />
        </div>
        <div className="rounded bg-background/80 p-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-muted-foreground">Max DD used</span>
            <span className="font-medium tabular-nums">{maxDdPct}%</span>
          </div>
          <Progress value={maxDdPct} className="mt-1 h-1.5" />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>
          Equity:{" "}
          <strong className="text-foreground">
            {formatCurrencyValue(risk.accountHealth.equity, currency)}
          </strong>{" "}
          / {formatCurrencyValue(risk.accountHealth.balance, currency)}
        </span>
        <span>
          Breaches: <strong className="text-foreground">{risk.breaches.open}</strong> open (
          {risk.breaches.total} total) · Consistency{" "}
          <strong className="text-foreground">
            {risk.accountHealth.consistencyScore}%
          </strong>
        </span>
      </div>
    </div>
  );
}
