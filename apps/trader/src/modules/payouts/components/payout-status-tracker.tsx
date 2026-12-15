"use client";

import { CheckCircle2, ChevronRight, Clock, FastForward, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { advancePayoutStatus, type PayoutRecord } from "@/lib/trader-store";
import { useToast } from "@/hooks/use-toast";

const STAGES = [
  { id: "requested", label: "Requested" },
  { id: "under_review", label: "Risk Review" },
  { id: "approved", label: "Approved" },
  { id: "paid", label: "Paid" },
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

  const handleAdvance = () => {
    const updated = advancePayoutStatus(payout.id);
    if (!updated) return;
    toast({
      title: `Payout ${updated.id} → ${updated.status.replace("_", " ").toUpperCase()}`,
      description:
        updated.status === "paid"
          ? `Settlement complete via ${updated.methodLabel}.`
          : "Mock payout workflow advanced to the next stage.",
    });
  };

  if (payout.status === "rejected") {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1 text-xs font-semibold text-destructive">
        <XCircle className="h-3.5 w-3.5" />
        Rejected
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {STAGES.map((st, idx) => {
          const completed = idx < stageIdx || (idx === 3 && stageIdx === 3);
          const current = idx === stageIdx && stageIdx < 3;
          return (
            <div key={st.id} className="flex items-center gap-1.5">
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
              {idx < STAGES.length - 1 ? (
                <ChevronRight className="h-3 w-3 text-muted-foreground/50" />
              ) : null}
            </div>
          );
        })}

        {canAdvance ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAdvance}
            className={compact ? "h-6 px-2 text-[10px]" : "h-7 px-2.5 text-xs"}
          >
            <FastForward className="mr-1 h-3 w-3 text-primary" />
            Advance Mock Status
          </Button>
        ) : null}
      </div>
    </div>
  );
}
