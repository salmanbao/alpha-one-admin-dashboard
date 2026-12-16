"use client";

/**
 * Payout Summary Strip — upfront eligibility snapshot (finding #3).
 *
 * Traders used to request payouts without seeing the key eligibility
 * facts first, and only discovered blockers after submitting. This
 * strip renders the four headline numbers both payout screens need
 * BEFORE the request form / checklist:
 *
 *   1. Exact amount available to withdraw right now
 *   2. Next payout window (open now / opens in N days + dates)
 *   3. Minimum trading days progress this payout cycle
 *   4. Outstanding (unmet) requirements count
 *
 * Data comes from the same history the full eligibility page uses —
 * R7 I1: the persistent trading store (fixture seed + this session's
 * closes), threaded through `tradedDaysFor` / `buildPayoutCriteria`, so
 * the summary and the checklist can never disagree.
 */

import { useEffect, useSyncExternalStore } from "react";
import { formatMoney } from "@/components/terra/terra-ui";
import {
  payoutSchedule,
  terraAccounts,
  terraTrades,
  type TerraTrade,
} from "@/lib/fixtures/terra-fixtures";
import { useTrading } from "@/lib/trading/trading-context";
import {
  readPayoutMethods,
  readPrimaryPayoutMethod,
  type PayoutMethod,
} from "@/lib/payouts/payout-methods-store";
import { readVerificationDraft } from "@/lib/verification/verification-store";
import { activePayoutHolds } from "@/lib/payouts/payout-holds";
import { fmtWindowDate, payoutWindow } from "@/lib/payouts/payout-window";
import { runWindowReminderCheck } from "@/lib/payouts/payout-window-reminder";

/** Minimum single payout request — shared by every payout surface. */
export const minPayout = 100;

/** Minimum trading days per payout cycle — single source for both screens. */
export const MIN_PAYOUT_DAYS = 5;

/**
 * Distinct trading days (by calendar date) an account has traded.
 * R7 I1: pass the store's closed trades so session trades count too
 * (defaults to the fixtures for callers without the store handy).
 */
export function tradedDaysFor(accountId: string, trades: TerraTrade[] = terraTrades) {
  return new Set(
    trades.filter((t) => t.accountId === accountId).map((t) => t.openedAt.slice(0, 10)),
  ).size;
}

/**
 * R12 GAP-T1 — the payout window is a ROLLING schedule, not a fixture.
 *
 * Re-exported from lib/payouts/payout-window (fixed epoch anchor, 14-day
 * cycle, 3-day open duration) so every surface — this strip, the
 * eligibility page, the request banner — reads the same schedule.
 * Contract: `{ open, daysToOpen, opensAt, closesAt }` — when open,
 * opensAt/closesAt describe the CURRENT window; when closed, the NEXT one.
 */
export { payoutWindow };

export type PayoutCriterion = {
  label: string;
  ok: boolean;
  note: string;
  /** Where to go to fix this criterion when it's unmet (audit: clarity). */
  resolve?: { label: string; href: string };
};

/**
 * All payout requirements for an account — the single source the
 * pre-request checklist, the summary strip AND the Payouts page's
 * eligibility card (finding #1) all draw from, so the three surfaces
 * can never disagree about what is (not) met.
 */
