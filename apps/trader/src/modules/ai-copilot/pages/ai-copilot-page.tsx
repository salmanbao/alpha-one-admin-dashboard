"use client";

import Link from "next/link";
import { AlertTriangle, ArrowUpRight, ShieldAlert } from "lucide-react";
import { evaluateNewsBlackout } from "@pfaas/platform-core/trader-math";
import { AiCopilotSurface } from "@pfaas/ui/ai-copilot-surface";
import { Button } from "@/components/ui/button";
import { useTraderCopilotSurfaceProps } from "@/lib/ai-copilot-hook";
import {
  ECONOMIC_CALENDAR_EVENTS,
  getActiveAccount,
  useTraderStore,
} from "@/lib/trader-store";

export function TraderAiCopilotPage() {
  const surfaceProps = useTraderCopilotSurfaceProps();
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const newsAlert = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
  const isBreached = active.status === "breached" || active.phase === "breached";
  const isFunded = active.phase === "funded";

  return (
    <div className="space-y-4">
      {isBreached ? (
        <div className="flex flex-col gap-2.5 rounded-lg border border-destructive/40 bg-destructive/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-xs">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div>
              <div className="font-semibold text-destructive">
                Account {active.id} is Breached — New Orders Disabled
              </div>
              <p className="text-muted-foreground">
                {active.breachReason ??
                  "Ask the assistant to explain what caused the breach, or switch to an active account before placing trades."}
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" asChild className="shrink-0">
            <Link href="/account-breach">
              View Breach Report
              <ArrowUpRight className="ms-1 h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      ) : null}

      {newsAlert.restrictedActive && newsAlert.activeEvent ? (
        <div
          className={`flex flex-col gap-2 rounded-lg border px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between ${
            isFunded
              ? "border-destructive/40 bg-destructive/[0.05]"
              : "border-amber-500/35 bg-amber-500/[0.06]"
          }`}
        >
          <div className="flex items-center gap-2 text-xs">
            <AlertTriangle
              className={`h-4 w-4 shrink-0 ${
                isFunded ? "text-destructive" : "text-amber-600 dark:text-amber-400"
              }`}
            />
            <span>
              <span
                className={`font-semibold ${
                  isFunded ? "text-destructive" : "text-amber-700 dark:text-amber-300"
                }`}
              >
                {isFunded ? "Funded news blackout" : "High-impact news soon"}
              </span>
              <span aria-hidden="true" className="mx-1.5 text-muted-foreground">·</span>
              <strong>
                {newsAlert.activeEvent.currency} {newsAlert.activeEvent.title}
              </strong>{" "}
              in <strong className="font-mono tabular-nums">{newsAlert.activeEvent.minutesUntil} min</strong> —{" "}
              {isFunded
                ? "new orders on affected instruments are blocked within 5 minutes of this release."
                : "evaluation accounts can still trade, so watch for wider spreads."}
            </span>
          </div>
          <Link
            href="/economic-calendar"
            className="inline-flex shrink-0 items-center text-xs font-medium text-primary hover:underline"
          >
            Economic Calendar
            <ArrowUpRight className="ms-1 h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      <AiCopilotSurface {...surfaceProps} />
    </div>
  );
}
