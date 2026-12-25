"use client";
/**
 * R2-10 — Global Consent & Suppression Ledger store (round-3 depth uplift).
 *
 * The contributing-tenant evidence model becomes a real drill-down: each
 * ledger row carries structured tenant receipts/events (consent wording,
 * policy version, source, provider reference, capture context) instead of
 * one-line strings, and the stub "exported (dummy)" toast becomes a real
 * ESP-importable suppression file built from the ledger.
 *
 * Service contract:
 *  • listLedger / ledgerRow — rows with structured evidence
 *  • receiptDetail — the drill-down payload shown per contributing receipt
 *  • exportSuppression — deterministic RFC 4180 CSV (identity, state,
 *    tenants, evidence refs, first/last seen) + audit entry
 */
import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { csvCell } from "./bundle-utils";

export type GState = "suppressed" | "bounced" | "complained" | "opted_out" | "clear";
export type EvidenceKind =
  | "consent-receipt"   // N10 receipt (grant/withdrawal wording)
  | "optout-receipt"    // channel opt-out (STOP, unsubscribe)
  | "complaint-event"   // ISP complaint feedback loop
  | "bounce-event"      // delivery bounce
  | "spamtrap-event";   // trap / seed-list hit

/** One contributing-tenant evidence record — the drill-down unit (AC-2). */
export interface TenantReceipt {
  id: string;
  tenant: string;
  kind: EvidenceKind;
  at: string;
  summary: string;
  /** Consent wording shown to the data subject (receipts only). */
  wording?: string;
  /** Where the evidence was captured: form / esp / carrier / feedback-loop. */
  source?: string;
  policyVersion?: string;
  channel?: string;
  providerRef?: string;
  /** Capture context (IP / user agent) held with the receipt. */
  ip?: string;
}

export interface LedgerRow {
  id: string;
  identity: string;
  state: GState;
  tenants: string[];
  receipts: TenantReceipt[];
  first: string;
  latest: string;
}

export interface EnforcementRule {
  id: string;
  label: string;
  description: string;
  hits: number;
  enabled: boolean;
}

const BASE_TS = Date.UTC(2026, 11, 25, 9, 0, 0);
const daysAgo = (d: number) => new Date(BASE_TS - d * 86_400_000).toISOString();

const LEDGER_STORAGE_KEY = "pfaas:platform-admin:consent-ledger-v2";

const SEED_ROWS: LedgerRow[] = [
  {
    id: "g1", identity: "h:9f2a…@mailinator.com", state: "suppressed",
    tenants: ["Alpha Capital", "Beta Trading"], first: "2026-08-01", latest: "2026-12-13",
    receipts: [
      {
        id: "rcpt-a1", tenant: "Alpha Capital", kind: "spamtrap-event", at: daysAgo(12),
        summary: "Trap address hit on Q4 Scale send",
        source: "esp:sendgrid", channel: "email", providerRef: "sg-evt-88213",
        ip: "203.0.113.44", wording: "n/a — trap address, no consent on record",
      },
      {
        id: "ev-b7", tenant: "Beta Trading", kind: "complaint-event", at: daysAgo(8),
        summary: "ISP complaint (feedback loop)",
        source: "feedback-loop", channel: "email", providerRef: "fbl-yahoo-5510",
        policyVersion: "privacy-2026.09", ip: "198.51.100.7",
        wording: "You signed up to product updates; one-click unsubscribe was present in the footer.",
      },
      {
        id: "rcpt-a9", tenant: "Alpha Capital", kind: "consent-receipt", at: daysAgo(90),
        summary: "Original marketing consent granted",
        source: "form", channel: "email", policyVersion: "privacy-2026.06",
        ip: "203.0.113.10",
        wording: "Yes — email me trading challenges and offers from AlphaOne. I can unsubscribe anytime.",
      },
    ],
  },
  {
    id: "g2", identity: "h:ab44…@disposable.test", state: "bounced",
    tenants: ["Gamma Futures"], first: "2026-10-12", latest: "2026-11-29",
    receipts: [
      {
        id: "b-441", tenant: "Gamma Futures", kind: "bounce-event", at: daysAgo(26),
        summary: "Hard bounce — 550 mailbox unavailable",
        source: "esp:mailchimp", channel: "email", providerRef: "mc-bounce-441",
        ip: "192.0.2.19",
      },
      {
        id: "rule-disposable", tenant: "Gamma Futures", kind: "spamtrap-event", at: daysAgo(26),
        summary: "Disposable domain rule (hits: 142)",
        source: "global-rule", channel: "email", policyVersion: "suppression-rules-2026.10",
      },
    ],
  },
  {
    id: "g3", identity: "h:cc10…+1555", state: "opted_out",
    tenants: ["Alpha Capital"], first: "2026-09-20", latest: "2026-11-07",
    receipts: [
      {
        id: "sms-out-77", tenant: "Alpha Capital", kind: "optout-receipt", at: daysAgo(48),
        summary: "SMS opt-out received (STOP)",
        source: "carrier", channel: "sms", providerRef: "tw-STOP-7781",
        policyVersion: "privacy-2026.06", ip: "—",
        wording: "Reply STOP to +1 555 0100 — \"Sorry to see you go. You will receive no further messages.\"",
      },
    ],
  },
];

