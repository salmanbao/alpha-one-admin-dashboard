"use client";

import { useEffect, useState } from "react";
import type { Payout } from "@/lib/platform/mock-data";
import { payouts as seedPayouts, traders as seedTraders } from "@/lib/platform/mock-data";
import { setNavBadge } from "@/lib/platform/nav-badges";
import { recordAudit } from "@/lib/audit";
import { getAmlCase, getAmlHoldCaseForTrader, useAmlVersion } from "@/modules/risk/aml-store";
import { payoutFraudBlock, useFraudVersion } from "@/lib/payout-fraud-store";
import { checkBlacklistMatch, type BlacklistMatchResult } from "@/lib/kyc-blacklist-store";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { demoPayoutsSchema } from "@/lib/platform/validation";
import { emitLifecycle } from "@pfaas/lifecycle";
import { findCrossAppPayout } from "@/lib/platform/cross-app-intake";

/**
 * Session-scoped payout decision store.
 *
 * Approve / Reject / Request-Info actions can originate from several
 * surfaces (payout table rows, Pending review cards, the dashboard
 * Payout Queue widget). This store is the single source of truth for
 * those in-session decisions: every surface renders from
 * `effectivePayoutStatus()` and subscribes via `usePayoutVersion()`,
 * so a decision made anywhere updates every payout view instantly —
 * instead of the previous toast-only behavior that left rows pending.
 */
export type PayoutDecision =
  | "approved"
  | "pending-checker"
  | "rejected"
  | "info-requested"
  | "processing"
  | "paid"
  | "escalated"
  | "failed";

// Rehydrate decisions from a previous visit (demo persistence).
/**
 * R3-F02 — why a payout is frozen by AML. Payout decision surfaces (table
 * row, review panel, queue widget, batch toolbar) render this as a blocked
 * badge + disabled Approve with the case ID in the reason.
 */
export interface PayoutAmlBlock {
  caseId: string;
  traderId: string;
  traderName: string;
  typology: string;
  risk: string;
  slaDue: string;
}

/** The active AML hold blocking a payout, or null when it may proceed. */
export function payoutAmlBlock(reference: string): PayoutAmlBlock | null {
  const p = seedPayouts.find((x) => x.reference === reference);
  const c = p ? getAmlHoldCaseForTrader(p.traderId) : undefined;
  if (!p || !c) return null;
  return { caseId: c.id, traderId: c.traderId, traderName: c.traderName, typology: c.typology, risk: c.risk, slaDue: c.slaDue };
}

/**
 * R3-F02 — every decision made through `applyPayoutDecision` returns this so
 * surfaces can report a block instead of toasting a success that did not
 * happen. Rejections/info/escalations are never AML-blocked (they move no
 * money); release of the hold itself requires compliance.aml.approve on the
 * AML case detail (four-eyes, R2-07).
 */
export type PayoutDecisionResult =
  | { ok: true; cached?: boolean; }
  | { ok: false; reason: string; caseId: string; cached?: boolean; };

/** Active Sanctions / Blacklist match blocking a payout, or null when clear. */
export function payoutBlacklistBlock(reference: string): BlacklistMatchResult & { traderId?: string } {
  const p = seedPayouts.find((x) => x.reference === reference) ?? findCrossAppPayout(reference);
  if (!p) return { matched: false };
  const trader = seedTraders.find((t) => t.id === p.traderId);
  const res = checkBlacklistMatch({
    email: trader?.email,
    country: trader?.country,
  });
  return { ...res, traderId: p.traderId };
}

/** Pending payouts a case's hold currently freezes (AML case detail shows these). */
export function payoutsHeldByCase(caseId: string): Payout[] {
  const c = getAmlCase(caseId);
  if (!c || !c.payoutHold) return [];
  return seedPayouts.filter((p) => p.traderId === c.traderId && effectivePayoutStatus(p) === "pending");
}

