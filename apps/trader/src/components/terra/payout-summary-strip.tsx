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
import {
  derivePayoutSummary,
  formatUsdAmount,
  type PayoutBlocker,
  type PayoutCriterion,
  type PayoutSummary,
  type PayoutSummaryStatus,
} from "./payout-summary-helpers";

export * from "./payout-summary-helpers";

export interface PayoutSummaryStripProps {
  summary?: PayoutSummary;
  criteria?: PayoutCriterion[];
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

export function PayoutSummaryStrip({
  summary,
  criteria,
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
    criteria: criteria ?? summary?.criteria,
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
          <ArrowUpRight className="ms-1.5 h-3.5 w-3.5" />
        </Link>
      </Button>
    </div>
  );
}

export default PayoutSummaryStrip;
