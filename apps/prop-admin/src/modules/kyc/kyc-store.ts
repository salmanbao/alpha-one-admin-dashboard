"use client";

import { useEffect, useState } from "react";
import type { KycRecord } from "@/lib/platform/mock-data";
import { kycRecords as seedKyc, traders as seedTraders } from "@/lib/platform/mock-data";
import { setNavBadge } from "@/lib/platform/nav-badges";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { demoKycSchema } from "@/lib/platform/validation";
import { emitLifecycle } from "@pfaas/lifecycle";
import { findCrossAppKyc } from "@/lib/platform/cross-app-intake";
import { checkBlacklistMatch, type BlacklistMatchResult } from "@/lib/kyc-blacklist-store";

/**
 * Session-scoped KYC decision store.
 *
 * Approve / Reject / Request-Info actions mutate this store; the KYC
 * overview KPIs, review queue, risk page and widgets all render from
 * `effectiveKycStatus()` and subscribe via `useKycVersion()`, so a
 * decision made on any row instantly updates every KYC surface.
 */
export type KycDecision = "approved" | "rejected" | "info-requested";

// Rehydrate decisions from a previous visit (demo persistence).
const decisions = new Map<string, { status: KycDecision; at: string }>(
  Object.entries(loadDemoState("kyc", demoKycSchema, {})),
);
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version += 1;
  saveDemoState("kyc", Object.fromEntries(decisions));
  syncBadge();
  listeners.forEach((l) => l());
}

/**
 * PRD §4.6.2 pending_kyc sidebar badge — every record still awaiting a
 * decision (pending or in review) counts, across all tenants.
 */
function syncBadge() {
  let n = 0;
  for (const r of seedKyc) {
    const s = effectiveKycStatus(r);
    if (s === "pending" || s === "review") n += 1;
  }
  setNavBadge("kyc", n);
}

export type KycDecisionResult =
  | { ok: true }
  | { ok: false; reason: string; source: "tenant-blacklist" | "global-sanctions" };

/** Check whether a KYC applicant matches tenant blacklist or global sanctions. */
export function kycBlacklistMatch(
  recordOrId: string | Pick<KycRecord, "id" | "traderId" | "country">,
): BlacklistMatchResult {
  const r =
    typeof recordOrId === "string"
      ? seedKyc.find((x) => x.id === recordOrId) ?? findCrossAppKyc(recordOrId)
      : recordOrId;
  if (!r) return { matched: false };
  const trader = seedTraders.find((t) => t.id === r.traderId);
  return checkBlacklistMatch({
    email: trader?.email,
    country: r.country || trader?.country,
    documentId: r.id,
  });
}

export function applyKycDecision(
  recordId: string,
  decision: KycDecision,
  opts?: { reason?: string; complianceOverrideReason?: string },
): KycDecisionResult {
  const r = seedKyc.find((x) => x.id === recordId) ?? findCrossAppKyc(recordId);
  const who = r ? r.traderName : recordId;

  if (decision === "approved") {
    const match = kycBlacklistMatch(recordId);
    if (match.matched && !opts?.complianceOverrideReason?.trim()) {
      const reason = `Sanctions / Blacklist Match: ${match.reason ?? "Blocked identity or jurisdiction"}`;
      recordAudit({
        action: "KYC approval blocked by Sanctions / Blacklist",
        entity: "kyc",
        entityId: recordId,
        summary: `${who} — ${reason}`,
        severity: "warning",
      });
      return {
        ok: false,
        reason,
        source: match.source ?? "tenant-blacklist",
      };
    }
    if (match.matched && opts?.complianceOverrideReason?.trim()) {
      recordAudit({
        action: "KYC Sanctions / Blacklist compliance override",
        entity: "kyc",
        entityId: recordId,
        summary: `${who} — override granted: ${opts.complianceOverrideReason.trim()} (match: ${match.reason})`,
        severity: "warning",
      });
    }
  }

  decisions.set(recordId, { status: decision, at: new Date().toISOString() });
  recordAudit({
    action:
      decision === "approved"
        ? "Approved KYC"
        : decision === "rejected"
          ? "Rejected KYC"
          : "Requested KYC info",
    entity: "kyc",
    entityId: recordId,
    summary: opts?.complianceOverrideReason
      ? `${who} — Compliance override: ${opts.complianceOverrideReason}`
      : opts?.reason
        ? `${who} — ${opts.reason}`
        : `${who} — ${decision}`,
    severity: decision === "rejected" ? "warning" : "info",
  });
  // R2-W3-01 publish point: one typed event per verdict; the trader app's
  // status card and every queue reading this log update from it.
  emitLifecycle({
    entity: { kind: "kyc", id: recordId },
    name: `kyc.${decision}`,
    actor: "prop-admin",
    key: `${recordId}:${decision}`,
    payload: {
      trader: who,
      reason: opts?.complianceOverrideReason ?? opts?.reason ?? null,
    },
  });
  emit();
  return { ok: true };
}

export function getKycDecision(recordId: string) {
  return decisions.get(recordId);
}

/** Re-initiate a KYC review (operator restarts the verification flow). */
export function reinitiateKyc(recordId: string, who: string) {
  decisions.set(recordId, { status: "info-requested", at: new Date().toISOString() });
  recordAudit({
    action: "Re-initiated KYC",
    entity: "kyc",
    entityId: recordId,
    summary: `${who} — KYC review restarted`,
    severity: "info",
  });
  emitLifecycle({
    entity: { kind: "kyc", id: recordId },
    name: "kyc.reviewing",
    actor: "prop-admin",
    key: `${recordId}:reinitiated`,
    payload: { trader: who },
  });
  emit();
}

/** Operator requests KYC submission from the trader. */
export function requestKyc(recordId: string, who: string) {
  decisions.set(recordId, { status: "info-requested", at: new Date().toISOString() });
  recordAudit({
    action: "Requested KYC submission",
    entity: "kyc",
    entityId: recordId,
    summary: `${who} — KYC requested`,
    severity: "info",
  });
  emitLifecycle({
    entity: { kind: "kyc", id: recordId },
    name: "kyc.document-requested",
    actor: "prop-admin",
    key: `${recordId}:requested`,
    payload: { trader: who },
  });
  emit();
}

/**
 * Effective status of a KYC record, honoring session decisions.
 * "info-requested" moves the record into the review state (the applicant
 * was contacted and the submission is being re-checked).
 */
export function effectiveKycStatus(
  r: Pick<KycRecord, "id" | "status">,
): KycRecord["status"] {
  const d = decisions.get(r.id);
  if (!d) return r.status;
  if (d.status === "approved") return "approved";
  if (d.status === "rejected") return "rejected";
  if (d.status === "info-requested") return "info-requested";
  return "review";
}

/** Subscribe the calling component to store mutations. */
export function useKycVersion(): number {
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

// Seed the sidebar badge at boot (this module is imported by the kyc
// manifest, which module-bootstrap loads eagerly).
syncBadge();