// Rehydrate decisions from a previous visit (demo persistence).
// Older persisted rows only carry `status`/`at` — fill the W8/W15
// execution fields with defaults so every entry satisfies the shape.
type StoredDecision = {
  status: PayoutDecision;
  at: string;
  providerTransactionId: string;
  statusHistory: string[];
  operatorName: string;
  makerOperatorName?: string;
  clientIdempotencyKey?: string;
};
const decisions = new Map<string, StoredDecision>(
  Object.entries(loadDemoState("payouts", demoPayoutsSchema, {})).map(
    ([ref, d]): [string, StoredDecision] => [
      ref,
      {
        status: d.status,
        at: d.at,
        providerTransactionId: d.providerTransactionId ?? "",
        statusHistory: d.statusHistory ?? [],
        operatorName: d.operatorName ?? "unknown-operator",
        ...(d.makerOperatorName ? { makerOperatorName: d.makerOperatorName } : {}),
        ...(d.clientIdempotencyKey ? { clientIdempotencyKey: d.clientIdempotencyKey } : {}),
      },
    ],
  ),
);
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version += 1;
  saveDemoState("payouts", Object.fromEntries(decisions));
  syncBadge();
  listeners.forEach((l) => l());
}

/**
 * PRD §4.6.2 pending_payouts sidebar badge — count every payout still
 * pending after session decisions (escalated/info-requested stay pending).
 */
function syncBadge() {
  let n = 0;
  for (const p of seedPayouts) {
    if (effectivePayoutStatus(p) === "pending") n += 1;
  }
  setNavBadge("payouts-pending", n);
}