export function buildPayoutCriteria(
  accountId: string,
  withdrawable: number,
  trades: TerraTrade[] = terraTrades,
): PayoutCriterion[] {
  const acc = terraAccounts.find((a) => a.id === accountId);
  const traded = tradedDaysFor(accountId, trades);
  const daysLeft = Math.max(0, MIN_PAYOUT_DAYS - traded);
  const win = payoutWindow();
  const holds = activePayoutHolds(accountId);
  return [
    {
      label: "Account is funded",
      ok: acc?.phase === "Funded",
      note: acc ? `${acc.phase} — payouts unlock on funded accounts` : "Account not found",
      resolve: { label: "Compare funded programs", href: "/challenge-comparison" },
    },
    {
      label: "Net profit above starting balance",
      ok: acc ? acc.balance > acc.startingBalance : false,
      note: acc ? `${formatMoney(acc.balance - acc.startingBalance)} net profit` : "—",
      resolve: { label: "Review performance analytics", href: "/performance-analytics" },
    },
    {
      label: `Minimum payout ${formatMoney(minPayout)}`,
      ok: withdrawable >= minPayout,
      note: `${formatMoney(withdrawable)} withdrawable now`,
      resolve: { label: "Track profit progress on the dashboard", href: "/dashboard" },
    },
    {
      label: `Minimum trading days (${MIN_PAYOUT_DAYS} per payout cycle)`,
      ok: traded >= MIN_PAYOUT_DAYS,
      note:
        traded >= MIN_PAYOUT_DAYS
          ? `${traded} of ${MIN_PAYOUT_DAYS} required — met`
          : `${traded} of ${MIN_PAYOUT_DAYS} required • ${daysLeft} trading day${daysLeft === 1 ? "" : "s"} remaining`,
      resolve: { label: "Open the order ticket to trade today", href: "/order-ticket" },
    },
    {
      label: "Payout method configured",
      ok: readPayoutMethods().length > 0,
      note: readPrimaryPayoutMethod()?.name ?? "Add a withdrawal method",
      resolve: { label: "Add a withdrawal method", href: "/withdrawal-methods" },
    },
    {
      label: "KYC approved",
      ok: readVerificationDraft().reviewStatus === "approved",
      note:
        readVerificationDraft().reviewStatus === "approved"
          ? "Verified"
          : "Not yet approved — submit your identity documents",
      resolve: { label: "Complete identity verification", href: "/verification" },
    },
    // R12 GAP-T1 — the window is ENFORCED, not just displayed: this
    // criterion flows into every surface the engine drives (landing
    // card, request pre-check, eligibility checklist, dashboard strip),
    // so a submission outside the window is blocked everywhere at once
    // with the next window's date.
    {
      label: "Payout window open",
      ok: win.open,
      note: win.open
        ? `Open now — closes ${fmtWindowDate(win.closesAt)} • ${payoutSchedule.cutoffNote}`
        : `Closed — next window ${fmtWindowDate(win.opensAt)} – ${fmtWindowDate(win.closesAt)} (${win.daysToOpen} day${win.daysToOpen === 1 ? "" : "s"})`,
      resolve: { label: "See the payout schedule", href: "/payout-eligibility" },
    },
    // R12 GAP-T5 — the holds that actually stall money (AML, fraud,
    // senior review) were invisible before submission: the trader saw a
    // healthy state while operations held the funds. Blocking holds fail
    // this criterion (and therefore gate submission); review states are
    // reported in the note without blocking new requests.
    {
      label: "No compliance holds on payouts",
      ok: !holds.some((h) => h.blocking),
      note: holds.length === 0
        ? "No AML, fraud or review holds"
        : holds
            .map((h) => `${h.blocking ? "HOLD" : "Review"}: ${h.label} — ${h.detail}`)
            .join(" • "),
      resolve: { label: "Open your inbox for receipts", href: "/notification-center" },
    },
    // R12 GAP-T3 — rail taxonomy: every payout method must have a
    // recognized rail type so the system can route and validate it.
    // Methods without a valid rail are rejected at submission.
    {
      label: "Valid rail type",
      ok: readPayoutMethods().some((m) => isValidRail(m.rail)),
      note: readPayoutMethods().length > 0
        ? readPayoutMethods().filter((m) => !isValidRail(m.rail))[0]?.name
          ? "One method has no rail — add a valid rail type"
          : "All methods have valid rail types"
        : "Add a withdrawal method",
      resolve: { label: "Add/fix payout method", href: "/withdrawal-methods" },
    },
  ];
}

