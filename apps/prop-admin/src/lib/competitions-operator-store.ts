"use client";

/**
 * Competitions operator store — R7 I3 (rule R5: one object, one write path).
 *
 * The competitions screen used to be `useState` + toast: an operator
 * could "create" a competition and it died with the tab, and the trader
 * hub never saw it. Every operator action now writes through this
 * module, persisted under the `pfaas:demo:` prefix like every other
 * decision store:
 *
 *   saveOperatorCompetition       → create/update CRUD
 *   close/reopenRegistration      → registration window flips
 *   startCompetition              → upcoming → active
 *   toggleCompetitionPause        → scoring frozen / live
 *   endCompetitionEarly           → finalize from standings
 *   announceCompetitionWinners    → results declared (podium)
 *   distributeCompetitionPrizes   → payout record on the winners
 *   decideCompetitionEnrollment   → approve / reject an entrant
 *   enrollCompetitionTrader       → direct roster add
 *
 * Every action writes `recordAudit` AND emits a lifecycle event whose
 * named consumers are:
 *   - trader `lib/competitions-catalog.ts` — projects created/updated/
 *     finished events into the trader competition catalog (overrides the
 *     fixture with the same id), so an operator create shows up in the
 *     trader hub and an announce shows up in the winners gallery;
 *   - trader `lib/inbox/competition-notices.ts` — inbox messages
 *     ("Registration open: …" / "Results declared: …");
 *   - prop-admin `lib/platform/cross-app-intake.ts` — reads the trader's
 *     competition.joined events back into the participant list below.
 *
 * The projection (`projectToTrader`) is the trader-side shape of a
 * competition, derived from this store's operator model. It is defined
 * here (not imported from the trader app) because the two apps are
 * separate bundles — the payload structurally mirrors the trader's
 * `Competition` fixture shape so the trader catalog can validate it
 * defensively without a cross-app import.
 */

import { useSyncExternalStore } from "react";
import { emitLifecycle, type LifecycleEventName } from "@pfaas/lifecycle";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { demoCompetitionsOpsSchema } from "@/lib/platform/validation";
import { recordAudit } from "@/lib/audit";

/* ------------------------------------------------------------------ */
/* Model                                                               */
/* ------------------------------------------------------------------ */

export interface CompetitionEntrant {
  id: string;
  trader: string;
  status: "pending" | "approved" | "rejected";
}

/** Physical / cash / credit prize band as the operator configures it. */
export interface OperatorPrizeTier {
  /** Inclusive rank range — 1..1 for a single place, 4..10 for a band. */
  rankFrom: number;
  rankTo: number;
  kind: "cash" | "funded-account" | "physical" | "promo-credit";
  /** Display label — "iPhone 17 Pro" | "$2,500 cash" | "$100K evaluation". */
  label: string;
  /** Display value in USD when the prize has one. */
  valueUsd?: number;
  /** Extra context — "Ships within 30 days of your claim". */
  detail?: string;
}

export interface WarRoomEntrant {
  id: string;
  trader: string;
  login: string;
  equity: number;
  returnPct: number;
  drawdownPct: number;
  trades: number;
  suspiciousFlags: string[];
  disqualified?: boolean;
  disqualifyReasonCode?: string;
  disqualifyNote?: string;
  disqualifiedBy?: string;
  disqualifiedAt?: string;
}

export interface CompetitionPrizeSettlement {
  settledAt: string;
  settledBy: string;
  allocations: {
    rank: number;
    trader: string;
    kind: string;
    rewardLabel: string;
    cashUsd: number;
  }[];
}

export interface Competition {
  id: string;
  name: string;
  /** One-line pitch shown on the trader catalog card. */
  tagline: string;
  status: "upcoming" | "active" | "completed";
  templateId: string;
  participants: number;
  /** "Capped at N" limit (undefined = uncapped). */
  participantCap?: number;
  /** Entry fee in USD (0 = Free, >0 = Paid). */
  entryFeeUsd?: number;
  /** Simulated starting balance for competition accounts. */
  startingBalanceUsd?: number;
  /** Whitelisted trading symbols for this competition. */
  allowedSymbols?: string[];
  /** Whether entrants are permitted to reset a breached/down competition account. */
  allowResets?: boolean;
  /** Maximum number of account resets allowed per entrant (when allowResets is true). */
  maxResetsPerEntrant?: number;
  /** Fee charged per competition account reset in USD (0 = free resets). */
  resetFeeUsd?: number;
  prizePool: number;
  payoutPlaces: number;
  /** Payout split across the podium, in percent (must sum to 100). */
  split: { first: number; second: number; third: number };
  /** Operator-authored prize tiers; when absent the trader projection
   *  derives them from the pool/split/places. */
  prizeTiers?: OperatorPrizeTier[];
  /** Live war-room entrant telemetry & suspicious-trade flags. */
  warRoomEntrants?: WarRoomEntrant[];
  /** Committed automated prize settlement ledger. */
  prizeSettlement?: CompetitionPrizeSettlement;
  /** ISO dates (yyyy-mm-dd) — editable in the editor dialog. */
  startDate: string;
  endDate: string;
  /** One rule per line. */
  rules: string[];
  registrationOpen: boolean;
  paused: boolean;
  winnersAnnounced: boolean;
  prizesDistributed: boolean;
  entrants: CompetitionEntrant[];
  leaderboard: { rank: number; trader: string; score: number; prizeAmount: number }[];
  winners: { place: string; trader: string; prizeAmount: number }[];
}

export type OperatorCompetition = Competition;

