"use client";

/**
 * Appeals queue — R9 W1 Part B5/B6 (UC-O1 operator verdicts, UC-O9
 * support escalation).
 *
 * The trader files an outage claim (trader `lib/appeals/claims-store`,
 * event `appeal.claim-submitted`); this module is the operator's named
 * consumer of that event — it projects claims into Appeal rows for the
 * `appeals-queue` view and closes the loop:
 *
 *   escalateTicketToAppeal()  support ticket → breach-dispute appeal
 *     (ticket subject/body as initial notes; optional link to an open
 *     hard-breach alert carries rule + threshold + observed into the
 *     evidence packet). Audits BOTH sides (support-ticket row + appeal
 *     row) and emits `appeal.claim-submitted`.
 *
 *   decideAppeal()            accept/reject — persists the decided row
 *     (evidence snapshot frozen at decision time, R10), `recordAudit`s,
 *     emits `appeal.accepted` / `appeal.rejected`. Accepting also
 *     reverses the linked breach (or the account's open hard-breach):
 *     `reverseBreach()` in risk-rules-store clears the alert + risk case
 *     and emits `breach.reversed`.
 *
 * Read model: `projectAppeals(log)` merges
 *   1. `appeal.claim-submitted` events   → base rows (status "open")
 *   2. `appeal.accepted`/`rejected` events → verdict overlay
 *   3. persisted rows (decided + escalated) → win (evidence snapshot)
 * so the queue and the trader's claim list — which reads the same log —
 * can never disagree. Persisted under `pfaas:demo:appeals` (R10).
 *
 * Named consumers of every emitted event (rule 7):
 *   appeal.claim-submitted → this projection (queue rows) + trader inbox
 *                            bridge (escalation notice / own-claim receipt)
 *   appeal.accepted/rejected → this projection + trader inbox bridge
 *                            (verdict receipt with the reason)
 *   breach.reversed        → trader inbox bridge + risk alert detail
 */

import { useMemo, useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  emitLifecycle,
  readLifecycleLog,
  useLifecycleLog,
  type LifecycleEvent,
} from "@pfaas/lifecycle";
import {
  decideSharedTraderAppeal,
  getSharedAppealsVersion,
  listSharedTraderAppeals,
  subscribeSharedAppeals,
} from "@pfaas/platform-core";
import { getRiskAlerts, reverseBreach, type RiskAlert } from "@/lib/risk-rules-store";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type AppealKind = "outage-claim" | "breach-dispute";
export type AppealStatus = "open" | "under-review" | "accepted" | "rejected";
export type AppealVerdict = "accepted" | "rejected";

export interface LiquidatedPositionSnapshot {
  ticket: string;
  symbol: string;
  side: "buy" | "sell";
  lots: number;
  entryPrice: number;
  liquidationPrice: number;
  pnlUsd: number;
}

export interface BreachTickPoint {
  ts: string;
  equity: number;
  floor: number;
  price: number;
  isTrigger?: boolean;
}

export interface TraderAttachment {
  id: string;
  name: string;
  kind: "screenshot" | "log" | "statement";
  size: string;
}

export interface BreachTelemetrySnapshot {
  triggerTickPrice: number;
  equityAtBreach: number;
  drawdownFloor: number;
  symbol: string;
  bridgeLatencyMs: number;
  slippagePips: number;
  openPositionsAtLiquidation: LiquidatedPositionSnapshot[];
  tickSeries: BreachTickPoint[];
  traderClaimNotes: string;
  traderAttachments: TraderAttachment[];
}

export interface AppealEvidence {
  ruleId?: string;
  threshold?: number;
  observed?: number;
  /** Linked risk alert — accepted verdicts reverse it (or its account's). */
  breachAlertId?: string;
  tradeRefs: string[];
  window?: { from: string; to: string };
  breachSnapshot?: BreachTelemetrySnapshot;
}

export interface Appeal {
  id: string;
  traderId: string;
  accountId: string;
  kind: AppealKind;
  status: AppealStatus;
  evidence: AppealEvidence;
  /** Initial notes (escalation carries the ticket subject/body). */
  notes?: string;
  verdictReason?: string;
  openedAt: string;
  decidedAt?: string;
}

interface AppealsState {
  /** Decided + escalated rows — full snapshots (evidence frozen). */
  appeals: Record<string, Appeal>;
}