/** Record a decision for a payout (keyed by its unique reference). */
export function applyPayoutDecision(
  reference: string,
  decision: PayoutDecision,
  // R7 I4 — `automated` marks a rules-engine decision: the lifecycle
  // payload carries it so consumers (trader inbox bridge) can suppress the
  // generic receipt in favour of the `payout.auto-decided` one.
  // R7 — Idempotency key: every decision can carry a `clientIdempotencyKey` to
  // make the write-idempotent; repeated calls with the same key return the
  // existing decision without re-auditing or re-emitting.
  opts?: { reason?: string; complianceOverrideReason?: string; automated?: boolean; ruleId?: string; providerTransactionId?: string; operatorName?: string; clientIdempotencyKey?: string },
): PayoutDecisionResult {
  // Fixture payout, or a cross-app intake row (R2-W3-01) — the audit entry
  // must name the real trader/amount for either source.
  const p = seedPayouts.find((x) => x.reference === reference) ?? findCrossAppPayout(reference);
  const who = p ? p.traderName : reference;
  const amount = p ? `${p.amount} ${p.currency}` : "";

  // R3-F02 enforcement chokepoint: a frozen AML case blocks every decision
  // that would move money (approve / process / pay), whichever surface it
  // originates from — single row, review panel, queue widget or batch.
  if (decision === "approved" || decision === "processing" || decision === "paid") {
    const bl = payoutBlacklistBlock(reference);
    if (bl.matched && !opts?.complianceOverrideReason?.trim()) {
      const reason = `Sanctions / Blacklist Match: ${bl.reason ?? "Blocked identity or jurisdiction"}`;
      recordAudit({
        action: "Payout decision blocked by Sanctions / Blacklist",
        entity: "payout",
        entityId: reference,
        summary: `${who} — ${amount} (${decision}) blocked: ${reason}`,
        severity: "warning",
      });
      return { ok: false, reason, caseId: "SANCTIONS-MATCH" };
    }
    if (bl.matched && opts?.complianceOverrideReason?.trim()) {
      recordAudit({
        action: "Payout Sanctions / Blacklist compliance override",
        entity: "payout",
        entityId: reference,
        summary: `${who} — ${amount} override: ${opts.complianceOverrideReason.trim()}`,
        severity: "warning",
      });
    }
    const block = payoutAmlBlock(reference);
    if (block) {
      const reason = `${block.caseId} — ${block.typology} (${block.risk} risk)`;
      recordAudit({
        action: "Payout decision blocked by AML hold",
        entity: "payout",
        entityId: reference,
        summary: `${who} — ${amount} (${decision}) blocked: ${reason}`,
        severity: "warning",
      });
      return { ok: false, reason, caseId: block.caseId };
    }
    // R9 W2 UC-O5 — same chokepoint for the fraud queue: a `blocked`
    // flag refuses every money-moving decision until cleared. The
    // surfaces disable Approve with this reason; the store is the real
    // enforcement (batch pre-flight and the rules engine land here too).
    const fraud = payoutFraudBlock(reference);
    if (fraud) {
      recordAudit({
        action: "Payout decision blocked by fraud hold",
        entity: "payout",
        entityId: reference,
        summary: `${who} — ${amount} (${decision}) blocked: ${fraud.reason}`,
        severity: "warning",
      });
      return { ok: false, reason: fraud.reason, caseId: fraud.flagId };
    }
  }

  // R7 — Idempotency key: if a decision with this key already exists,
  // return the cached decision without re-auditing or re-emitting.
  // (The map is keyed by payout reference, so search values for the key.)
  if (opts?.clientIdempotencyKey) {
    const cached = [...decisions.values()].find(
      (d) => d.clientIdempotencyKey === opts.clientIdempotencyKey,
    );
    if (cached) {
      recordAudit({
        action: "Idempotent payout decision reused",
        entity: "payout",
        entityId: reference,
        summary: `Reused cached decision ${cached.status} for reference ${reference}`,
        severity: "info",
      });
      return { ok: true, cached: true };
    }
  }
  // W8 - Post-approval execution pipeline: generate provider transaction ID
  const providerTransactionId = opts?.providerTransactionId ?? `payout-${Date.now()}-${reference}`;
  
  // W15 - Four-eyes tracking: capture operator identity for batch approvals
  const operatorName = opts?.operatorName ?? "unknown-operator";

  // W15 - Payout-method-verified gate: require provider transaction ID for approved decisions
  if (decision === "approved" && !opts?.providerTransactionId) {
    recordAudit({
      action: "Payout approval blocked: provider transaction ID missing",
      entity: "payout",
      entityId: reference,
      summary: `${who} — ${amount} (${decision}) cannot proceed without providerTransactionId`,
      severity: "warning",
    });
    return { ok: false, reason: "Provider transaction ID required for approval", caseId: "validation-failed" };
  }

  // Record decision with provider tracking and four-eyes audit trail
  const existingDecision = decisions.get(reference);
  if (
    decision === "approved" &&
    existingDecision?.status === "pending-checker" &&
    existingDecision.makerOperatorName &&
    existingDecision.makerOperatorName.toLowerCase() === operatorName.toLowerCase()
  ) {
    const reason = `4-Eyes Violation: ${operatorName} staged Stage-1 approval; a different senior operator must sign Stage-2.`;
    recordAudit({
      action: "Payout 4-eyes self-approval blocked",
      entity: "payout",
      entityId: reference,
      summary: `${who} — ${amount}: ${reason}`,
      severity: "warning",
    });
    return { ok: false, reason, caseId: "four-eyes-violation" };
  }

  const statusHistory = existingDecision?.statusHistory
    ? [...existingDecision.statusHistory, `${new Date().toISOString()} - ${decision} (${operatorName})`]
    : [`${new Date().toISOString()} - ${decision} (${operatorName})`];

  const makerOperatorName =
    decision === "pending-checker"
      ? operatorName
      : existingDecision?.makerOperatorName;

  // R7 — idempotency key support (stored under the type's field name)
  const idempotencyKey = opts?.clientIdempotencyKey;
  decisions.set(reference, {
    status: decision,
    at: new Date().toISOString(),
    providerTransactionId,
    statusHistory,
    operatorName,
    ...(makerOperatorName ? { makerOperatorName } : {}),
    ...(idempotencyKey ? { clientIdempotencyKey: idempotencyKey } : {}),
  });
  
  // W15 - Four-eyes audit: log operator identity for batch approvals
  if (decision === "approved" && opts?.automated === false) {
    recordAudit({
      action: "Payout approved by operator",
      entity: "payout",
      entityId: reference,
      summary: `${who} — ${amount} (${decision}) approved via ${operatorName} with providerTransactionId ${providerTransactionId}`,
      severity: "info",
    });
  }

  // Audit chokepoint (lib/audit.ts): every decision surface — table row,
  // review card, dashboard widget, batch action — lands here, so the
  // trail is written exactly once per decision regardless of entry point.
  recordAudit({
    action:
      decision === "approved"
        ? "Approved payout"
        : decision === "rejected"
          ? "Rejected payout"
          : decision === "escalated"
            ? "Escalated payout"
            : decision === "processing"
              ? "Payout processing started"
              : decision === "paid"
                ? "Payout marked paid"
                : "Requested payout info",
    entity: "payout",
    entityId: reference,
    summary: opts?.reason
      ? `${who} — ${amount} (${decision}): ${opts.reason}`
      : `${who} — ${amount} (${decision})`,
    severity: decision === "rejected" || decision === "escalated" ? "warning" : "info",
  });
  // R2-W3-01 publish point — every payout surface (queue, history, hub,
  // trader app via the shared log) updates from this one emission.
  emitLifecycle({
    entity: { kind: "payout", id: reference },
    name: `payout.${decision}`,
    actor: "prop-admin",
    key: `${reference}:${decision}`,
    payload: {
      reference,
      trader: who,
      amount: p?.amount ?? null,
      reason: opts?.reason ?? null,
      // R10 — join keys for the scaling / profit-split evaluators: they
      // match `payout.paid` back to their per-account progress rows.
      traderId: p?.traderId ?? null,
      accountId: p?.accountId ?? null,
      accountName: p?.accountName ?? null,
      ...(opts?.automated ? { automated: true, ruleId: opts.ruleId ?? null } : {}),
      providerTransactionId: providerTransactionId,
    },
  });
  emit();
  return { ok: true };
}