/** Check if a rail type is one of the recognized types. */
function isValidRail(rail: string): rail is PayoutMethod["rail"] {
  return [
    "domestic",
    "swift",
    "sepa",
    "faster-payments",
    "crypto",
    "other",
  ].includes(rail);
}

interface PayoutSummaryStripProps {
  accountId: string;
  /** Exact amount currently withdrawable (entitlement.withdrawable). */
  withdrawable: number;
  /** Optional account balance context for the "Available now" chip. */
  balance?: number;
  /** How many payout requirements are not yet met. */
  outstanding: number;
}

export function PayoutSummaryStrip({
  accountId,
  withdrawable,
  balance,
  outstanding,
}: PayoutSummaryStripProps) {
  // R7 I1 — subscribes to the trading store so the day count re-renders
  // when a session trade opens.
  const { closedTrades } = useTrading();
  // SSR-first-paint hydration safety: server HTML is built from the seeded
  // fixtures (SERVER_SNAPSHOT = seedState() = terraTrades). Render the
  // fixture count on the first paint so the hydration pass matches; the
  // persisted client state takes over right after mount.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const traded = mounted ? tradedDaysFor(accountId, closedTrades) : tradedDaysFor(accountId);
  const daysMet = traded >= MIN_PAYOUT_DAYS;
  const { open: windowOpen, daysToOpen, opensAt, closesAt } = payoutWindow();

  // R12 GAP-T1 — the opt-in window reminder: while a reminder is set,
  // check (on mount + every minute) whether the rolling window just
  // opened and push ONE inbox receipt per window (deduped by opensAt
  // inside the reminder store, so four strip instances can't double-send).
  useEffect(() => {
    runWindowReminderCheck();
    const t = window.setInterval(runWindowReminderCheck, 60_000);
    return () => window.clearInterval(t);
  }, []);

  const stats = [
    {
      label: "Available now",
      value: formatMoney(withdrawable),
      // R12 GAP-T2 — money surfaces stamp the currency explicitly.
      note:
        balance !== undefined
          ? `${formatMoney(balance)} account balance · USD`
          : "USD · your split of net profit",
      tone: withdrawable > 0 ? "text-primary" : "text-error",
    },
    {
      label: "Next payout window",
      value: windowOpen ? "Open now" : `Opens in ${daysToOpen} day${daysToOpen === 1 ? "" : "s"}`,
      note: `${opensAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${closesAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })} • ${payoutSchedule.cutoffNote}`,
      tone: windowOpen ? "text-primary" : "text-on-surface",
    },
    {
      label: "Trading days this cycle",
      value: `${traded} of ${MIN_PAYOUT_DAYS}`,
      note: daysMet ? "Minimum met" : `${MIN_PAYOUT_DAYS - traded} trading day${MIN_PAYOUT_DAYS - traded === 1 ? "" : "s"} remaining`,
      tone: daysMet ? "text-primary" : "text-error",
    },
    {
      label: "Outstanding requirements",
      value: `${outstanding}`,
      note: outstanding === 0 ? "All requirements met" : `${outstanding} requirement${outstanding === 1 ? "" : "s"} not met yet`,
      tone: outstanding === 0 ? "text-primary" : "text-error",
    },
  ];

  return (
    <div
      role="group"
      aria-label="Payout eligibility summary"
      className="grid grid-cols-2 gap-3 rounded-xl border border-outline-variant/40 bg-surface-container p-3 sm:grid-cols-4"
    >
      {stats.map((s) => (
        <div key={s.label} className="rounded-lg bg-surface-container-low px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
            {s.label}
          </p>
          <p className={`mt-0.5 text-base font-bold tabular-nums ${s.tone}`}>{s.value}</p>
          <p className="text-[11px] leading-tight text-on-surface-variant">{s.note}</p>
        </div>
      ))}
    </div>
  );
}