/* ------------------------------------------------------------------ */
/* Schema                                                              */
/* ------------------------------------------------------------------ */

const breachSnapshotSchema = z.object({
  triggerTickPrice: z.number(),
  equityAtBreach: z.number(),
  drawdownFloor: z.number(),
  symbol: z.string(),
  bridgeLatencyMs: z.number(),
  slippagePips: z.number(),
  openPositionsAtLiquidation: z.array(
    z.object({
      ticket: z.string(),
      symbol: z.string(),
      side: z.enum(["buy", "sell"]),
      lots: z.number(),
      entryPrice: z.number(),
      liquidationPrice: z.number(),
      pnlUsd: z.number(),
    }),
  ),
  tickSeries: z.array(
    z.object({
      ts: z.string(),
      equity: z.number(),
      floor: z.number(),
      price: z.number(),
      isTrigger: z.boolean().optional(),
    }),
  ),
  traderClaimNotes: z.string(),
  traderAttachments: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(["screenshot", "log", "statement"]),
      size: z.string(),
    }),
  ),
});

const evidenceSchema = z.object({
  ruleId: z.string().optional(),
  threshold: z.number().optional(),
  observed: z.number().optional(),
  breachAlertId: z.string().optional(),
  tradeRefs: z.array(z.string()),
  window: z.object({ from: z.string(), to: z.string() }).optional(),
  breachSnapshot: breachSnapshotSchema.optional(),
});

const appealSchema = z.object({
  id: z.string().min(1),
  traderId: z.string(),
  accountId: z.string(),
  kind: z.enum(["outage-claim", "breach-dispute"]),
  status: z.enum(["open", "under-review", "accepted", "rejected"]),
  evidence: evidenceSchema,
  notes: z.string().optional(),
  verdictReason: z.string().optional(),
  openedAt: z.string().min(1),
  decidedAt: z.string().optional(),
});

const stateSchema = z.object({ appeals: z.record(z.string(), appealSchema) });

const SLOT = "appeals";

/* ------------------------------------------------------------------ */
/* Seeded demo breach appeals (with rich tick/trade telemetry)         */
/* ------------------------------------------------------------------ */

const hoursAgoIso = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