export function getPayoutDecision(reference: string) {
  return decisions.get(reference);
}

/**
 * Effective status of a payout, honoring session decisions.
 * - "info-requested" keeps the payout pending (the trader was contacted,
 *   the queue position is unchanged).
 * - "escalated" (PRD §4.5 multi-level approval) also keeps the payout
 *   pending — it waits for senior sign-off; surfaces read
 *   `payoutEscalated()` to surface the escalation badge.
 * - "processing" / "paid" advance the lifecycle (PRD POST
 *   /payouts/:id/process).
 */
export function effectivePayoutStatus(
  p: Pick<Payout, "reference" | "status">,
): Payout["status"] {
  const d = decisions.get(p.reference);
  if (!d) return p.status;
  if (d.status === "approved") return "approved";
  if (d.status === "rejected") return "rejected";
  if (d.status === "processing") return "processing";
  if (d.status === "paid") return "paid";
  if (d.status === "escalated" || d.status === "pending-checker") return "pending";
  if (d.status === "failed") return "failed";
  return p.status;
}

/** True when the payout was escalated for senior/multi-level approval. */
export function payoutEscalated(reference: string): boolean {
  return decisions.get(reference)?.status === "escalated";
}

/** Non-null when Stage-1 Maker approved and awaiting distinct Checker sign-off. */
export function payoutPendingChecker(
  reference: string,
): { makerOperatorName: string; at: string } | null {
  const d = decisions.get(reference);
  if (!d || d.status !== "pending-checker") return null;
  return {
    makerOperatorName: d.makerOperatorName ?? d.operatorName,
    at: d.at,
  };
}

/** Subscribe the calling component to store mutations (re-renders on change). */
export function usePayoutVersion(): number {
  // R3-F02: an AML hold release/creation (AML store) changes which payouts
  // are decidable, so payout surfaces subscribe to both stores here.
  // R9 W2: a fraud verdict (block/clear) does the same — clearing a flag
  // must restore the Approve button on every surface at once.
  const amlV = useAmlVersion();
  const fraudV = useFraudVersion();
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v + amlV + fraudV;
}

// Seed the sidebar badge at boot (this module is imported by the payouts
// manifest, which module-bootstrap loads eagerly).
syncBadge();