/* ------------------------------------------------------------------ */
/* Date helpers (house rule R9: daysAgo/daysFromNow only)              */
/* ------------------------------------------------------------------ */

const isoDay = (offsetDays: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};
const daysAgo = (d: number) => isoDay(-d);
const daysFromNow = (d: number) => isoDay(d);

/* ------------------------------------------------------------------ */
/* Seeds (moved from competitions-page — helper-dated, R9)             */
/* ------------------------------------------------------------------ */

export const OPERATOR_COMPETITION_SEEDS: Competition[] = [
  {
    id: "COMP-001",
    name: "Alpha Trading Challenge Q3",
    tagline: "Highest profit % wins — trade any challenge account.",
    status: "active",
    templateId: "profit-sprint",
    participants: 142,
    entryFeeUsd: 0,
    startingBalanceUsd: 100000,
    allowedSymbols: ["EURUSD", "GBPUSD", "XAUUSD", "NAS100", "US30"],
    allowResets: true,
    maxResetsPerEntrant: 2,
    resetFeeUsd: 19,
    prizePool: 25000,
    payoutPlaces: 10,
    split: { first: 50, second: 30, third: 20 },
    warRoomEntrants: [
      { id: "wr-1", trader: "Liam Smith", login: "MT5-901201", equity: 118540, returnPct: 18.54, drawdownPct: 2.1, trades: 34, suspiciousFlags: [] },
      { id: "wr-2", trader: "Viktor Koval", login: "MT5-901288", equity: 117920, returnPct: 17.92, drawdownPct: 1.4, trades: 218, suspiciousFlags: ["HFT Tick-Scalping", "Latency Arb"] },
      { id: "wr-3", trader: "Emma Wilson", login: "MT5-901204", equity: 116210, returnPct: 16.21, drawdownPct: 3.2, trades: 27, suspiciousFlags: [] },
      { id: "wr-4", trader: "Noah Davis", login: "MT5-901219", equity: 114800, returnPct: 14.8, drawdownPct: 4.1, trades: 19, suspiciousFlags: [] },
      { id: "wr-5", trader: "Tariq Al-Mansoor", login: "MT5-901312", equity: 113650, returnPct: 13.65, drawdownPct: 2.9, trades: 64, suspiciousFlags: ["Correlated Hedging"] },
      { id: "wr-6", trader: "Olivia Brown", login: "MT5-901244", equity: 112140, returnPct: 12.14, drawdownPct: 2.4, trades: 22, suspiciousFlags: [] },
      { id: "wr-7", trader: "James Taylor", login: "MT5-901261", equity: 111320, returnPct: 11.32, drawdownPct: 3.7, trades: 31, suspiciousFlags: [] },
    ],
    startDate: daysAgo(21),
    endDate: daysFromNow(7),
    rules: [
      "Trade any challenge account",
      "Highest profit % wins",
      "Minimum 10 trades required",
      "No copy trading between participants",
      "Max drawdown rules apply",
    ],
    registrationOpen: false,
    paused: false,
    winnersAnnounced: false,
    prizesDistributed: false,
    entrants: [
      { id: "e-1", trader: "Liam Smith", status: "approved" },
      { id: "e-2", trader: "Emma Wilson", status: "approved" },
      { id: "e-3", trader: "Noah Davis", status: "approved" },
      { id: "e-4", trader: "Olivia Brown", status: "pending" },
    ],
    leaderboard: [
      { rank: 1, trader: "Liam Smith", score: 18.5, prizeAmount: 12500 },
      { rank: 2, trader: "Emma Wilson", score: 16.2, prizeAmount: 7500 },
      { rank: 3, trader: "Noah Davis", score: 14.8, prizeAmount: 5000 },
      { rank: 4, trader: "Olivia Brown", score: 12.1, prizeAmount: 0 },
      { rank: 5, trader: "James Taylor", score: 11.3, prizeAmount: 0 },
    ],
    winners: [],
  },
  {
    id: "COMP-002",
    name: "Summer Sizzle Trading Cup",
    tagline: "Highest cumulative profit with a consistency gate.",
    status: "completed",
    templateId: "consistency-cup",
    participants: 89,
    entryFeeUsd: 25,
    startingBalanceUsd: 50000,
    allowedSymbols: ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD"],
    allowResets: false,
    maxResetsPerEntrant: 0,
    resetFeeUsd: 0,
    prizePool: 10000,
    payoutPlaces: 5,
    split: { first: 50, second: 30, third: 20 },
    startDate: daysAgo(46),
    endDate: daysAgo(32),
    rules: ["Open to all funded traders", "Highest cumulative profit", "Minimum 20 trades"],
    registrationOpen: false,
    paused: false,
    winnersAnnounced: false,
    prizesDistributed: false,
    entrants: [
      { id: "e-5", trader: "Sophia Miller", status: "approved" },
      { id: "e-6", trader: "Mason Anderson", status: "approved" },
      { id: "e-7", trader: "Ava Thomas", status: "approved" },
    ],
    leaderboard: [],
    winners: [
      { place: "1st", trader: "Sophia Miller", prizeAmount: 5000 },
      { place: "2nd", trader: "Mason Anderson", prizeAmount: 3000 },
      { place: "3rd", trader: "Ava Thomas", prizeAmount: 2000 },
    ],
  },
  {
    id: "COMP-003",
    name: "Q4 Funded Trader Showdown",
    tagline: "Risk-adjusted returns over a month of steady trading.",
    status: "upcoming",
    templateId: "consistency-cup",
    participants: 0,
    entryFeeUsd: 49,
    startingBalanceUsd: 100000,
    allowedSymbols: ["EURUSD", "GBPUSD", "XAUUSD", "NAS100", "US30", "BTCUSD"],
    allowResets: true,
    maxResetsPerEntrant: 1,
    resetFeeUsd: 29,
    prizePool: 50000,
    payoutPlaces: 20,
    split: { first: 45, second: 30, third: 25 },
    startDate: daysFromNow(4),
    endDate: daysFromNow(34),
    rules: [
      "Open to all active traders",
      "Highest risk-adjusted return (Sharpe)",
      "Minimum 30 trades",
      "Max 2 accounts per trader",
    ],
    registrationOpen: true,
    paused: false,
    winnersAnnounced: false,
    prizesDistributed: false,
    entrants: [
      { id: "e-8", trader: "James Taylor", status: "pending" },
      { id: "e-9", trader: "Mia Rodriguez", status: "pending" },
    ],
    leaderboard: [],
    winners: [],
  },
];