const SEED_APPEALS: Appeal[] = [
  {
    id: "APL-2026-101",
    traderId: "Liam Smith",
    accountId: "MT5-882049",
    kind: "breach-dispute",
    status: "open",
    openedAt: hoursAgoIso(2),
    notes: "Claims XAUUSD spread widened 18 pips during NY rollover causing phantom daily loss breach despite stop-loss at 2644.50.",
    evidence: {
      ruleId: "daily-loss-5pct",
      threshold: 5.0,
      observed: 5.18,
      tradeRefs: ["TRD-994012", "TRD-994015"],
      window: { from: hoursAgoIso(4), to: hoursAgoIso(3) },
      breachSnapshot: {
        triggerTickPrice: 2641.82,
        equityAtBreach: 94820,
        drawdownFloor: 95000,
        symbol: "XAUUSD",
        bridgeLatencyMs: 312,
        slippagePips: 14.8,
        openPositionsAtLiquidation: [
          { ticket: "#994012", symbol: "XAUUSD", side: "buy", lots: 3.5, entryPrice: 2652.1, liquidationPrice: 2641.82, pnlUsd: -3598 },
          { ticket: "#994015", symbol: "XAUUSD", side: "buy", lots: 2.0, entryPrice: 2649.8, liquidationPrice: 2641.82, pnlUsd: -1596 },
        ],
        tickSeries: [
          { ts: "21:58:10", equity: 96940, floor: 95000, price: 2648.4 },
          { ts: "21:58:42", equity: 96420, floor: 95000, price: 2646.9 },
          { ts: "21:59:15", equity: 95810, floor: 95000, price: 2645.1 },
          { ts: "21:59:48", equity: 95220, floor: 95000, price: 2643.8 },
          { ts: "22:00:02", equity: 94820, floor: 95000, price: 2641.82, isTrigger: true },
          { ts: "22:00:19", equity: 95740, floor: 95000, price: 2645.4 },
        ],
        traderClaimNotes:
          "My stop-loss was set at 2644.50 which would have kept my daily loss at -$3,840 (3.84%). At 22:00:02 UTC rollover the LD4 bridge spiked 312ms and filled 14.8 pips below my stop, then immediately snapped back to 2645.40.",
        traderAttachments: [
          { id: "att-1", name: "mt5_journal_2200_utc.log", kind: "log", size: "48 KB" },
          { id: "att-2", name: "xauusd_tick_spike_capture.png", kind: "screenshot", size: "1.2 MB" },
        ],
      },
    },
  },
  {
    id: "APL-2026-102",
    traderId: "Emma Garcia",
    accountId: "MT5-882118",
    kind: "outage-claim",
    status: "open",
    openedAt: hoursAgoIso(6),
    notes: "DXTrade web terminal disconnected for 4 minutes during US CPI release; unable to close NAS100 short before trailing floor hit.",
    evidence: {
      ruleId: "trailing-max-dd-8pct",
      threshold: 8.0,
      observed: 8.42,
      tradeRefs: ["TRD-994221"],
      window: { from: hoursAgoIso(8), to: hoursAgoIso(7) },
      breachSnapshot: {
        triggerTickPrice: 20488.5,
        equityAtBreach: 47790,
        drawdownFloor: 48000,
        symbol: "NAS100",
        bridgeLatencyMs: 640,
        slippagePips: 22.5,
        openPositionsAtLiquidation: [
          { ticket: "#994221", symbol: "NAS100", side: "sell", lots: 4.0, entryPrice: 20362.0, liquidationPrice: 20488.5, pnlUsd: -4210 },
        ],
        tickSeries: [
          { ts: "12:29:40", equity: 50620, floor: 48000, price: 20351.0 },
          { ts: "12:30:01", equity: 49410, floor: 48000, price: 20402.5 },
          { ts: "12:30:18", equity: 48520, floor: 48000, price: 20445.0 },
          { ts: "12:30:45", equity: 47790, floor: 48000, price: 20488.5, isTrigger: true },
          { ts: "12:31:20", equity: 48310, floor: 48000, price: 20460.0 },
        ],
        traderClaimNotes:
          "Clicked 'Close Position' three times between 12:30:05 and 12:30:32 UTC but received HTTP 504 Gateway Timeout from DXTrade bridge. Attached browser HAR log and screen recording frame.",
        traderAttachments: [
          { id: "att-3", name: "dxtrade_504_timeout.png", kind: "screenshot", size: "890 KB" },
          { id: "att-4", name: "network_har_1230utc.log", kind: "log", size: "214 KB" },
        ],
      },
    },
  },
  {
    id: "APL-2026-103",
    traderId: "Noah Khan",
    accountId: "MT5-882205",
    kind: "breach-dispute",
    status: "open",
    openedAt: hoursAgoIso(14),
    notes: "Disputes max drawdown breach on EURUSD claiming equity watermark should be EOD Balance, not Intraday Floating Equity.",
    evidence: {
      ruleId: "intraday-trailing-dd-10pct",
      threshold: 10.0,
      observed: 10.35,
      tradeRefs: ["TRD-993810", "TRD-993814"],
      breachSnapshot: {
        triggerTickPrice: 1.0742,
        equityAtBreach: 93650,
        drawdownFloor: 94000,
        symbol: "EURUSD",
        bridgeLatencyMs: 14,
        slippagePips: 0.4,
        openPositionsAtLiquidation: [
          { ticket: "#993810", symbol: "EURUSD", side: "buy", lots: 8.0, entryPrice: 1.0815, liquidationPrice: 1.0742, pnlUsd: -5840 },
          { ticket: "#993814", symbol: "GBPUSD", side: "buy", lots: 3.0, entryPrice: 1.2692, liquidationPrice: 1.2631, pnlUsd: -1830 },
        ],
        tickSeries: [
          { ts: "09:15:00", equity: 104000, floor: 94000, price: 1.0842 },
          { ts: "10:02:00", equity: 100800, floor: 94000, price: 1.0804 },
          { ts: "11:18:00", equity: 97400, floor: 94000, price: 1.0778 },
          { ts: "13:05:00", equity: 94900, floor: 94000, price: 1.0754 },
          { ts: "14:22:11", equity: 93650, floor: 94000, price: 1.0742, isTrigger: true },
        ],
        traderClaimNotes:
          "My closed balance never went above $100,000 — the $104,000 peak was unrealized floating profit at 09:15. I thought my max floor was $90,000.",
        traderAttachments: [
          { id: "att-5", name: "account_statement_882205.pdf", kind: "statement", size: "320 KB" },
        ],
      },
    },
  },
  {
    id: "APL-2026-104",
    traderId: "Olivia Silva",
    accountId: "MT5-882311",
    kind: "breach-dispute",
    status: "accepted",
    openedAt: hoursAgoIso(36),
    decidedAt: hoursAgoIso(29),
    verdictReason: "Confirmed LP bad tick on US30 (185pt off-market print from Bridge B). Breach reversed and $2,410 loss credited.",
    notes: "Off-market wick on US30 triggered stop-out while spot index never traded below 42,110.",
    evidence: {
      ruleId: "daily-loss-5pct",
      threshold: 5.0,
      observed: 5.45,
      tradeRefs: ["TRD-992901"],
      breachSnapshot: {
        triggerTickPrice: 41925.0,
        equityAtBreach: 94550,
        drawdownFloor: 95000,
        symbol: "US30",
        bridgeLatencyMs: 428,
        slippagePips: 185.0,
        openPositionsAtLiquidation: [
          { ticket: "#992901", symbol: "US30", side: "buy", lots: 2.0, entryPrice: 42195.0, liquidationPrice: 41925.0, pnlUsd: -5400 },
        ],
        tickSeries: [
          { ts: "15:11:00", equity: 99120, floor: 95000, price: 42150.0 },
          { ts: "15:11:30", equity: 98840, floor: 95000, price: 42136.0 },
          { ts: "15:11:44", equity: 94550, floor: 95000, price: 41925.0, isTrigger: true },
          { ts: "15:11:46", equity: 98910, floor: 95000, price: 42140.0 },
        ],
        traderClaimNotes:
          "Single-second bad tick to 41,925 on US30 that never printed on CME YM futures or TradingView Dow CFD.",
        traderAttachments: [
          { id: "att-6", name: "cme_ym_comparison.png", kind: "screenshot", size: "1.5 MB" },
        ],
      },
    },
  },
];

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