const SEED_RULES: EnforcementRule[] = [
  { id: "rule-disposable", label: "Disposable domains", description: "Auto-block throwaway email domains at intake and send time.", hits: 142, enabled: true },
  { id: "rule-bounce", label: "Hard bounce >= 2", description: "Suppress after 2 consecutive 5xx mailbox failures across tenants.", hits: 89, enabled: true },
  { id: "rule-complaint", label: "ISP Complaint FBL", description: "Immediately promote Yahoo/Gmail/Outlook complaints to fleet suppression.", hits: 34, enabled: true },
  { id: "rule-sms-stop", label: "Carrier STOP keywords", description: "Honor global SMS/WhatsApp STOP opt-outs across all brands.", hits: 51, enabled: true },
];

interface PersistedLedger {
  rows: LedgerRow[];
  rules: EnforcementRule[];
}

function loadLedger(): PersistedLedger {
  if (typeof window === "undefined") return { rows: SEED_ROWS, rules: SEED_RULES };
  try {
    const raw = window.localStorage.getItem(LEDGER_STORAGE_KEY);
    if (!raw) return { rows: SEED_ROWS, rules: SEED_RULES };
    const parsed = JSON.parse(raw) as Partial<PersistedLedger>;
    return {
      rows: Array.isArray(parsed.rows) && parsed.rows.length > 0 ? parsed.rows : SEED_ROWS,
      rules: Array.isArray(parsed.rules) && parsed.rules.length > 0 ? parsed.rules : SEED_RULES,
    };
  } catch {
    return { rows: SEED_ROWS, rules: SEED_RULES };
  }
}

let ledgerState: PersistedLedger = loadLedger();

function saveLedger(next: PersistedLedger) {
  ledgerState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  emit();
}

export function listLedger(): LedgerRow[] { return ledgerState.rows; }
export function listEnforcementRules(): EnforcementRule[] { return ledgerState.rules; }
export function ledgerRow(id: string): LedgerRow | undefined { return ledgerState.rows.find((r) => r.id === id); }

/** Drill-down rows for a ledger identity (AC-2: every row traces to evidence). */
export function receiptDetail(rowId: string): TenantReceipt[] {
  return ledgerRow(rowId)?.receipts ?? [];
}

export function addManualSuppression(
  input: {
    identity: string;
    state: GState;
    tenantName: string;
    reason: string;
    channel: string;
  },
  actor = "operator",
): LedgerRow {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();
  const id = `g-${Date.now().toString(36)}`;
  const row: LedgerRow = {
    id,
    identity: input.identity.trim(),
    state: input.state,
    tenants: [input.tenantName],
    first: today,
    latest: today,
    receipts: [
      {
        id: `dpo-${Date.now().toString(36)}`,
        tenant: input.tenantName,
        kind: input.state === "opted_out" ? "optout-receipt" : input.state === "bounced" ? "bounce-event" : "complaint-event",
        at: nowIso,
        summary: input.reason.trim() || `Manual DPO suppression (${input.state})`,
        source: "dpo-console",
        channel: input.channel,
        policyVersion: "privacy-2026.12",
      },
    ],
  };
  saveLedger({ ...ledgerState, rows: [row, ...ledgerState.rows] });
  recordAudit({
    actor,
    action: "suppression.manual_add",
    target: row.identity,
    severity: "warning",
    detail: `Added manual ${row.state} suppression for ${row.identity} (${row.tenants.join(", ")}) — ${row.receipts[0].summary}`,
  });
  return row;
}

