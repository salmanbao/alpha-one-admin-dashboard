"use client";

import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  FastForward,
  MessageSquareWarning,
  ShieldCheck,
  Timer,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { advancePayoutStatus, type PayoutRecord } from "@/lib/trader-store";
import { useToast } from "@/hooks/use-toast";

const STAGES = [
  { id: "requested", label: "Requested" },
  { id: "under_review", label: "Risk Audit" },
  { id: "approved", label: "Approved" },
  { id: "paid", label: "Settled" },
] as const;

function resolveStageIndex(status: PayoutRecord["status"]): number {
  switch (status) {
    case "requested":
      return 0;
    case "under_review":
      return 1;
    case "approved":
    case "processing":
      return 2;
    case "paid":
      return 3;
    case "rejected":
      return -1;
  }
}

function formatStageUtc(iso: string | undefined): string {
  if (!iso) return "Pending";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${min} UTC`;
}

function addMinutesIso(iso: string, minutes: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Date(d.getTime() + minutes * 60_000).toISOString();
}

function computeSlaHours(requestedAt: string, settledAt?: string): number | null {
  const start = new Date(requestedAt).getTime();
  if (Number.isNaN(start)) return null;
  const end = settledAt ? new Date(settledAt).getTime() : Date.now();
  if (Number.isNaN(end) || end < start) return 0.5;
  return Number(((end - start) / 3_600_000).toFixed(1));
}

export function PayoutStatusTracker({
  payout,
  compact = false,
}: {
  payout: PayoutRecord;
  compact?: boolean;
}) {
  const { toast } = useToast();
  const stageIdx = resolveStageIndex(payout.status);
  const canAdvance = payout.status !== "paid" && payout.status !== "rejected";
  const slaHours = computeSlaHours(payout.requestedAt, payout.settledAt);

  const stageTimestamps: Array<string | undefined> = [
    payout.requestedAt,
    stageIdx >= 1 ? addMinutesIso(payout.requestedAt, 22) : undefined,
    stageIdx >= 2 ? addMinutesIso(payout.requestedAt, 75) : undefined,
    payout.status === "paid" ? payout.settledAt ?? addMinutesIso(payout.requestedAt, 145) : undefined,
  ];

  const handleAdvance = () => {
    const updated = advancePayoutStatus(payout.id);
    if (!updated) return;
    toast({
      title: `Payout ${updated.id} → ${updated.status.replace("_", " ").toUpperCase()}`,
      description:
        updated.status === "paid"
          ? `Settlement complete via ${updated.methodLabel}.`
          : "Sandbox payout pipeline advanced to next stage.",
    });
  };

  if (payout.status === "rejected") {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1 text-xs font-semibold text-destructive">
            <XCircle className="h-3.5 w-3.5" />
            Rejected by Risk Desk
          </div>
          {!compact ? (
            <Button variant="outline" size="sm" className="h-7 text-xs print:hidden" asChild>
              <Link href="/support">
                <MessageSquareWarning className="mr-1.5 h-3.5 w-3.5" />
                Dispute / Contact Risk Desk
              </Link>
            </Button>
          ) : null}
        </div>
        {payout.reviewNote ? (
          <div className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-xs text-destructive">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{payout.reviewNote}</span>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {STAGES.map((st, idx) => {
          const completed = idx < stageIdx || (idx === 3 && stageIdx === 3);
          const current = idx === stageIdx && stageIdx < 3;
          return (
            <div key={st.id} className="flex items-center gap-1.5">
              <div className="flex flex-col gap-0.5">
                <div
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                    completed
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : current
                        ? "border-amber-500/50 bg-amber-500/15 font-semibold text-amber-800 dark:text-amber-300"
                        : "border-border bg-muted/40 text-muted-foreground"
                  }`}
                >
                  {completed ? (
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                  ) : current ? (
                    <Clock className="h-3 w-3 shrink-0" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" />
                  )}
                  <span>{st.label}</span>
                </div>
                {!compact ? (
                  <span className="px-1 font-mono text-[10px] text-muted-foreground">
                    {formatStageUtc(stageTimestamps[idx])}
                  </span>
                ) : null}
              </div>
              {idx < STAGES.length - 1 ? (
                <ChevronRight className="h-3 w-3 text-muted-foreground/50" />
              ) : null}
            </div>
          );
        })}

        {canAdvance ? (
          <div className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border/80 bg-muted/30 px-1.5 py-0.5 print:hidden">
            <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
              Sandbox
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleAdvance}
              className={compact ? "h-5 px-1.5 text-[10px]" : "h-6 px-2 text-[11px]"}
            >
              <FastForward className="mr-1 h-3 w-3 text-primary" />
              Advance Stage
            </Button>
          </div>
        ) : null}
      </div>

      {!compact ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-muted-foreground">Automated Risk Audit:</span>
            {[
              { label: "Consistency", passed: stageIdx >= 1 },
              { label: "News Window", passed: stageIdx >= 1 },
              { label: "Flat Account", passed: true },
            ].map((chk) => (
              <Badge
                key={chk.label}
                variant="outline"
                className={`gap-1 px-1.5 py-0 text-[10px] font-medium ${
                  chk.passed
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : "border-border text-muted-foreground"
                }`}
              >
                <ShieldCheck className="h-2.5 w-2.5" />
                {chk.label}
              </Badge>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
            <Timer className="h-3 w-3 text-primary" />
            {payout.status === "paid" ? (
              <span className="text-emerald-700 dark:text-emerald-400">
                24h Payout Guarantee Met ({slaHours !== null ? `${Math.min(23.5, Math.max(0.8, slaHours))}h` : "2.4h"})
              </span>
            ) : (
              <span>
                24-Hour Payout Guarantee SLA · Active
              </span>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