/* ------------------------------------------------------------------ */
/* Trader projection                                                   */
/* ------------------------------------------------------------------ */

/** Podium row published on `competition.finished` (trader gallery shape). */
export interface CompetitionPodiumEntry {
  rank: number;
  trader: string;
  prize: string;
  prizeAmount: number;
}

/**
 * Trader-side view of an operator competition. Structurally mirrors the
 * trader app's `Competition` fixture shape (`tagline`, `startsAt`,
 * `entryRequirement`, `prizeHeadline`, `prizes`, `rules`, `theme`, `faq`)
 * so `apps/trader/src/lib/competitions-catalog.ts` can validate it
 * defensively without importing across apps.
 */
export interface ProjectedTraderCompetition {
  id: string;
  name: string;
  tagline: string;
  status: "active" | "upcoming" | "ended";
  startsAt: string;
  endsAt: string;
  registrationClosesAt?: string;
  participantCap?: number;
  participants: number;
  entryRequirement: { label: string; accountTypes: string[]; requiresKyc: boolean };
  prizeHeadline: string;
  prizes: OperatorPrizeTier[];
  rules: {
    metric: "gain-percent" | "absolute-profit" | "risk-adjusted";
    minTrades: number;
    maxDailyDrawdownPct?: number;
    consistencyRule?: string;
  };
  theme: "aurora" | "ember" | "abyss";
  faq: { q: string; a: string }[];
}

/**
 * Default prize tiers from the pool + podium split: top 3 cash, then a
 * promo-credit band for the remaining paid places. Used whenever the
 * operator hasn't authored explicit tiers.
 */
export function derivePrizeTiers(c: {
  prizePool: number;
  split: { first: number; second: number; third: number };
  payoutPlaces: number;
}): OperatorPrizeTier[] {
  const at = (pct: number) => Math.round((c.prizePool * pct) / 100);
  const tiers: OperatorPrizeTier[] = [
    {
      rankFrom: 1,
      rankTo: 1,
      kind: "cash",
      label: `${formatCurrencyValue(at(c.split.first), "USD")} cash`,
      valueUsd: at(c.split.first),
      detail: "Paid to your Promo Wallet",
    },
    {
      rankFrom: 2,
      rankTo: 2,
      kind: "cash",
      label: `${formatCurrencyValue(at(c.split.second), "USD")} cash`,
      valueUsd: at(c.split.second),
      detail: "Paid to your Promo Wallet",
    },
    {
      rankFrom: 3,
      rankTo: 3,
      kind: "cash",
      label: `${formatCurrencyValue(at(c.split.third), "USD")} cash`,
      valueUsd: at(c.split.third),
      detail: "Paid to your Promo Wallet",
    },
  ];
  if (c.payoutPlaces > 3) {
    tiers.push({
      rankFrom: 4,
      rankTo: c.payoutPlaces,
      kind: "promo-credit",
      label: `Top ${c.payoutPlaces} finisher credit`,
      detail: "Each finisher in the band",
    });
  }
  return tiers;
}

/** Rule strings → the trader's structured competition rules. */
function projectRules(c: Competition): ProjectedTraderCompetition["rules"] {
  const minTradesRule = c.rules.find((r) => /\d+\s+trades/i.test(r));
  const minTrades = minTradesRule ? Number(/\d+/.exec(minTradesRule)?.[0]) || 10 : 10;
  const ddRule = c.rules.find((r) =>
    /max(?:imum)? daily (?:loss|drawdown)[^0-9]*\d+/i.test(r),
  );
  const ddMatch = ddRule ? /max(?:imum)? daily (?:loss|drawdown)[^0-9]*(\d+)/i.exec(ddRule) : null;
  const consistencyRule = c.rules.find((r) => /consistency|single day/i.test(r));
  const rules: ProjectedTraderCompetition["rules"] = {
    metric:
      c.templateId === "consistency-cup" || c.templateId === "low-risk-league"
        ? "risk-adjusted"
        : "gain-percent",
    minTrades,
  };
  if (ddMatch) {
    const ddVal = Number(ddMatch[1]);
    if (Number.isFinite(ddVal)) rules.maxDailyDrawdownPct = ddVal;
  }
  if (consistencyRule) rules.consistencyRule = consistencyRule;
  return rules;
}

const THEME_BY_TEMPLATE: Record<string, "aurora" | "ember" | "abyss"> = {
  "profit-sprint": "aurora",
  "consistency-cup": "ember",
  "low-risk-league": "abyss",
};

