"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type PayoutSummaryStatus =
  | "eligible"
  | "ready"
  | "blocked"
  | "pending"
  | "processing"
  | "paid"
  | "warning";

export interface PayoutBlocker {
  id: string;
  label: string;
  detail?: string;
  href?: string;
  severity?: "hard" | "soft" | "warn";
}

export interface PayoutRuleItem {
  id: string;
  label: string;
  passed: boolean;
  value?: string;
  target?: string;
  detail?: string;
}

export type PayoutGateItem = PayoutRuleItem;
export type PayoutGateRule = PayoutRuleItem;
export type ComplianceRule = PayoutRuleItem;

export interface PayoutSummaryMetric {
  id: string;
  label: string;
  value: string;
  sublabel?: string;
  tone?: "positive" | "warning" | "negative" | "neutral";
}

export interface PayoutSlaState {
  targetHours: number;
  elapsedHours?: number;
  status: "on-track" | "at-risk" | "met" | "breached";
  label?: string;
}

export interface PayoutSummary {
  accountId?: string;
  status: PayoutSummaryStatus;
  eligible: boolean;
  withdrawableUsd: number;
  profitSplitPct: number;
  nextWindowLabel?: string;
  nextPayoutDate?: string;
  blockers: PayoutBlocker[];
  rules?: PayoutRuleItem[];
  metrics?: PayoutSummaryMetric[];
  sla?: PayoutSlaState;
}

export type PayoutSummaryData = PayoutSummary;
export type PayoutSummaryState = PayoutSummary;
export type PayoutSummaryValues = PayoutSummary;
export type PayoutProgress = PayoutSummary;
export type PayoutSnapshot = PayoutSummary;
export type PayoutReadiness = PayoutSummary;
export type PayoutEligibility = PayoutSummary;
export type PayoutSummaryItem = PayoutSummaryMetric;

export interface PayoutSummaryStripProps {
  summary?: PayoutSummary;
  accountId?: string;
  withdrawableUsd?: number;
  profitSplitPct?: number;
  eligible?: boolean;
  status?: PayoutSummaryStatus;
  nextWindowLabel?: string;
  blockers?: PayoutBlocker[];
  ctaHref?: string;
  ctaLabel?: string;
  compact?: boolean;
  className?: string;
}

export function derivePayoutSummary(input: Partial<PayoutSummary>): PayoutSummary {
  const blockers = input.blockers ?? [];
  const withdrawableUsd = input.withdrawableUsd ?? 0;
  const eligible = input.eligible ?? (blockers.length === 0 && withdrawableUsd > 0);
  const status: PayoutSummaryStatus =
    input.status ?? (eligible ? "eligible" : blockers.length > 0 ? "blocked" : "pending");
  return {
    accountId: input.accountId,
    status,
    eligible,
    withdrawableUsd,
    profitSplitPct: input.profitSplitPct ?? 80,
    nextWindowLabel: input.nextWindowLabel ?? "Next payout window open",
    nextPayoutDate: input.nextPayoutDate,
    blockers,
    rules: input.rules ?? [],
    metrics: input.metrics ?? [],
    sla: input.sla,
  };
}

export function formatPayoutSummary(summary: PayoutSummary): string {
  const formatted = `$${summary.withdrawableUsd.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  if (summary.eligible) {
    return `${formatted} eligible (${summary.profitSplitPct}% split)`;
  }
  const blockerCount = summary.blockers.length;
  return blockerCount > 0
    ? `${formatted} held — ${blockerCount} compliance check${blockerCount === 1 ? "" : "s"} pending`
    : `${formatted} pending window`;
}

function formatUsdAmount(amount: number): string {
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function PayoutSummaryStrip({
  summary,
  accountId,
  withdrawableUsd,
  profitSplitPct,
  eligible,
  status,
  nextWindowLabel,
  blockers,
  ctaHref = "/payout-request",
  ctaLabel = "Request Payout",
  compact = false,
  className = "",
}: PayoutSummaryStripProps) {
  const resolved = derivePayoutSummary({
    ...summary,
    accountId: accountId ?? summary?.accountId,
    withdrawableUsd: withdrawableUsd ?? summary?.withdrawableUsd,
    profitSplitPct: profitSplitPct ?? summary?.profitSplitPct,
    eligible: eligible ?? summary?.eligible,
    status: status ?? summary?.status,
    nextWindowLabel: nextWindowLabel ?? summary?.nextWindowLabel,
    blockers: blockers ?? summary?.blockers,
  });

  const isBlocked = resolved.status === "blocked" || resolved.blockers.length > 0;
  const isReady = resolved.eligible && !isBlocked;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
        isBlocked
          ? "border-amber-500/40 bg-amber-500/[0.06]"
          : isReady
            ? "border-emerald-500/35 bg-emerald-500/[0.05]"
            : "border-border bg-card"
      } ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
            isBlocked
              ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
              : isReady
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-border bg-muted/40 text-muted-foreground"
          }`}
        >
          {isBlocked ? (
            <AlertTriangle className="h-4 w-4" />
          ) : isReady ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <Wallet className="h-4 w-4" />
          )}
        </div>

        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground">
              {formatUsdAmount(resolved.withdrawableUsd)} Withdrawable
            </span>
            <Badge
              variant="outline"
              className={
                isBlocked
                  ? "border-amber-500/40 text-amber-700 dark:text-amber-400 text-[10px]"
                  : isReady
                    ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400 text-[10px]"
                    : "text-[10px]"
              }
            >
              {isBlocked
                ? `${resolved.blockers.length} Blocker${resolved.blockers.length === 1 ? "" : "s"}`
                : isReady
                  ? "Payout Eligible"
                  : "Pending Window"}
            </Badge>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3 w-3 text-primary" />
              {resolved.profitSplitPct}% Split
            </span>
          </div>

          {!compact ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="h-3 w-3 shrink-0" />
              <span>
                {isBlocked && resolved.blockers[0]
                  ? resolved.blockers[0].detail ?? resolved.blockers[0].label
                  : resolved.nextWindowLabel}
              </span>
            </p>
          ) : null}
        </div>
      </div>

      <Button variant={isReady ? "default" : "outline"} size="sm" asChild>
        <Link href={ctaHref}>
          {ctaLabel}
          <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
        </Link>
      </Button>
    </div>
  );
}

export default PayoutSummaryStrip;