let state: AppealsState = loadDemoState(SLOT, stateSchema, { appeals: {} });
let version = 0;
const listeners = new Set<() => void>();

function notify(): void {
  version += 1;
  listeners.forEach((l) => l());
}

function persist(): void {
  saveDemoState(SLOT, state);
}

/* ------------------------------------------------------------------ */
/* Projection (shared log → appeal rows)                               */
/* ------------------------------------------------------------------ */

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v ? v : undefined;
}

/** `appeal.claim-submitted` → base Appeal row (trader claim or escalation). */
function baseFromEvent(e: LifecycleEvent): Appeal | null {
  if (e.name !== "appeal.claim-submitted") return null;
  const p = (e.payload ?? {}) as Record<string, unknown>;
  const id = str(p.claimId) ?? e.entity?.id ?? "";
  if (!id) return null;
  const accountId = str(p.accountId) ?? "";
  const windowFrom = str(p.windowFrom);
  const windowTo = str(p.windowTo);
  return {
    id,
    traderId: str(p.traderId) ?? accountId,
    accountId,
    kind: p.kind === "breach-dispute" ? "breach-dispute" : "outage-claim",
    status: "open",
    evidence: {
      ruleId: str(p.ruleId),
      threshold: num(p.threshold),
      observed: num(p.observed),
      breachAlertId: str(p.breachAlertId),
      tradeRefs: Array.isArray(p.tradeRefs) ? p.tradeRefs.map(String) : [],
      window: windowFrom && windowTo ? { from: windowFrom, to: windowTo } : undefined,
    },
    notes: str(p.notes) ?? str(p.description),
    openedAt: e.at,
  };
}

/** `appeal.accepted` / `appeal.rejected` → verdict overlay. */
function verdictFromEvent(
  e: LifecycleEvent,
): { id: string; status: AppealStatus; verdictReason: string; decidedAt: string } | null {
  if (e.name !== "appeal.accepted" && e.name !== "appeal.rejected") return null;
  const p = (e.payload ?? {}) as Record<string, unknown>;
  const id = str(p.appealId) ?? e.entity?.id ?? "";
  if (!id) return null;
  return {
    id,
    status: e.name === "appeal.accepted" ? "accepted" : "rejected",
    verdictReason: str(p.verdictReason) ?? "",
    decidedAt: e.at,
  };
}

/**
 * Derive the queue from the shared lifecycle log. Takes the log as an
 * argument so hooks derive from the `useLifecycleLog` snapshot.
 */
