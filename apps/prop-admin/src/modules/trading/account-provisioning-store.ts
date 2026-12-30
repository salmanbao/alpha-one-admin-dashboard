"use client";

/**
 * Persistent Operational Store for the Account Provisioning Console
 * (`pfaas:demo:account-provisioning-ops`).
 *
 * All mutations persist via zod-validated `demo-persistence`, record session
 * audit logs (`recordAudit`), and emit valid lifecycle events (`emitLifecycle`
 * with `actor: "prop-admin"`).
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import { emitLifecycle } from "@pfaas/lifecycle";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import type {
  ProvisioningAccountRow,
  ProvisioningFailureCode,
  ProvisioningLogEntry,
  ProvisioningOverrideRecord,
} from "@/modules/trading/account-provisioning-logic";

const SLOT = "account-provisioning-ops";

const logEntrySchema = z.object({
  id: z.string(),
  accountId: z.string(),
  at: z.string(),
  actor: z.string(),
  action: z.string(),
  detail: z.string(),
  level: z.enum(["info", "warning", "error"]),
});

const overrideSchema = z.object({
  status: z.enum(["ready", "in_progress", "failed", "held"]).optional(),
  failureCode: z
    .enum([
      "GROUP_QUOTA_FULL",
      "BRIDGE_AUTH_TIMEOUT",
      "RISK_HOOK_UNBOUND",
      "SMTP_BOUNCE",
      "COMPLIANCE_HOLD",
    ])
    .nullable()
    .optional(),
  server: z.string().optional(),
  managerGroup: z.string().optional(),
  riskEngineBound: z.boolean().optional(),
  smtpStatus: z.enum(["delivered", "bounced", "pending"]).optional(),
  tradeEnabled: z.boolean().optional(),
  rotatedAt: z.string().optional(),
  rotatedPasswordPreview: z.string().optional(),
  retriedCount: z.number().optional(),
  emailOverride: z.string().optional(),
  credentialsSentAt: z.string().optional(),
  holdReleasedAt: z.string().optional(),
  logs: z.array(logEntrySchema).optional(),
});

const storeSchema = z.record(z.string(), z.record(z.string(), overrideSchema));

type StoreShape = Record<string, Record<string, ProvisioningOverrideRecord>>;

const listeners = new Set<() => void>();
let version = 0;

function readStore(): StoreShape {
  return loadDemoState(SLOT, storeSchema, {}) as StoreShape;
}

let state: StoreShape = readStore();

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function appendLog(
  current: ProvisioningOverrideRecord | undefined,
  entry: Omit<ProvisioningLogEntry, "id">,
): ProvisioningLogEntry[] {
  const item: ProvisioningLogEntry = {
    ...entry,
    id: `${entry.accountId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  };
  return [item, ...(current?.logs ?? [])].slice(0, 25);
}

function patchAccount(
  tenantId: string,
  accountId: string,
  patch: Partial<ProvisioningOverrideRecord>,
  logEntry?: Omit<ProvisioningLogEntry, "id">,
): void {
  const tenantMap = state[tenantId] ?? {};
  const existing = tenantMap[accountId] ?? {};
  const nextRecord: ProvisioningOverrideRecord = {
    ...existing,
    ...patch,
    logs: logEntry ? appendLog(existing, logEntry) : existing.logs,
  };
  commit({
    ...state,
    [tenantId]: {
      ...tenantMap,
      [accountId]: nextRecord,
    },
  });
}

function buildRotatedPassword(accountId: string): string {
  const suffix = Date.now().toString(36).toUpperCase().slice(-5);
  const tag = accountId.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(-3) || "ACC";
  return `Rot!${tag}${suffix}`;
}

export function getProvisioningOverrides(
  tenantId: string,
): Record<string, ProvisioningOverrideRecord> {
  return state[tenantId] ?? {};
}

export function useProvisioningOpsVersion(): number {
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

export function retryBridgeProvisioning(input: {
  tenantId: string;
  row: ProvisioningAccountRow;
  actor: string;
}): void {
  const now = new Date().toISOString();
  patchAccount(
    input.tenantId,
    input.row.account.id,
    {
      status: "ready",
      failureCode: null,
      riskEngineBound: true,
      smtpStatus: "delivered",
      tradeEnabled: true,
      retriedCount: input.row.retriedCount + 1,
      credentialsSentAt: now,
    },
    {
      accountId: input.row.account.id,
      at: now,
      actor: input.actor,
      action: "provisioning.retry",
      detail: `Retried bridge dispatch on ${input.row.server} — login active, risk engine bound, credentials delivered.`,
      level: "info",
    },
  );
  emitLifecycle({
    entity: { kind: "provisioning", id: input.row.account.id },
    name: "provisioning.retry",
    actor: "prop-admin",
    key: `retry:${input.row.account.id}:${now}`,
    payload: { login: input.row.account.login, server: input.row.server, operator: input.actor },
  });
  recordAudit({
    action: "provisioning.retry_bridge",
    entity: "account",
    entityId: input.row.account.id,
    module: "trading",
    severity: "info",
    summary: `Retried bridge provisioning for ${input.row.account.login} (${input.row.server}) — now Ready.`,
  });
}

export function bulkRetryProvisioning(input: {
  tenantId: string;
  rows: readonly ProvisioningAccountRow[];
  actor: string;
}): { retriedCount: number; skippedHeldCount: number } {
  const heldCount = input.rows.filter((r) => r.status === "held").length;
  const eligible = input.rows.filter(
    (r) => r.status === "failed" || r.status === "in_progress",
  );
  if (eligible.length === 0) {
    return { retriedCount: 0, skippedHeldCount: heldCount };
  }

  const now = new Date().toISOString();
  const nextTenantMap = { ...(state[input.tenantId] ?? {}) };
  for (const r of eligible) {
    const existing = nextTenantMap[r.account.id] ?? {};
    nextTenantMap[r.account.id] = {
      ...existing,
      status: "ready",
      failureCode: null,
      riskEngineBound: true,
      smtpStatus: "delivered",
      tradeEnabled: true,
      retriedCount: r.retriedCount + 1,
      credentialsSentAt: now,
      logs: appendLog(existing, {
        accountId: r.account.id,
        at: now,
        actor: input.actor,
        action: "provisioning.bulk_retry",
        detail: `Bulk-retried bridge sync on ${r.server} — account activated.`,
        level: "info",
      }),
    };
  }
  commit({ ...state, [input.tenantId]: nextTenantMap });

  recordAudit({
    action: "provisioning.bulk_retry",
    entity: "account",
    entityId: `bulk-${eligible.length}`,
    module: "trading",
    severity: "info",
    summary: `Bulk retried ${eligible.length} account(s)${heldCount > 0 ? ` (${heldCount} compliance hold(s) skipped)` : ""}.`,
  });

  return { retriedCount: eligible.length, skippedHeldCount: heldCount };
}

export function attachRiskEngineHook(input: {
  tenantId: string;
  row: ProvisioningAccountRow;
  actor: string;
}): void {
  const now = new Date().toISOString();
  patchAccount(
    input.tenantId,
    input.row.account.id,
    {
      status: "ready",
      failureCode: null,
      riskEngineBound: true,
      smtpStatus: "delivered",
      tradeEnabled: true,
      retriedCount: input.row.retriedCount + 1,
    },
    {
      accountId: input.row.account.id,
      at: now,
      actor: input.actor,
      action: "risk_engine.attached",
      detail: `Attached daily/max drawdown webhook monitor to ${input.row.account.login} and enabled live trading.`,
      level: "info",
    },
  );
  emitLifecycle({
    entity: { kind: "provisioning", id: input.row.account.id },
    name: "provisioning.activated",
    actor: "prop-admin",
    key: `risk-hook:${input.row.account.id}:${now}`,
    payload: { login: input.row.account.login, operator: input.actor },
  });
  recordAudit({
    action: "provisioning.attach_risk_hook",
    entity: "account",
    entityId: input.row.account.id,
    module: "trading",
    severity: "info",
    summary: `Attached Risk Engine drawdown hook to ${input.row.account.login} and activated trading.`,
  });
}

export function reassignServerAndGroup(input: {
  tenantId: string;
  row: ProvisioningAccountRow;
  targetServer: string;
  targetGroup: string;
  reason: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const cleanReason = input.reason.trim();
  patchAccount(
    input.tenantId,
    input.row.account.id,
    {
      server: input.targetServer,
      managerGroup: input.targetGroup,
      status: "ready",
      failureCode: null,
      riskEngineBound: true,
      smtpStatus: "delivered",
      tradeEnabled: true,
      retriedCount: input.row.retriedCount + 1,
    },
    {
      accountId: input.row.account.id,
      at: now,
      actor: input.actor,
      action: "server.failover",
      detail: `Reassigned ${input.row.server} (${input.row.managerGroup}) → ${input.targetServer} (${input.targetGroup}). Reason: ${cleanReason}`,
      level: "warning",
    },
  );
  emitLifecycle({
    entity: { kind: "provisioning", id: input.row.account.id },
    name: "provisioning.retry",
    actor: "prop-admin",
    key: `failover:${input.row.account.id}:${now}`,
    payload: {
      login: input.row.account.login,
      fromServer: input.row.server,
      toServer: input.targetServer,
      toGroup: input.targetGroup,
      reason: cleanReason,
      operator: input.actor,
    },
  });
  recordAudit({
    action: "provisioning.server_failover",
    entity: "account",
    entityId: input.row.account.id,
    module: "trading",
    severity: "warning",
    summary: `Reassigned ${input.row.account.login} to ${input.targetServer} (${input.targetGroup}) — ${cleanReason}.`,
  });
}

export function rotateAccountPasswords(input: {
  tenantId: string;
  row: ProvisioningAccountRow;
  rotateInvestor: boolean;
  emailTrader: boolean;
  reason: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const nextPassword = buildRotatedPassword(input.row.account.id);
  patchAccount(
    input.tenantId,
    input.row.account.id,
    {
      rotatedAt: now,
      rotatedPasswordPreview: nextPassword,
      smtpStatus: input.emailTrader ? "delivered" : input.row.smtpStatus,
      credentialsSentAt: input.emailTrader ? now : undefined,
    },
    {
      accountId: input.row.account.id,
      at: now,
      actor: input.actor,
      action: "account.password-reset",
      detail: `Rotated master${input.rotateInvestor ? " + investor" : ""} password${input.emailTrader ? " and dispatched email" : ""}. Reason: ${input.reason.trim()}`,
      level: "warning",
    },
  );
  emitLifecycle({
    entity: { kind: "account", id: input.row.account.id },
    name: "account.password-reset",
    actor: "prop-admin",
    key: `pw-rot:${input.row.account.id}:${now}`,
    payload: { login: input.row.account.login, rotateInvestor: input.rotateInvestor, operator: input.actor },
  });
  recordAudit({
    action: "provisioning.rotate_passwords",
    entity: "account",
    entityId: input.row.account.id,
    module: "trading",
    severity: "warning",
    summary: `Rotated trading passwords for ${input.row.account.login} — ${input.reason.trim()}.`,
  });
}

export function resendProvisioningCredentials(input: {
  tenantId: string;
  row: ProvisioningAccountRow;
  channel: "smtp" | "portal-inbox";
  overrideEmail?: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const cleanEmail = input.overrideEmail?.trim() || undefined;
  const shouldResolveReady = input.row.failureCode === "SMTP_BOUNCE";

  patchAccount(
    input.tenantId,
    input.row.account.id,
    {
      smtpStatus: "delivered",
      credentialsSentAt: now,
      emailOverride: cleanEmail ?? input.row.emailOverride ?? undefined,
      ...(shouldResolveReady
        ? { status: "ready", failureCode: null, tradeEnabled: true }
        : {}),
    },
    {
      accountId: input.row.account.id,
      at: now,
      actor: input.actor,
      action: "provisioning.credentials",
      detail: `Delivered credentials via ${input.channel === "smtp" ? "Primary SMTP" : "Trader Portal Inbox"}${cleanEmail ? ` (override: ${cleanEmail})` : ""}.`,
      level: "info",
    },
  );
  emitLifecycle({
    entity: { kind: "provisioning", id: input.row.account.id },
    name: "provisioning.credentials",
    actor: "prop-admin",
    key: `creds:${input.row.account.id}:${now}`,
    payload: { login: input.row.account.login, channel: input.channel, operator: input.actor },
  });
  recordAudit({
    action: "provisioning.resend_credentials",
    entity: "account",
    entityId: input.row.account.id,
    module: "trading",
    severity: "info",
    summary: `Resent credentials for ${input.row.account.login} via ${input.channel}${cleanEmail ? ` to ${cleanEmail}` : ""}.`,
  });
}

export function releaseProvisioningHold(input: {
  tenantId: string;
  row: ProvisioningAccountRow;
  note: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  const cleanNote = input.note.trim();
  patchAccount(
    input.tenantId,
    input.row.account.id,
    {
      status: "ready",
      failureCode: null,
      riskEngineBound: true,
      smtpStatus: "delivered",
      tradeEnabled: true,
      holdReleasedAt: now,
      credentialsSentAt: now,
    },
    {
      accountId: input.row.account.id,
      at: now,
      actor: input.actor,
      action: "compliance.hold_released",
      detail: `Compliance hold released and account activated — ${cleanNote}`,
      level: "warning",
    },
  );
  emitLifecycle({
    entity: { kind: "provisioning", id: input.row.account.id },
    name: "provisioning.activated",
    actor: "prop-admin",
    key: `hold-release:${input.row.account.id}:${now}`,
    payload: { login: input.row.account.login, note: cleanNote, operator: input.actor },
  });
  recordAudit({
    action: "provisioning.release_hold",
    entity: "account",
    entityId: input.row.account.id,
    module: "trading",
    severity: "warning",
    summary: `Released Compliance Hold on ${input.row.account.login} — ${cleanNote}.`,
  });
}

export function toggleAccountTradingEnabled(input: {
  tenantId: string;
  row: ProvisioningAccountRow;
  enabled: boolean;
  actor: string;
}): void {
  const now = new Date().toISOString();
  patchAccount(
    input.tenantId,
    input.row.account.id,
    { tradeEnabled: input.enabled },
    {
      accountId: input.row.account.id,
      at: now,
      actor: input.actor,
      action: input.enabled ? "trading.enabled" : "trading.readonly_locked",
      detail: input.enabled
        ? "Enabled live order execution on broker terminal."
        : "Switched broker login to read-only safety lock.",
      level: input.enabled ? "info" : "warning",
    },
  );
  recordAudit({
    action: input.enabled ? "provisioning.enable_trading" : "provisioning.lock_readonly",
    entity: "account",
    entityId: input.row.account.id,
    module: "trading",
    severity: "warning",
    summary: `${input.enabled ? "Enabled live trading" : "Locked read-only"} on ${input.row.account.login}.`,
  });
}

export function markProvisioningFailed(input: {
  tenantId: string;
  row: ProvisioningAccountRow;
  failureCode: ProvisioningFailureCode;
  detail: string;
  actor: string;
}): void {
  const now = new Date().toISOString();
  patchAccount(
    input.tenantId,
    input.row.account.id,
    {
      status: "failed",
      failureCode: input.failureCode,
      tradeEnabled: false,
    },
    {
      accountId: input.row.account.id,
      at: now,
      actor: input.actor,
      action: "provisioning.failed",
      detail: `${input.failureCode}: ${input.detail}`,
      level: "error",
    },
  );
  emitLifecycle({
    entity: { kind: "provisioning", id: input.row.account.id },
    name: "provisioning.failed",
    actor: "prop-admin",
    key: `failed:${input.row.account.id}:${now}`,
    payload: { login: input.row.account.login, failureCode: input.failureCode, reason: input.detail, operator: input.actor },
  });
  recordAudit({
    action: "provisioning.mark_failed",
    entity: "account",
    entityId: input.row.account.id,
    module: "trading",
    severity: "critical",
    summary: `Marked ${input.row.account.login} failed (${input.failureCode}): ${input.detail}`,
  });
}
