"use client";

/**
 * Churn Prevention rules & persisted interventions store.
 * Uses useSyncExternalStore + cross-tab storage sync.
 */

import { useSyncExternalStore } from "react";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";

export interface ChurnRule {
  id: string;
  name: string;
  trigger: string;
  action: string;
  triggered30d: number;
  saved30d: number;
  status: "active" | "paused";
}

export interface ChurnInterventionRecord {
  id: string;
  tenantId: string;
  tenantName: string;
  kind: "outreach" | "retention_offer";
  discountPct?: number;
  months?: number;
  note: string;
  actor: string;
  at: string;
}

const STORAGE_KEY = "pfaas:platform-admin:churn-rules";
const INTERVENTIONS_KEY = "pfaas:platform-admin:churn-interventions:v1";

const SEED_RULES: ChurnRule[] = [
  { id: "rule-failed-payment", name: "Failed payment escalation", trigger: "2+ failed charges", action: "Dunning email, 7d grace, then account pause warning", triggered30d: 34, saved30d: 48200, status: "active" },
  { id: "rule-usage-decline", name: "Usage decline", trigger: "Usage -50% MoM", action: "Check-in email + success-manager task", triggered30d: 18, saved30d: 21400, status: "active" },
  { id: "rule-inactivity", name: "Inactivity window", trigger: "No login 30d", action: "Win-back series (3 emails over 14d)", triggered30d: 52, saved30d: 15900, status: "active" },
  { id: "rule-downgrade-intent", name: "Downgrade intent", trigger: "Pricing/downgrade page x3", action: "Retention offer (10% off 3 months)", triggered30d: 9, saved30d: 8600, status: "active" },
];

function loadRules(): ChurnRule[] {
  if (typeof window === "undefined") return SEED_RULES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED_RULES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as ChurnRule[]) : SEED_RULES;
  } catch {
    return SEED_RULES;
  }
}

function loadInterventions(): ChurnInterventionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(INTERVENTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChurnInterventionRecord[]) : [];
  } catch {
    return [];
  }
}

let rules: ChurnRule[] = loadRules();
let interventions: ChurnInterventionRecord[] = loadInterventions();
let version = 0;
let seq = 0;
const listeners = new Set<() => void>();
let storageBound = false;

function bindStorage() {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY || e.key === INTERVENTIONS_KEY || e.key === null) {
      rules = loadRules();
      interventions = loadInterventions();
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

function persistRules(next: ChurnRule[]) {
  rules = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  emit();
}

function persistInterventions(next: ChurnInterventionRecord[]) {
  interventions = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(INTERVENTIONS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  emit();
}

export function listChurnRules(): ChurnRule[] {
  return rules;
}

export function listChurnInterventions(): ChurnInterventionRecord[] {
  return interventions;
}

export function recordChurnIntervention(
  input: Omit<ChurnInterventionRecord, "id" | "at">,
): ChurnInterventionRecord {
  seq += 1;
  const created: ChurnInterventionRecord = {
    ...input,
    id: `civ-${Date.now().toString(36)}-${seq}`,
    at: new Date().toISOString(),
  };
  persistInterventions([created, ...interventions]);
  recordAudit({
    actor: input.actor,
    action: input.kind === "retention_offer" ? "churn.retention_offer_sent" : "churn.outreach_logged",
    target: input.tenantName,
    tenantId: input.tenantId,
    severity: (input.discountPct ?? 0) > 20 ? "warning" : "info",
    detail:
      input.kind === "retention_offer"
        ? `Retention offer (${input.discountPct}% off for ${input.months}mo) logged for ${input.tenantName}: ${input.note}`
        : `Outreach logged for ${input.tenantName}: ${input.note}`,
  });
  return created;
}

export function toggleChurnRule(id: string, actor = "Platform Operator"): ChurnRule | undefined {
  const target = rules.find((r) => r.id === id);
  if (!target) return undefined;
  const next: ChurnRule = { ...target, status: target.status === "active" ? "paused" : "active" };
  persistRules(rules.map((r) => (r.id === id ? next : r)));
  recordAudit({
    actor,
    action: `churn.rule_${next.status === "active" ? "resume" : "pause"}`,
    target: id,
    detail: `Rule "${target.name}" ${next.status === "active" ? "resumed" : "paused"}`,
    severity: next.status === "active" ? "info" : "warning",
  });
  return next;
}

export function createChurnRule(
  input: { name: string; trigger: string; action: string },
  actor = "Platform Operator",
): ChurnRule {
  seq += 1;
  const created: ChurnRule = {
    id: `rule-${Date.now().toString(36)}-${seq}`,
    name: input.name.trim(),
    trigger: input.trigger.trim(),
    action: input.action.trim(),
    triggered30d: 0,
    saved30d: 0,
    status: "active",
  };
  persistRules([created, ...rules]);
  recordAudit({
    actor,
    action: "churn.rule_created",
    target: created.id,
    detail: `Created churn rule "${created.name}" (${created.trigger} — ${created.action})`,
    severity: "info",
  });
  return created;
}

export function updateChurnRule(
  id: string,
  patch: { name: string; trigger: string; action: string },
  actor = "Platform Operator",
): ChurnRule | undefined {
  const target = rules.find((r) => r.id === id);
  if (!target) return undefined;
  const updated: ChurnRule = {
    ...target,
    name: patch.name.trim(),
    trigger: patch.trigger.trim(),
    action: patch.action.trim(),
  };
  persistRules(rules.map((r) => (r.id === id ? updated : r)));
  recordAudit({
    actor,
    action: "churn.rule_updated",
    target: id,
    detail: `Updated churn rule "${updated.name}" (${updated.trigger} — ${updated.action})`,
    severity: "info",
  });
  return updated;
}

export function deleteChurnRule(id: string, actor = "Platform Operator"): boolean {
  const target = rules.find((r) => r.id === id);
  if (!target) return false;
  persistRules(rules.filter((r) => r.id !== id));
  recordAudit({
    actor,
    action: "churn.rule_deleted",
    target: id,
    detail: `Deleted churn rule "${target.name}"`,
    severity: "warning",
  });
  return true;
}

export function useChurnRulesVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}

/** Approval-bridge handler for `churn.*` maker-checker retention offers (>20% discount). */
export function applyChurnApproval(
  request: ApprovalRequest,
): { title: string; description: string } | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";
  if (request.actionKey === "churn.retention_offer") {
    const tenantId = typeof payload.tenantId === "string" ? payload.tenantId : request.tenantId;
    const tenantName = typeof payload.tenantName === "string" ? payload.tenantName : tenantId ?? "Tenant";
    const discountPct = typeof payload.discountPct === "number" ? payload.discountPct : 0;
    const months = typeof payload.months === "number" ? payload.months : 3;
    const note = typeof payload.note === "string" ? payload.note : request.detail ?? "Approved retention offer";
    if (!tenantId) return;
    recordChurnIntervention({
      tenantId,
      tenantName,
      kind: "retention_offer",
      discountPct,
      months,
      note,
      actor,
    });
    return {
      title: "Retention offer approved & issued",
      description: `${discountPct}% off for ${months}mo applied to ${tenantName}.`,
    };
  }
}
