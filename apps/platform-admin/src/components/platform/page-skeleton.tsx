"use client";

import * as React from "react";
import { Inbox } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Reusable Platform Admin page loading skeleton for consistent loading states across fleet views.
 */
export function PlatformPageSkeleton({
  kpiCount = 4,
  rows = 5,
  className,
}: {
  kpiCount?: number;
  rows?: number;
  className?: string;
}) {
  return (
    <div aria-busy="true" aria-label="Loading platform console" className={cn("space-y-5 p-1", className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-60" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36" />
      </div>
      {kpiCount > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: kpiCount }).map((_, idx) => (
            <Skeleton key={idx} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : null}
      <div className="space-y-2.5 rounded-xl border border-border/70 bg-card p-4">
        {Array.from({ length: rows }).map((_, idx) => (
          <Skeleton key={idx} className="h-10 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}

/**
 * Reusable Platform Admin empty state for filtered tables & queues.
 */
export function PlatformEmptyState({
  title = "No matching records",
  description = "Adjust filters or wait for new fleet telemetry events.",
  action,
  className,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/15 px-6 py-10 text-center",
        className,
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <Inbox className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="max-w-md text-xs text-muted-foreground">{description}</p>
      {action ? <div className="mt-1.5">{action}</div> : null}
    </div>
  );
}