/**
 * Project an operator competition into the trader catalog shape.
 * Status flips `completed → ended`, dates get explicit end-of-day
 * timestamps, and the FAQ/entry copy is derived honestly (labeled Demo)
 * from what the operator configured.
 */
export function projectToTrader(c: Competition): ProjectedTraderCompetition {
  const prizes = c.prizeTiers?.length ? c.prizeTiers : derivePrizeTiers(c);
  const registrationOpen = c.registrationOpen && c.status === "upcoming";
  const rules = projectRules(c);
  const pool = formatCurrencyValue(c.prizePool, "USD");
  const physical = prizes.find((t) => t.kind === "physical");

  const fee = c.entryFeeUsd ?? 0;
  const entryModeText = fee > 0 ? `$${fee} buy-in` : "Free";
  const resetText = c.allowResets
    ? ` Up to ${c.maxResetsPerEntrant ?? 1} reset${(c.maxResetsPerEntrant ?? 1) === 1 ? "" : "s"} allowed (${(c.resetFeeUsd ?? 0) > 0 ? `$${c.resetFeeUsd} per reset` : "free resets"}).`
    : " Single-attempt elimination (no resets).";

  const entryLabel =
    c.status === "completed"
      ? "Closed — results settled"
      : c.status === "active"
        ? "In progress — registration closed"
        : !registrationOpen
          ? "Closed — registration is shut"
          : c.participantCap
            ? `${entryModeText} — capped at ${c.participantCap.toLocaleString()}`
            : fee > 0
              ? `${entryModeText} for eligible traders`
              : "Free for funded traders";

  const capNote = c.participantCap ? ` Limited to ${c.participantCap.toLocaleString()} participants.` : "";
  const metricBasis =
    rules.metric === "risk-adjusted"
      ? "Risk-adjusted return across the window."
      : rules.metric === "absolute-profit"
        ? "Absolute profit in USD across the window."
        : "Highest net gain (%) across the window.";
  const ddNote = rules.maxDailyDrawdownPct ? ` Daily drawdown capped at ${rules.maxDailyDrawdownPct}%.` : "";

  return {
    id: c.id,
    name: c.name,
    tagline: c.tagline,
    status: c.status === "completed" ? "ended" : c.status,
    startsAt: `${c.startDate}T00:00:00.000Z`,
    endsAt: `${c.endDate}T23:59:59.999Z`,
    // Open → the start day's end; closed/finished → yesterday, so the
    // trader's join flow refuses honestly instead of pretending.
    registrationClosesAt: registrationOpen
      ? `${c.startDate}T23:59:59.999Z`
      : `${daysAgo(1)}T23:59:59.999Z`,
    participants: c.participants,
    entryRequirement: {
      label: entryLabel,
      accountTypes: ["Funded", "Evaluation"],
      requiresKyc: true,
    },
    prizeHeadline: physical
      ? `${physical.label} + ${pool} pool`
      : `${pool} prize pool · Top ${c.payoutPlaces} paid`,
    prizes,
    rules,
    theme: THEME_BY_TEMPLATE[c.templateId] ?? "aurora",
    faq: [
      {
        q: "Who can enter?",
        a: `Funded and evaluation traders with an approved KYC profile. Entry is ${fee > 0 ? `$${fee}` : "free"} — one account per trader.${capNote}${resetText} (Demo)`,
      },
      {
        q: "How is rank decided?",
        a: `${metricBasis} Minimum ${rules.minTrades} closed trades to place.${ddNote} (Demo standings)`,
      },
      {
        q: "When are prizes paid?",
        a: "Within 5 business days of settlement — cash to your Promo Wallet, physical prizes ship after you claim them (Demo).",
      },
    ],
  };
}