export function clearSuppression(id: string, actor = "operator", reason = "False positive cleared"): void {
  const target = ledgerState.rows.find((r) => r.id === id);
  if (!target) return;
  saveLedger({
    ...ledgerState,
    rows: ledgerState.rows.map((r) => (r.id === id ? { ...r, state: "clear", latest: new Date().toISOString().slice(0, 10) } : r)),
  });
  recordAudit({
    actor,
    action: "suppression.cleared",
    target: target.identity,
    severity: "warning",
    detail: `Cleared suppression on ${target.identity} — ${reason}`,
  });
}

export function toggleEnforcementRule(ruleId: string, actor = "operator"): EnforcementRule | undefined {
  const target = ledgerState.rules.find((r) => r.id === ruleId);
  if (!target) return undefined;
  const nextRule = { ...target, enabled: !target.enabled };
  saveLedger({
    ...ledgerState,
    rules: ledgerState.rules.map((r) => (r.id === ruleId ? nextRule : r)),
  });
  recordAudit({
    actor,
    action: nextRule.enabled ? "suppression.rule_enabled" : "suppression.rule_disabled",
    target: nextRule.label,
    severity: nextRule.enabled ? "info" : "warning",
    detail: `Enforcement rule "${nextRule.label}" ${nextRule.enabled ? "enabled" : "disabled"}.`,
  });
  return nextRule;
}

export interface SuppressionExport {
  ok: boolean;
  filename: string;
  mime: string;
  content: string;
  count: number;
}

/**
 * ESP-importable suppression file: deterministic (sorted by identity) RFC
 * 4180 CSV with the evidence references that justify each suppression, so
 * a provider import and a regulator review read the same artifact.
 */
export function exportSuppression(rows: LedgerRow[], actor = "operator"): SuppressionExport {
  const sorted = [...rows].sort((a, b) => a.identity.localeCompare(b.identity));
  const filename = `suppression-global-${new Date().toISOString().slice(0, 10)}.csv`;
  if (sorted.length === 0) {
    return { ok: false, filename, mime: "text/csv", content: "", count: 0 };
  }
  const header = [
    "identity_hash", "state", "tenants", "evidence_count", "evidence_refs",
    "first_seen", "last_seen", "reason",
  ];
  const lines = sorted.map((r) =>
    [
      csvCell(r.identity),
      r.state,
      csvCell(r.tenants.join("; ")),
      r.receipts.length,
      csvCell(r.receipts.map((e) => `${e.tenant}:${e.id}`).join("; ")),
      r.first,
      r.latest,
      csvCell(r.receipts[0]?.summary ?? r.state),
    ].join(","),
  );
  const content = [header.join(","), ...lines].join("\n") + "\n";
  recordAudit({
    actor,
    action: "suppression.export",
    target: "global-ledger",
    detail: `${sorted.length} suppressed identity(ies) exported as ESP-importable CSV (${filename}); evidence refs included`,
    severity: "info",
  });
  return { ok: true, filename, mime: "text/csv", content, count: sorted.length };
}

/* ------------------------------------------------------------------ */

/* R13 P1-2 — the global enforcement toggle is a real operational
 * setting; it must survive reload (an audit row describing a change
 * that did not survive is itself an audit defect). */
const ENFORCE_STORAGE_KEY = "pfaas:platform-admin:consent-enforcement";

function loadEnforce(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(ENFORCE_STORAGE_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

let enforceGlobal = loadEnforce();

/** Current global-vs-per-tenant suppression enforcement state. */
export function isGlobalEnforcementOn(): boolean { return enforceGlobal; }

/** Toggle enforcement and persist it. Returns the new value. */
export function setGlobalEnforcement(on: boolean): boolean {
  enforceGlobal = on;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ENFORCE_STORAGE_KEY, on ? "1" : "0");
    } catch {
      /* quota — value stays in memory for this session */
    }
  }
  emit();
  return enforceGlobal;
}

const listeners = new Set<() => void>();
let version = 0;
let storageBound = false;
function bindStorage() {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === LEDGER_STORAGE_KEY || e.key === ENFORCE_STORAGE_KEY || e.key === null) {
      ledgerState = loadLedger();
      enforceGlobal = loadEnforce();
      version += 1;
      listeners.forEach((l) => l());
    }
  });
}
function emit() {
  version += 1;
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void): () => void {
  bindStorage();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribe the calling component to ledger-store mutations. */
export function useLedgerVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}

/** Force a refresh after page-local mutations (enforcement toggle etc.). */
export function touchLedger(): void { emit(); }
