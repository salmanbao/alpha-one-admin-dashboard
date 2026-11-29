"use client";

import { Info } from "lucide-react";

export function DemoDataBanner() {
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-50/70 px-4 py-1.5 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200 md:px-6"
    >
      <span className="flex items-center gap-1.5">
        <Info className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          <strong>Simulated demo environment</strong> — figures and queues are seeded fixtures persisted locally in your browser.
        </span>
      </span>
    </div>
  );
}

export function DemoDataStamp({ label = "Demo data" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-dashed border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
      <Info className="h-3 w-3" />
      {label}
    </span>
  );
}
