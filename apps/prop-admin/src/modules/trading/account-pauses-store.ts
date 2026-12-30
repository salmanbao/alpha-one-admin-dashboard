"use client";

/**
 * Tenant-keyed Persistent Store for Account Pause Requests
 * (`pfaas:demo:account-pauses-ops`).
 *
 * Synchronizes pause approvals/extensions/resumes with:
 * - `account-state-store.ts` (`blockAccount`, `extendAccount`, `reenableAccount`)
 * - `@pfaas/lifecycle` (`account.pause-approved`, `account.pause-rejected`,
 *   `account.re-enabled`, always `actor: "prop-admin"`)
 * - `recordAudit(...)`
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import { emitLifecycle } from "@pfaas/lifecycle";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  blockAccount,
  extendAccount,
  reenableAccount,
} from "@/modules/trading/account-state-store";
import {
  DEFAULT_PAUSE_POLICY,
  buildSeedPauseItems,
  type AccountLike,
  type AccountPausePolicy,
  type EnrichedPauseRow,
  type PauseAuditEvent,
  type PauseCategory,
  type PauseOverrideRecord,
  type PauseRecordInput,
  type PositionLike,
} from "@/modules/trading/account-pauses-logic";

const SLOT = "account-pauses-ops";

const auditEventSchema = z.object({
  id: z.string(),
  at: z.string(),
  actor: z.string(),
  action: z.string(),
  detail: z.string(),
});

const categorySchema = z.enum([
  "vacation",
  "medical",
  "family-emergency",
  "travel-restricted",
  "compliance-freeze",
]);

const pauseItemSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  accountLogin: z.string().optional(),
  accountName: z.string().optional(),
  traderName: z.string(),
  days: z.number(),
  until: z.string(),
  status: z.enum(["pending", "approved", "rejected"]),
  reason: z.string().optional(),
  createdAt: z.string(),
  decidedAt: z.string().optional(),
  source: z.string().optional(),
  category: categorySchema.optional(),
  ticketRef: z.string().optional(),
  approvedDays: z.number().optional(),
  extendedDays: z.number().optional(),
  resumedAt: z.string().optional(),
  overrideCapUsed: z.boolean().optional(),
  overrideReason: z.string().optional(),
  auditEvents: z.array(auditEventSchema).optional(),
});

const overrideSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  approvedDays: z.number().optional(),
  until: z.string().optional(),
  extendedDays: z.number().optional(),
  resumedAt: z.string().optional(),
  reason: z.string().optional(),
  decidedAt: z.string().optional(),
  decidedBy: z.string().optional(),
  overrideCapUsed: z.boolean().optional(),
  overrideReason: z.string().optional(),
  auditEvents: z.array(auditEventSchema).optional(),
});

const policySchema = z.object({
  maxDaysPerPause: z.number(),
  maxPausesPerYear: z.number(),
  maxCumulativeDaysPerYear: z.number(),
  cooldownDaysBetweenPauses: z.number(),
  requireFlatPositions: z.boolean(),
  allowEvaluationPauses: z.boolean(),
  allowFundedPauses: z.boolean(),
  autoLockBrokerOnApproval: z.boolean(),
  autoExtendDeadline: z.boolean(),
  slaDecisionHours: z.number(),
});

const tenantStateSchema = z.object({
  seeded: z.boolean().optional(),
  localItems: z.array(pauseItemSchema).optional(),
  overrides: z.record(z.string(), overrideSchema).optional(),
  policy: policySchema.optional(),
});

const storeSchema = z.record(z.string(), tenantStateSchema);

interface TenantPauseState {
  seeded: boolean;
  localItems: PauseRecordInput[];
  overrides: Record<string, PauseOverrideRecord>;
  policy: AccountPausePolicy;
}

type FullStoreShape = Record<string, Partial<TenantPauseState>>;

const listeners = new Set<() => void>();
let version = 0;

function readStore(): FullStoreShape {
  return loadDemoState(SLOT, storeSchema, {}) as FullStoreShape;
}

let state: FullStoreShape = readStore();

function commit(next: FullStoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function makeAuditEvent(
  idPrefix: string,
  actor: string,
  action: string,
  detail: string,
  at: string,
): PauseAuditEvent {
  return {
    id: `${idPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    at,
    actor,
    action,
    detail,
  };
}

function ensureTenant(
  tenantId: string,
  accounts: readonly AccountLike[] = [],
  positions: readonly PositionLike[] = [],
): TenantPauseState {
  const existing = state[tenantId];
  if (existing?.seeded) {
    return {
      seeded: true,
      localItems: (existing.localItems ?? []) as PauseRecordInput[],
      overrides: (existing.overrides ?? {}) as Record<string, PauseOverrideRecord>,
      policy: { ...DEFAULT_PAUSE_POLICY, ...(existing.policy ?? {}) },
    };
  }
  const seededItems = buildSeedPauseItems(tenantId, accounts, positions);
  const nextTenant: TenantPauseState = {
    seeded: accounts.length > 0,
    localItems: seededItems,
    overrides: (existing?.overrides ?? {}) as Record<string, PauseOverrideRecord>,
    policy: { ...DEFAULT_PAUSE_POLICY, ...(existing?.policy ?? {}) },
  };
  if (accounts.length > 0) {
    state = { ...state, [tenantId]: nextTenant };
    saveDemoState(SLOT, state);
  }
  return nextTenant;
}

export function getTenantPauseSnapshot(
  tenantId: string,
  accounts: readonly AccountLike[],
  positions: readonly PositionLike[],
): TenantPauseState {
  return ensureTenant(tenantId, accounts, positions);
}

export function useAccountPausesVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    state = readStore();
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}

export function updatePausePolicy(
  tenantId: string,
  patch: Partial<AccountPausePolicy>,
  actor: string,
): void {
  const cur = ensureTenant(tenantId);
  const nextPolicy: AccountPausePolicy = { ...cur.policy, ...patch };
  commit({
    ...state,
    [tenantId]: { ...cur, policy: nextPolicy },
  });
  recordAudit({
    action: "pause.policy_updated",
    entity: "account-pause-policy",
    entityId: tenantId,
    module: "trading",
    severity: "info",
    summary: `Operator ${actor} updated pause policy (maxDays=${nextPolicy.maxDaysPerPause}, flatRequired=${nextPolicy.requireFlatPositions}, autoLock=${nextPolicy.autoLockBrokerOnApproval}).`,
  });
}

export function createOperatorPauseRequest(input: {
  tenantId: string;
  account: AccountLike;
  days: number;
  category: PauseCategory;
  ticketRef?: string;
  note?: string;
  actor: string;
}): PauseRecordInput {
  const cur = ensureTenant(input.tenantId);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const item: PauseRecordInput = {
    id: `pause-op-${now.toString(36)}`,
    accountId: input.account.id,
    accountLogin: input.account.login,
    accountName: `${input.account.platform} ${input.account.phase}`,
    traderName: input.account.traderName,
    days: input.days,
    until: new Date(now + input.days * 86_400_000).toISOString(),
    status: "pending",
    category: input.category,
    ticketRef: input.ticketRef?.trim() || undefined,
    reason: input.note?.trim() || undefined,
    createdAt: nowIso,
    source: "operator-intake",
    auditEvents: [
      makeAuditEvent(
        "create",
        input.actor,
        "pause.created_by_ops",
        `Logged ${input.days}d ${input.category} request for #${input.account.login}${input.ticketRef ? ` (${input.ticketRef})` : ""}.`,
        nowIso,
      ),
    ],
  };

  commit({
    ...state,
    [input.tenantId]: {
      ...cur,
      seeded: true,
      localItems: [item, ...cur.localItems],
    },
  });

  recordAudit({
    action: "pause.create_request",
    entity: "account",
    entityId: input.account.id,
    module: "trading",
    severity: "info",
    summary: `Logged ${input.days}-day ${input.category} pause request for #${input.account.login} (${input.account.traderName}).`,
  });

  return item;
}

export function approvePauseRequest(input: {
  tenantId: string;
  row: EnrichedPauseRow;
  approvedDays: number;
  overrideCapUsed: boolean;
  overrideReason?: string;
  policy: AccountPausePolicy;
  actor: string;
}): void {
  const cur = ensureTenant(input.tenantId);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const untilIso = new Date(now + input.approvedDays * 86_400_000).toISOString();
  const prevOv = cur.overrides[input.row.id] ?? {};

  const event = makeAuditEvent(
    input.row.id,
    input.actor,
    "account.pause-approved",
    `Approved ${input.approvedDays}d pause until ${untilIso.slice(0, 10)}${input.approvedDays !== input.row.requestedDays ? ` (counter-offer from ${input.row.requestedDays}d)` : ""}${input.overrideCapUsed ? ` · CAP OVERRIDE: ${input.overrideReason?.trim()}` : ""}.`,
    nowIso,
  );

  commit({
    ...state,
    [input.tenantId]: {
      ...cur,
      overrides: {
        ...cur.overrides,
        [input.row.id]: {
          ...prevOv,
          status: "approved",
          approvedDays: input.approvedDays,
          until: untilIso,
          decidedAt: nowIso,
          decidedBy: input.actor,
          overrideCapUsed: input.overrideCapUsed,
          overrideReason: input.overrideReason?.trim() || undefined,
          auditEvents: [event, ...(prevOv.auditEvents ?? [])],
        },
      },
    },
  });

  if (input.policy.autoLockBrokerOnApproval) {
    blockAccount(
      input.row.accountId,
      input.row.accountLogin,
      `Vacation pause lock (${input.approvedDays}d until ${untilIso.slice(0, 10)})`,
    );
  }
  if (input.policy.autoExtendDeadline) {
    extendAccount(input.row.accountId, input.row.accountLogin);
  }

  emitLifecycle({
    entity: { kind: "account", id: input.row.accountId },
    name: "account.pause-approved",
    actor: "prop-admin",
    key: `pause-approved:${input.row.id}`,
    payload: {
      accountId: input.row.accountId,
      accountLogin: input.row.accountLogin,
      accountName: input.row.accountName,
      days: input.approvedDays,
      until: untilIso,
      reviewedBy: "prop-admin",
    },
  });

  recordAudit({
    action: "pause.approved",
    entity: "account",
    entityId: input.row.accountId,
    module: "trading",
    severity: input.overrideCapUsed ? "warning" : "info",
    summary: `Approved ${input.approvedDays}d pause for #${input.row.accountLogin} (${input.row.traderName})${input.overrideCapUsed ? " with audited cap override" : ""}.`,
  });
}

export function bulkApproveEligiblePauses(input: {
  tenantId: string;
  rows: readonly EnrichedPauseRow[];
  policy: AccountPausePolicy;
  actor: string;
}): { approvedCount: number; skippedCount: number } {
  const eligible = input.rows.filter((r) => r.canApproveDirectly);
  const skippedCount = input.rows.filter((r) => r.effectiveStatus === "pending" && !r.canApproveDirectly).length;
  for (const r of eligible) {
    approvePauseRequest({
      tenantId: input.tenantId,
      row: r,
      approvedDays: Math.min(r.requestedDays, input.policy.maxDaysPerPause),
      overrideCapUsed: false,
      policy: input.policy,
      actor: input.actor,
    });
  }
  return { approvedCount: eligible.length, skippedCount };
}

export function rejectPauseRequest(input: {
  tenantId: string;
  row: EnrichedPauseRow;
  reason: string;
  actor: string;
}): void {
  const cur = ensureTenant(input.tenantId);
  const nowIso = new Date().toISOString();
  const cleanReason = input.reason.trim();
  const prevOv = cur.overrides[input.row.id] ?? {};

  const event = makeAuditEvent(
    input.row.id,
    input.actor,
    "account.pause-rejected",
    `Rejected ${input.row.requestedDays}d request: ${cleanReason}`,
    nowIso,
  );

  commit({
    ...state,
    [input.tenantId]: {
      ...cur,
      overrides: {
        ...cur.overrides,
        [input.row.id]: {
          ...prevOv,
          status: "rejected",
          reason: cleanReason,
          decidedAt: nowIso,
          decidedBy: input.actor,
          auditEvents: [event, ...(prevOv.auditEvents ?? [])],
        },
      },
    },
  });

  emitLifecycle({
    entity: { kind: "account", id: input.row.accountId },
    name: "account.pause-rejected",
    actor: "prop-admin",
    key: `pause-rejected:${input.row.id}`,
    payload: {
      accountId: input.row.accountId,
      accountLogin: input.row.accountLogin,
      accountName: input.row.accountName,
      days: input.row.requestedDays,
      until: input.row.until,
      reason: cleanReason,
      reviewedBy: "prop-admin",
    },
  });

  recordAudit({
    action: "pause.rejected",
    entity: "account",
    entityId: input.row.accountId,
    module: "trading",
    severity: "warning",
    summary: `Rejected ${input.row.requestedDays}d pause for #${input.row.accountLogin}: ${cleanReason}`,
  });
}

export function extendActivePause(input: {
  tenantId: string;
  row: EnrichedPauseRow;
  extraDays: number;
  reason: string;
  actor: string;
}): void {
  const cur = ensureTenant(input.tenantId);
  const nowIso = new Date().toISOString();
  const baseMs = Math.max(Date.now(), Date.parse(input.row.until));
  const nextUntil = new Date(baseMs + input.extraDays * 86_400_000).toISOString();
  const prevOv = cur.overrides[input.row.id] ?? {};
  const nextExtended = (prevOv.extendedDays ?? input.row.extendedDays) + input.extraDays;
  const nextApproved = (prevOv.approvedDays ?? input.row.approvedDays ?? input.row.requestedDays) + input.extraDays;

  const event = makeAuditEvent(
    input.row.id,
    input.actor,
    "pause.extended",
    `Extended active pause by +${input.extraDays}d (new expiry: ${nextUntil.slice(0, 10)}) — ${input.reason.trim()}`,
    nowIso,
  );

  commit({
    ...state,
    [input.tenantId]: {
      ...cur,
      overrides: {
        ...cur.overrides,
        [input.row.id]: {
          ...prevOv,
          status: "approved",
          until: nextUntil,
          extendedDays: nextExtended,
          approvedDays: nextApproved,
          auditEvents: [event, ...(prevOv.auditEvents ?? [])],
        },
      },
    },
  });

  extendAccount(input.row.accountId, input.row.accountLogin);

  emitLifecycle({
    entity: { kind: "account", id: input.row.accountId },
    name: "account.pause-approved",
    actor: "prop-admin",
    key: `pause-extended:${input.row.id}:${nowIso}`,
    payload: {
      accountId: input.row.accountId,
      accountLogin: input.row.accountLogin,
      days: nextApproved,
      until: nextUntil,
      reviewedBy: "prop-admin",
    },
  });

  recordAudit({
    action: "pause.extended",
    entity: "account",
    entityId: input.row.accountId,
    module: "trading",
    severity: "info",
    summary: `Extended pause for #${input.row.accountLogin} by +${input.extraDays}d until ${nextUntil.slice(0, 10)}.`,
  });
}

export function resumePausedAccount(input: {
  tenantId: string;
  row: EnrichedPauseRow;
  note?: string;
  actor: string;
}): void {
  const cur = ensureTenant(input.tenantId);
  const nowIso = new Date().toISOString();
  const prevOv = cur.overrides[input.row.id] ?? {};
  const isExpired = input.row.effectiveStatus === "expired_awaiting_resume";
  const detail = input.note?.trim()
    ? input.note.trim()
    : isExpired
      ? "Scheduled pause expired — trading access & day counters restored."
      : "Resumed early by operator — trading access & day counters restored.";

  const event = makeAuditEvent(
    input.row.id,
    input.actor,
    "account.re-enabled",
    detail,
    nowIso,
  );

  commit({
    ...state,
    [input.tenantId]: {
      ...cur,
      overrides: {
        ...cur.overrides,
        [input.row.id]: {
          ...prevOv,
          status: "approved",
          resumedAt: nowIso,
          auditEvents: [event, ...(prevOv.auditEvents ?? [])],
        },
      },
    },
  });

  reenableAccount(input.row.accountId, input.row.accountLogin);

  emitLifecycle({
    entity: { kind: "account", id: input.row.accountId },
    name: "account.re-enabled",
    actor: "prop-admin",
    key: `pause-resumed:${input.row.id}:${nowIso}`,
    payload: {
      accountId: input.row.accountId,
      login: input.row.accountLogin,
      resumedAt: nowIso,
    },
  });

  recordAudit({
    action: "pause.resumed",
    entity: "account",
    entityId: input.row.accountId,
    module: "trading",
    severity: "info",
    summary: `Resumed paused account #${input.row.accountLogin} (${input.row.traderName}) — ${detail}`,
  });
}

export function bulkResumeExpiredPauses(input: {
  tenantId: string;
  rows: readonly EnrichedPauseRow[];
  actor: string;
}): number {
  const expired = input.rows.filter((r) => r.effectiveStatus === "expired_awaiting_resume");
  for (const r of expired) {
    resumePausedAccount({
      tenantId: input.tenantId,
      row: r,
      note: "Bulk resumed expired vacation pause.",
      actor: input.actor,
    });
  }
  return expired.length;
}