export function projectAppeals(log: LifecycleEvent[]): Appeal[] {
  const byId = new Map<string, Appeal>();

  // 0. rich seeded demo appeals so the split-view is immediately testable
  for (const seed of SEED_APPEALS) {
    byId.set(seed.id, seed);
  }

  // 0b. shared cross-app trader appeals (`pfaas:demo:shared-appeals`)
  for (const sa of listSharedTraderAppeals()) {
    byId.set(sa.id, {
      id: sa.id,
      traderId: sa.traderName || sa.traderId,
      accountId: sa.accountId,
      kind: sa.kind,
      status: sa.status === "submitted" ? "open" : sa.status,
      evidence: {
        tradeRefs: sa.affectedTradeIds ?? [],
        window:
          sa.windowStart && sa.windowEnd
            ? { from: sa.windowStart, to: sa.windowEnd }
            : undefined,
      },
      notes: sa.reason,
      verdictReason: sa.decisionNote,
      openedAt: sa.submittedAt,
      decidedAt: sa.decidedAt,
    });
  }

  // 1. base rows from claim submissions (dedupe: latest event wins)
  for (const e of log) {
    const base = baseFromEvent(e);
    if (base) byId.set(base.id, base);
  }

  // 2. verdict events overlay (log is persisted — verdicts survive reload)
  for (const e of log) {
    const v = verdictFromEvent(e);
    const row = v ? byId.get(v.id) : undefined;
    if (v && row) {
      byId.set(v.id, {
        ...row,
        status: v.status,
        verdictReason: v.verdictReason || row.verdictReason,
        decidedAt: v.decidedAt,
      });
    }
  }

  // 3. persisted rows win — they carry the evidence snapshot frozen at
  //    decision time (risk alerts rotate out of the store's 100-row cap).
  for (const [id, row] of Object.entries(state.appeals)) {
    const derived = byId.get(id);
    byId.set(id, derived ? { ...derived, ...row } : row);
  }

  return [...byId.values()].sort((a, b) => b.openedAt.localeCompare(a.openedAt));
}

/** Reactive appeals (queue view). */
export function useAppeals(): Appeal[] {
  const log = useLifecycleLog();
  const v = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
    () => 0,
  );
  const sharedV = useSyncExternalStore(
    subscribeSharedAppeals,
    getSharedAppealsVersion,
    () => 0,
  );
  return useMemo(() => {
    void v;
    void sharedV;
    return projectAppeals(log);
  }, [log, v, sharedV]);
}

/** Non-reactive read (callers outside React). */
export function getAppeals(): Appeal[] {
  return projectAppeals(readLifecycleLog());
}

/* ------------------------------------------------------------------ */
/* Mutations (persisted + audited + published)                         */
/* ------------------------------------------------------------------ */

export interface EscalateTicketInput {
  ticketId: string;
  subject: string;
  /** Ticket body/first message — carried as the appeal's initial notes. */
  body?: string;
  traderId: string;
  /** Optional open hard-breach alert to dispute (rule + numbers join). */
  breachAlertId?: string;
}

/**
 * UC-O9 — escalate a support ticket into a `breach-dispute` appeal.
 * Audits both sides (the ticket row and the appeal row), then publishes
 * `appeal.claim-submitted` (consumers: this queue + trader inbox bridge).
 */
export function escalateTicketToAppeal(input: EscalateTicketInput): Appeal {
  const alert = input.breachAlertId
    ? getRiskAlerts().find((a) => a.id === input.breachAlertId)
    : undefined;
  const id = `escal-${input.ticketId}`;
  const notes =
    `Escalated from support ticket ${input.ticketId} — ${input.subject}` +
    (input.body ? `: ${input.body}` : "");

  const appeal: Appeal = {
    id,
    traderId: input.traderId,
    accountId: alert?.accountId ?? input.traderId,
    kind: "breach-dispute",
    status: "open",
    evidence: {
      ruleId: alert?.ruleId,
      threshold: alert?.threshold,
      observed: alert?.value,
      breachAlertId: alert?.id,
      tradeRefs: alert?.tradeId ? [alert.tradeId] : [],
    },
    notes,
    openedAt: new Date().toISOString(),
  };

  state.appeals = { ...state.appeals, [id]: appeal };
  persist();
  notify();

  // Both sides audited: the ticket the operator escalated …
  recordAudit({
    action: "Escalated support ticket to appeal",
    entity: "support-ticket",
    entityId: input.ticketId,
    summary: `${input.ticketId} "${input.subject}" escalated to appeal ${id}${
      alert ? ` (disputing breach ${alert.id} — ${alert.ruleName})` : " (no linked breach)"
    }.`,
    severity: "warning",
    module: "support",
  });
  // … and the appeal it opened.
  recordAudit({
    action: "Opened appeal",
    entity: "appeal",
    entityId: id,
    summary: notes,
    severity: "warning",
    module: "risk",
  });

  emitLifecycle({
    entity: { kind: "appeal", id },
    name: "appeal.claim-submitted",
    actor: "prop-admin",
    key: `escalated:${input.ticketId}`,
    payload: {
      claimId: id,
      kind: "breach-dispute",
      traderId: appeal.traderId,
      accountId: appeal.accountId,
      notes,
      ruleId: appeal.evidence.ruleId,
      threshold: appeal.evidence.threshold,
      observed: appeal.evidence.observed,
      breachAlertId: appeal.evidence.breachAlertId,
      tradeRefs: appeal.evidence.tradeRefs,
      source: "support-escalation",
    },
  });

  return appeal;
}