/** Winners → the podium payload published on `competition.finished`. */
function podiumFromWinners(
  winners: Competition["winners"],
): CompetitionPodiumEntry[] {
  return winners.map((w) => ({
    rank: parseInt(w.place, 10) || 0,
    trader: w.trader,
    prize: formatCurrencyValue(w.prizeAmount, "USD"),
    prizeAmount: w.prizeAmount,
  }));
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

const SLOT = "competitions-ops";
const SERVER_SNAPSHOT = JSON.stringify(OPERATOR_COMPETITION_SEEDS);
const listeners = new Set<() => void>();

let state: Competition[] = (() => {
  const persisted = loadDemoState(SLOT, demoCompetitionsOpsSchema, OPERATOR_COMPETITION_SEEDS);
  return persisted as Competition[];
})();

/** Monotonic suffix so two actions in the same millisecond never dedupe. */
let keySeq = 0;
const uniqueKey = (id: string) => `${Date.now().toString(36)}-${++keySeq}`;

function commit(): void {
  listeners.forEach((l) => l());
  try {
    saveDemoState(SLOT, state);
  } catch {
    /* persistence is best-effort */
  }
}

function publish(
  c: Competition,
  change: string,
  name: LifecycleEventName,
  key: string,
  podium?: CompetitionPodiumEntry[],
): void {
  emitLifecycle({
    entity: { kind: "competition", id: c.id },
    name,
    actor: "prop-admin",
    key,
    payload: {
      competitionId: c.id,
      name: c.name,
      change,
      registrationOpen: c.registrationOpen,
      competition: projectToTrader(c),
      ...(podium ? { podium } : {}),
    },
  });
}

function replace(id: string, next: Competition): void {
  state = state.map((c) => (c.id === id ? next : c));
}

function get(id: string): Competition | undefined {
  return state.find((c) => c.id === id);
}

/* ------------------------------------------------------------------ */
/* Actions — every one: mutate → recordAudit → emit → commit           */
/* ------------------------------------------------------------------ */

/** Create or update a competition (editor dialog Save). */
export function saveOperatorCompetition(comp: Competition): void {
  const exists = state.some((c) => c.id === comp.id);
  state = exists ? state.map((c) => (c.id === comp.id ? comp : c)) : [...state, comp];
  recordAudit({
    action: exists ? "Updated competition" : "Created competition",
    entity: "competition",
    entityId: comp.id,
    summary: `${comp.name} — ${formatCurrencyValue(comp.prizePool, "USD")} pool, top ${comp.payoutPlaces} paid`,
    severity: "info",
  });
  publish(
    comp,
    exists ? "updated" : "created",
    exists ? "competition.updated" : "competition.created",
    exists ? `updated:${comp.id}:${uniqueKey(comp.id)}` : `created:${comp.id}`,
  );
  commit();
}

/** Close the registration window (upcoming competitions). */
export function closeCompetitionRegistration(id: string): void {
  const c = get(id);
  if (!c) return;
  const next = { ...c, registrationOpen: false };
  replace(id, next);
  recordAudit({
    action: "Closed competition registration",
    entity: "competition",
    entityId: id,
    summary: `${c.name} — no new entrants can join`,
    severity: "info",
  });
  publish(next, "registration-closed", "competition.updated", `updated:${id}:${uniqueKey(id)}`);
  commit();
}

/** Reopen the registration window (upcoming competitions). */
export function reopenCompetitionRegistration(id: string): void {
  const c = get(id);
  if (!c) return;
  const next = { ...c, registrationOpen: true };
  replace(id, next);
  recordAudit({
    action: "Reopened competition registration",
    entity: "competition",
    entityId: id,
    summary: `${c.name} — entrants can join again`,
    severity: "info",
  });
  publish(next, "registration-opened", "competition.updated", `updated:${id}:${uniqueKey(id)}`);
  commit();
}

/** Start an upcoming competition now (registration shuts). */
export function startCompetition(id: string): void {
  const c = get(id);
  if (!c) return;
  const next = { ...c, status: "active" as const, registrationOpen: false };
  replace(id, next);
  recordAudit({
    action: "Started competition",
    entity: "competition",
    entityId: id,
    summary: `${c.name} is live — leaderboard tracking`,
    severity: "info",
  });
  publish(next, "started", "competition.updated", `updated:${id}:${uniqueKey(id)}`);
  commit();
}

/** Freeze / unfreeze scoring on an active competition. */
export function toggleCompetitionPause(id: string): void {
  const c = get(id);
  if (!c) return;
  const pausing = !c.paused;
  const next = { ...c, paused: pausing };
  replace(id, next);
  recordAudit({
    action: pausing ? "Paused competition" : "Resumed competition",
    entity: "competition",
    entityId: id,
    summary: pausing ? `${c.name} — scoring frozen` : `${c.name} — scoring live again`,
    severity: "info",
  });
  publish(next, pausing ? "paused" : "resumed", "competition.updated", `updated:${id}:${uniqueKey(id)}`);
  commit();
}

/**
 * End early: finalize from current standings (podium = top 3 of the
 * leaderboard at the configured split) and publish `competition.finished`
 * — shared idempotency key with announce, so double-finalizing never
 * double-publishes to the trader gallery.
 */
export function endCompetitionEarly(id: string): void {
  const c = get(id);
  if (!c) return;
  const standings = c.warRoomEntrants?.length
    ? rebuildLeaderboardFromWarRoom(c, c.warRoomEntrants)
    : c.leaderboard;
  const winners = standings.slice(0, 3).map((e, i) => ({
    place: i === 0 ? "1st" : i === 1 ? "2nd" : "3rd",
    trader: e.trader,
    prizeAmount:
      Math.round(
        (c.prizePool *
          (i === 0 ? c.split.first : i === 1 ? c.split.second : c.split.third)) /
          100,
      ),
  }));
  const next = { ...c, status: "completed" as const, paused: false, leaderboard: standings, winners };
  replace(id, next);
  recordAudit({
    action: "Ended competition early",
    entity: "competition",
    entityId: id,
    summary: winners.length
      ? `${c.name} — winners finalized from current standings`
      : `${c.name} ended with no qualified standings`,
    severity: "warning",
  });
  publish(next, "ended-early", "competition.finished", `finished:${id}`, podiumFromWinners(winners));
  commit();
}

/** Announce the results (declares the podium to the trader app). */
export function announceCompetitionWinners(id: string): void {
  const c = get(id);
  if (!c) return;
  const next = { ...c, winnersAnnounced: true };
  replace(id, next);
  recordAudit({
    action: "Announced competition winners",
    entity: "competition",
    entityId: id,
    summary: c.winners.length
      ? `${c.name} — ${c.winners.map((w) => `${w.place} ${w.trader}`).join(", ")}`
      : `${c.name} — no winners to announce`,
    severity: "info",
  });
  publish(
    next,
    "winners-announced",
    "competition.finished",
    `finished:${id}`,
    podiumFromWinners(c.winners),
  );
  commit();
}

/** Mark prizes paid out on the completed winners. */
export function distributeCompetitionPrizes(id: string): void {
  const c = get(id);
  if (!c) return;
  const next = { ...c, prizesDistributed: true };
  replace(id, next);
  const total = c.winners.reduce((s, w) => s + w.prizeAmount, 0);
  recordAudit({
    action: "Distributed competition prizes",
    entity: "competition",
    entityId: id,
    summary: `${formatCurrencyValue(total, "USD")} paid to ${c.winners.length} winner${c.winners.length === 1 ? "" : "s"} of ${c.name}`,
    severity: "info",
  });
  publish(next, "prizes-distributed", "competition.updated", `updated:${id}:${uniqueKey(id)}`);
  commit();
}

/** Approve / reject a pending entrant (enrollment dialog). */
export function decideCompetitionEnrollment(
  compId: string,
  entrantId: string,
  decision: "approved" | "rejected",
): void {
  const c = get(compId);
  if (!c) return;
  const entrant = c.entrants.find((e) => e.id === entrantId);
  if (!entrant) return;
  if (
    decision === "approved" &&
    c.participantCap != null &&
    c.participants >= c.participantCap
  ) {
    return;
  }
  const next: Competition = {
    ...c,
    entrants: c.entrants.map((e) => (e.id === entrantId ? { ...e, status: decision } : e)),
    participants: decision === "approved" ? c.participants + 1 : c.participants,
  };
  replace(compId, next);
  recordAudit({
    action: decision === "approved" ? "Approved competition entrant" : "Rejected competition entrant",
    entity: "competition",
    entityId: compId,
    summary: `${entrant.trader} ${decision} for ${c.name}`,
    severity: "info",
  });
  publish(
    next,
    decision === "approved" ? "entrant-approved" : "entrant-rejected",
    "competition.updated",
    `updated:${compId}:${uniqueKey(compId)}`,
  );
  commit();
}

/** Enroll a trader directly onto the roster (enrollment dialog). */
export function enrollCompetitionTrader(compId: string, trader: string): void {
  const c = get(compId);
  if (!c) return;
  if (c.participantCap != null && c.participants >= c.participantCap) {
    return;
  }
  const next: Competition = {
    ...c,
    participants: c.participants + 1,
    entrants: [
      ...c.entrants,
      { id: `e-${uniqueKey(compId)}`, trader, status: "approved" as const },
    ],
  };
  replace(compId, next);
  recordAudit({
    action: "Enrolled trader in competition",
    entity: "competition",
    entityId: compId,
    summary: `${trader} enrolled in ${c.name}`,
    severity: "info",
  });
  publish(next, "trader-enrolled", "competition.updated", `updated:${compId}:${uniqueKey(compId)}`);
  commit();
}

/* ------------------------------------------------------------------ */
/* Live War-Room helpers & mutators                                    */
/* ------------------------------------------------------------------ */

function ensureWarRoomEntrants(c: Competition): WarRoomEntrant[] {
  if (c.warRoomEntrants && c.warRoomEntrants.length > 0) return c.warRoomEntrants;
  const startBal = c.startingBalanceUsd ?? 100000;
  if (c.leaderboard.length > 0) {
    return c.leaderboard.map((row, idx) => ({
      id: `wr-${c.id}-${idx + 1}`,
      trader: row.trader,
      login: `MT5-${902000 + idx * 17}`,
      equity: Math.round(startBal * (1 + row.score / 100)),
      returnPct: row.score,
      drawdownPct: Number((1.5 + (idx % 4) * 0.8).toFixed(1)),
      trades: 14 + idx * 7,
      suspiciousFlags: [],
    }));
  }
  return c.entrants.map((e, idx) => ({
    id: `wr-${e.id}`,
    trader: e.trader,
    login: `MT5-${903000 + idx * 23}`,
    equity: Math.round(startBal * (1 + (6 - idx) * 0.014)),
    returnPct: Number(((6 - idx) * 1.4).toFixed(2)),
    drawdownPct: Number((1.2 + idx * 0.4).toFixed(1)),
    trades: 12 + idx * 4,
    suspiciousFlags: [],
  }));
}

function rebuildLeaderboardFromWarRoom(
  c: Competition,
  entrants: WarRoomEntrant[],
): Competition["leaderboard"] {
  const active = entrants
    .filter((e) => !e.disqualified)
    .sort((a, b) => b.returnPct - a.returnPct);
  return active.map((e, idx) => {
    const rank = idx + 1;
    const prizeAmount =
      rank === 1
        ? Math.round((c.prizePool * c.split.first) / 100)
        : rank === 2
          ? Math.round((c.prizePool * c.split.second) / 100)
          : rank === 3
            ? Math.round((c.prizePool * c.split.third) / 100)
            : 0;
    return {
      rank,
      trader: e.trader,
      score: Number(e.returnPct.toFixed(2)),
      prizeAmount,
    };
  });
}

let tickCounter = 0;

/** Advance live war-room telemetry by one simulated market tick and re-rank standings. */
export function tickCompetitionWarRoom(compId: string): void {
  const c = get(compId);
  if (!c || c.paused) return;
  const base = ensureWarRoomEntrants(c);
  const startBal = c.startingBalanceUsd ?? 100000;
  tickCounter += 1;
  const updated: WarRoomEntrant[] = base.map((e, idx) => {
    if (e.disqualified) return e;
    const wave = Math.sin(tickCounter * 1.3 + idx * 2.1) * 0.65 + (idx % 3 === 0 ? 0.12 : -0.05);
    const nextReturn = Number((e.returnPct + wave).toFixed(2));
    const nextEquity = Math.round(startBal * (1 + nextReturn / 100));
    const nextDd = Number(
      Math.max(0.2, Math.min(9.4, e.drawdownPct + (wave < 0 ? Math.abs(wave) * 0.35 : -0.08))).toFixed(2),
    );
    return {
      ...e,
      equity: nextEquity,
      returnPct: nextReturn,
      drawdownPct: nextDd,
      trades: e.trades + (tickCounter % 2 === idx % 2 ? 1 : 0),
    };
  });
  const leaderboard = rebuildLeaderboardFromWarRoom(c, updated);
  const next: Competition = {
    ...c,
    warRoomEntrants: updated,
    leaderboard,
  };
  replace(compId, next);
  commit();
}

/** Disqualify an entrant with structured reason code + mandatory note, re-rank, and audit. */
export function disqualifyCompetitionEntrant(
  compId: string,
  entrantId: string,
  reasonCode: string,
  note: string,
  actor: string,
): { ok: true; trader: string } | { ok: false; error: string } {
  const c = get(compId);
  if (!c) return { ok: false, error: "Competition not found." };
  const trimmedNote = note.trim();
  if (trimmedNote.length < 5) {
    return { ok: false, error: "Provide an audit note (at least 5 characters) explaining the disqualification." };
  }
  const base = ensureWarRoomEntrants(c);
  const target = base.find((e) => e.id === entrantId);
  if (!target) return { ok: false, error: "Entrant not found in war-room roster." };

  const updated = base.map((e) =>
    e.id === entrantId
      ? {
          ...e,
          disqualified: true,
          disqualifyReasonCode: reasonCode,
          disqualifyNote: trimmedNote,
          disqualifiedBy: actor,
          disqualifiedAt: new Date().toISOString(),
        }
      : e,
  );
  const leaderboard = rebuildLeaderboardFromWarRoom(c, updated);
  const next: Competition = {
    ...c,
    warRoomEntrants: updated,
    leaderboard,
  };
  replace(compId, next);
  recordAudit({
    action: "Disqualified competition entrant",
    entity: "competition",
    entityId: compId,
    summary: `${actor} disqualified ${target.trader} (${target.login}) from ${c.name} [${reasonCode}] — ${trimmedNote}`,
    severity: "critical",
    module: "challenges",
  });
  publish(next, "entrant-disqualified", "competition.updated", `dq:${compId}:${entrantId}:${uniqueKey(compId)}`);
  commit();
  return { ok: true, trader: target.trader };
}

/** Compute & commit automated rank-by-rank cash & voucher prize settlement. */
export function settleCompetitionPrizes(
  compId: string,
  actor: string,
): { ok: true; settlement: CompetitionPrizeSettlement } | { ok: false; error: string } {
  const c = get(compId);
  if (!c) return { ok: false, error: "Competition not found." };
  const base = ensureWarRoomEntrants(c);
  const activeRanked = base
    .filter((e) => !e.disqualified)
    .sort((a, b) => b.returnPct - a.returnPct);

  const paidTop = activeRanked.slice(0, Math.min(c.payoutPlaces, activeRanked.length));
  const flaggedInPayoutBand = paidTop.filter((e) => e.suspiciousFlags.length > 0);
  if (flaggedInPayoutBand.length > 0) {
    return {
      ok: false,
      error: `Cannot settle: ${flaggedInPayoutBand.length} ranked finisher(s) still carry unresolved suspicious-trade flags (${flaggedInPayoutBand.map((f) => f.trader).join(", ")}). Disqualify or clear them first.`,
    };
  }

  const tiers = c.prizeTiers?.length ? c.prizeTiers : derivePrizeTiers(c);
  const allocations = paidTop.map((entrant, idx) => {
    const rank = idx + 1;
    const tier = tiers.find((t) => rank >= t.rankFrom && rank <= t.rankTo);
    const fallbackCash =
      rank === 1
        ? Math.round((c.prizePool * c.split.first) / 100)
        : rank === 2
          ? Math.round((c.prizePool * c.split.second) / 100)
          : rank === 3
            ? Math.round((c.prizePool * c.split.third) / 100)
            : 0;
    const cashUsd = tier?.kind === "cash" ? tier.valueUsd ?? fallbackCash : fallbackCash;
    return {
      rank,
      trader: entrant.trader,
      kind: tier?.kind ?? (rank <= 3 ? "cash" : "promo-credit"),
      rewardLabel: tier?.label ?? (cashUsd > 0 ? `${formatCurrencyValue(cashUsd, "USD")} cash` : "Challenge Voucher"),
      cashUsd,
    };
  });

  const settlement: CompetitionPrizeSettlement = {
    settledAt: new Date().toISOString(),
    settledBy: actor,
    allocations,
  };
  const winners = allocations.slice(0, 3).map((a, i) => ({
    place: i === 0 ? "1st" : i === 1 ? "2nd" : "3rd",
    trader: a.trader,
    prizeAmount: a.cashUsd,
  }));
  const next: Competition = {
    ...c,
    status: "completed",
    paused: false,
    winnersAnnounced: true,
    prizesDistributed: true,
    winners,
    prizeSettlement: settlement,
  };
  replace(compId, next);
  const totalCash = allocations.reduce((s, a) => s + a.cashUsd, 0);
  recordAudit({
    action: "Settled competition prizes",
    entity: "competition",
    entityId: compId,
    summary: `${actor} committed automated prize settlement for ${c.name}: ${allocations.length} finishers (${formatCurrencyValue(totalCash, "USD")} cash + vouchers).`,
    severity: "info",
    module: "challenges",
  });
  publish(next, "prizes-settled", "competition.finished", `finished:${compId}`, podiumFromWinners(winners));
  commit();
  return { ok: true, settlement };
}

/** Clear surveillance flags on a war-room entrant with mandatory compliance note. */
export function clearCompetitionEntrantFlags(
  compId: string,
  entrantId: string,
  note: string,
  actor: string,
): { ok: true; trader: string } | { ok: false; error: string } {
  const c = get(compId);
  if (!c) return { ok: false, error: "Competition not found." };
  const trimmed = note.trim();
  if (trimmed.length < 5) {
    return { ok: false, error: "Verification note must be at least 5 characters." };
  }
  const base = ensureWarRoomEntrants(c);
  const target = base.find((e) => e.id === entrantId);
  if (!target) return { ok: false, error: "Entrant not found in war-room roster." };
  const prevFlags = target.suspiciousFlags.join(", ");
  const updated = base.map((e) =>
    e.id === entrantId ? { ...e, suspiciousFlags: [] } : e,
  );
  const leaderboard = rebuildLeaderboardFromWarRoom(c, updated);
  const next: Competition = { ...c, warRoomEntrants: updated, leaderboard };
  replace(compId, next);
  recordAudit({
    action: "Cleared competition surveillance flag",
    entity: "competition",
    entityId: compId,
    summary: `${actor} marked ${target.trader} (${target.login}) verified — cleared [${prevFlags}]: ${trimmed}`,
    severity: "info",
    module: "challenges",
  });
  publish(next, "flag-cleared", "competition.updated", `flag:${compId}:${entrantId}:${uniqueKey(compId)}`);
  commit();
  return { ok: true, trader: target.trader };
}

/** Reinstate a previously disqualified entrant back into live standings. */
export function reinstateCompetitionEntrant(
  compId: string,
  entrantId: string,
  actor: string,
): { ok: true; trader: string } | { ok: false; error: string } {
  const c = get(compId);
  if (!c) return { ok: false, error: "Competition not found." };
  const base = ensureWarRoomEntrants(c);
  const target = base.find((e) => e.id === entrantId);
  if (!target) return { ok: false, error: "Entrant not found in war-room roster." };
  const updated = base.map((e) =>
    e.id === entrantId
      ? {
          ...e,
          disqualified: false,
          disqualifyReasonCode: undefined,
          disqualifyNote: undefined,
          disqualifiedBy: undefined,
          disqualifiedAt: undefined,
        }
      : e,
  );
  const leaderboard = rebuildLeaderboardFromWarRoom(c, updated);
  const next: Competition = { ...c, warRoomEntrants: updated, leaderboard };
  replace(compId, next);
  recordAudit({
    action: "Reinstated disqualified competition entrant",
    entity: "competition",
    entityId: compId,
    summary: `${actor} reinstated ${target.trader} (${target.login}) back into live standings`,
    severity: "warning",
    module: "challenges",
  });
  publish(next, "entrant-reinstated", "competition.updated", `reinstate:${compId}:${entrantId}:${uniqueKey(compId)}`);
  commit();
  return { ok: true, trader: target.trader };
}

/** Clone a competition into a fresh upcoming draft shifted forward by 30 days. */
export function cloneOperatorCompetition(
  sourceId: string,
  nextId: string,
  actor: string,
): Competition | null {
  const src = get(sourceId);
  if (!src) return null;
  const shift = (iso: string, days: number) => {
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) {
      const f = new Date();
      f.setUTCDate(f.getUTCDate() + days);
      return f.toISOString().slice(0, 10);
    }
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const cloned: Competition = {
    ...src,
    id: nextId,
    name: `${src.name} (Copy)`,
    status: "upcoming",
    participants: 0,
    registrationOpen: true,
    paused: false,
    winnersAnnounced: false,
    prizesDistributed: false,
    startDate: shift(src.startDate, 30),
    endDate: shift(src.endDate, 30),
    rules: [...src.rules],
    split: { ...src.split },
    allowedSymbols: src.allowedSymbols ? [...src.allowedSymbols] : undefined,
    prizeTiers: src.prizeTiers ? src.prizeTiers.map((t) => ({ ...t })) : undefined,
    entrants: [],
    leaderboard: [],
    winners: [],
    warRoomEntrants: undefined,
    prizeSettlement: undefined,
  };
  state = [...state, cloned];
  recordAudit({
    action: "Cloned competition",
    entity: "competition",
    entityId: cloned.id,
    summary: `${actor} cloned ${src.id} (${src.name}) into upcoming draft ${cloned.id}`,
    severity: "info",
    module: "challenges",
  });
  publish(cloned, "created", "competition.created", `created:${cloned.id}`);
  commit();
  return cloned;
}

/** Delete an upcoming draft competition only if it has zero participants. */
export function deleteOperatorCompetition(
  compId: string,
  actor: string,
): { ok: true } | { ok: false; error: string } {
  const c = get(compId);
  if (!c) return { ok: false, error: "Competition not found." };
  if (c.status !== "upcoming" || c.participants > 0) {
    return {
      ok: false,
      error: "Only upcoming competitions with zero participants can be deleted.",
    };
  }
  state = state.filter((item) => item.id !== compId);
  recordAudit({
    action: "Deleted upcoming competition draft",
    entity: "competition",
    entityId: compId,
    summary: `${actor} deleted upcoming draft ${compId} (${c.name})`,
    severity: "warning",
    module: "challenges",
  });
  commit();
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Reactive read                                                       */
/* ------------------------------------------------------------------ */

/** Non-reactive snapshot of operator competitions for workflow queries. */
export function getOperatorCompetitions(): Competition[] {
  return [...state];
}

/** Full operator competition list — subscribes to the store. */
export function useOperatorCompetitions(): Competition[] {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state),
    () => SERVER_SNAPSHOT,
  );
  return JSON.parse(raw) as Competition[];
}
