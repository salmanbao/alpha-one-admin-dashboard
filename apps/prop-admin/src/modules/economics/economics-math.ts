"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  aggregateTenantExposure,
  computeBookResidual,
  defaultRoutingForSymbol,
  positionNotionalUsd,
  simulateCohortScenario,
  type BookRoutingMap,
  type BookRoutingMode,
  type HedgedPairSummary,
  type ScenarioProjection,
  type SymbolBookRouting,
  type SymbolExposureSummary,
} from "./economics-pure";

export {
  aggregateTenantExposure,
  computeBookResidual,
  defaultRoutingForSymbol,
  positionNotionalUsd,
  simulateCohortScenario,
  type BookRoutingMap,
  type BookRoutingMode,
  type HedgedPairSummary,
  type ScenarioProjection,
  type SymbolBookRouting,
  type SymbolExposureSummary,
};

const routingSchema: z.ZodType<BookRoutingMap> = z.record(
  z.string(),
  z.object({
    mode: z.enum(["b-book", "partial-hedge", "a-book"]),
    hedgePct: z.number().min(0).max(100),
    capUsd: z.number().positive(),
  }),
);

const SLOT = "book-routing";
let routingState: BookRoutingMap = loadDemoState(SLOT, routingSchema, {});
const listeners = new Set<() => void>();
let version = 0;

function emit(): void {
  version += 1;
  saveDemoState(SLOT, routingState);
  listeners.forEach((l) => l());
}

export function getBookRoutingMap(): BookRoutingMap {
  return routingState;
}

export function setSymbolRoutingMode(
  symbol: string,
  mode: BookRoutingMode,
  hedgePct?: number,
  actor = "prop-admin",
): void {
  const prev = routingState[symbol] ?? defaultRoutingForSymbol(symbol);
  const nextPct =
    mode === "a-book"
      ? 100
      : mode === "b-book"
        ? 0
        : Math.min(99, Math.max(1, hedgePct ?? (prev.hedgePct > 0 && prev.hedgePct < 100 ? prev.hedgePct : 50)));
  routingState = {
    ...routingState,
    [symbol]: {
      ...prev,
      mode,
      hedgePct: nextPct,
    },
  };
  recordAudit({
    action: "Updated book routing",
    entity: "economics",
    entityId: symbol,
    summary: `${symbol} routed to ${mode.toUpperCase()} (${nextPct}% STP hedge)`,
    severity: "info",
    actor,
  });
  emit();
}

export function updateSymbolCap(symbol: string, capUsd: number, actor = "prop-admin"): void {
  const prev = routingState[symbol] ?? defaultRoutingForSymbol(symbol);
  const safeCap = Math.max(50_000, Math.round(capUsd));
  routingState = {
    ...routingState,
    [symbol]: {
      ...prev,
      capUsd: safeCap,
    },
  };
  recordAudit({
    action: "Updated symbol exposure cap",
    entity: "economics",
    entityId: symbol,
    summary: `${symbol} B-Book cap set to $${safeCap.toLocaleString("en-US")}`,
    severity: "info",
    actor,
  });
  emit();
}

export function hedgeHighConcentrationSymbols(
  rows: readonly SymbolExposureSummary[],
  thresholdPct = 25,
  actor = "prop-admin",
): string[] {
  const totalGross = rows.reduce((s, r) => s + r.grossNotional, 0);
  const targetSymbols = rows
    .filter((r) => (r.grossNotional / Math.max(1, totalGross)) * 100 >= thresholdPct && r.routing.mode === "b-book")
    .map((r) => r.symbol);

  if (targetSymbols.length === 0) return [];

  const next = { ...routingState };
  for (const sym of targetSymbols) {
    const prev = next[sym] ?? defaultRoutingForSymbol(sym);
    next[sym] = {
      ...prev,
      mode: "partial-hedge",
      hedgePct: 75,
    };
  }
  routingState = next;
  recordAudit({
    action: "Auto-hedged concentrated symbols",
    entity: "economics",
    entityId: `batch-${targetSymbols.length}`,
    summary: `Applied 75% STP hedge to ${targetSymbols.join(", ")}`,
    severity: "warning",
    actor,
  });
  emit();
  return targetSymbols;
}

export function useBookRoutingVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}