/** The breach an accepted verdict would reverse (for the confirm dialog). */
export function breachToReverse(appeal: Appeal): RiskAlert | undefined {
  if (appeal.evidence.breachAlertId) {
    return getRiskAlerts().find((a) => a.id === appeal.evidence.breachAlertId);
  }
  if (!appeal.accountId) return undefined;
  return getRiskAlerts().find(
    (a) => a.accountId === appeal.accountId && a.severity === "hard-breach" && a.status === "open",
  );
}

/**
 * UC-O1 — decide an appeal. Persists the decided row (evidence snapshot),
 * audits, emits the verdict, and — when accepted — reverses the linked
 * breach (`reverseBreach` clears alert + risk case, emits
 * `breach.reversed`).
 */
export function decideAppeal(
  tid: string,
  appealId: string,
  verdict: AppealVerdict,
  reason: string,
): Appeal | null {
  const base = getAppeals().find((a) => a.id === appealId);
  if (!base || base.status === "accepted" || base.status === "rejected") return null;

  const decidedAt = new Date().toISOString();
  const final: Appeal = {
    ...base,
    status: verdict,
    verdictReason: reason.trim() || "(no reason supplied)",
    decidedAt,
  };
  state.appeals = { ...state.appeals, [appealId]: final };
  persist();
  notify();
  decideSharedTraderAppeal(
    appealId,
    verdict,
    "Prop Firm Risk Desk",
    final.verdictReason ?? "(no reason supplied)",
  );

  recordAudit({
    action: verdict === "accepted" ? "Accepted appeal" : "Rejected appeal",
    entity: "appeal",
    entityId: appealId,
    summary: `${final.kind === "outage-claim" ? "Outage claim" : "Breach dispute"} ${appealId} (trader ${final.traderId}) ${verdict}. ${final.verdictReason}`,
    severity: verdict === "accepted" ? "info" : "warning",
    module: "risk",
  });

  emitLifecycle({
    entity: { kind: "appeal", id: appealId },
    name: verdict === "accepted" ? "appeal.accepted" : "appeal.rejected",
    actor: "prop-admin",
    key: `decided:${appealId}:${verdict}`,
    payload: {
      appealId,
      kind: final.kind,
      traderId: final.traderId,
      accountId: final.accountId,
      verdictReason: final.verdictReason,
      ruleId: final.evidence.ruleId,
      threshold: final.evidence.threshold,
      observed: final.evidence.observed,
      breachAlertId: final.evidence.breachAlertId,
    },
  });

  // Accept → the disputed breach is cleared (alert reversed, case
  // dismissed, `breach.reversed` published to the trader's inbox).
  if (verdict === "accepted") {
    const linked = breachToReverse(final);
    if (linked) {
      reverseBreach(tid, linked.id, appealId, final.verdictReason ?? "(no reason supplied)");
    } else {
      emitLifecycle({
        entity: { kind: "breach", id: final.evidence.breachAlertId ?? final.accountId },
        name: "breach.reversed",
        actor: "prop-admin",
        key: `reversed:${appealId}`,
        payload: {
          appealId,
          traderId: final.traderId,
          accountId: final.accountId,
          reason: final.verdictReason ?? "(no reason supplied)",
        },
      });
    }
  }

  return final;
}
