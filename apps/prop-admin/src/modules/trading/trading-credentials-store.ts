"use client";

/**
 * Persistent Operational Store for the Trading Credentials & Terminal Access
 * Vault (`pfaas:demo:trading-credentials-vault`).
 *
 * Every mutation persists via zod-validated `demo-persistence`, appends to the
 * per-account `auditLog`, calls `recordAudit`, and emits canonical
 * `@pfaas/lifecycle` events with `actor: "prop-admin"`.
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import { emitLifecycle } from "@pfaas/lifecycle";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { blockAccount, reenableAccount } from "@/modules/trading/account-state-store";
import {
  buildOneTimeHandoffLink,
  generateStrongTradingPassword,
  type CredentialAuditAction,
  type CredentialAuditEvent,
  type CredentialDeliveryChannel,
  type CredentialVaultOverride,
  type OneTimeHandoffLink,
  type PasswordRotationScope,
} from "@/modules/trading/trading-credentials-logic";

const SLOT = "trading-credentials-vault";

const handoffLinkSchema = z.object({
  token: z.string(),
  url: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  createdBy: z.string(),
  consumed: z.boolean(),
});

const auditEventSchema = z.object({
  id: z.string(),
  at: z.string(),
  actor: z.string(),
  action: z.enum([
    "reveal_master",
    "copy_secret",
    "rotate_password",
    "revoke_sessions",
    "toggle_read_only",
    "dispatch_credentials",
    "create_handoff_link",
    "update_ip_allowlist",
    "toggle_force_change",
  ]),
  summary: z.string(),
  reason: z.string().optional(),
  severity: z.enum(["info", "warning", "critical"]),
});

const overrideSchema = z.object({
  masterPassword: z.string().optional(),
  investorPassword: z.string().optional(),
  lastRotatedAt: z.string().optional(),
  forceChangeOnNextLogin: z.boolean().optional(),
  readOnlyLocked: z.boolean().optional(),
  readOnlyReason: z.string().optional(),
  deliveryStatus: z.enum(["delivered", "bounced", "pending"]).optional(),
  lastDispatchedAt: z.string().optional(),
  lastDispatchChannel: z.enum(["one-time-link", "portal-inbox", "email"]).optional(),
  emailOverride: z.string().optional(),
  revokedSessionIds: z.array(z.string()).optional(),
  ipAllowlist: z.array(z.string()).optional(),
  enforceIpAllowlist: z.boolean().optional(),
  activeHandoffLink: handoffLinkSchema.nullable().optional(),
  auditLog: z.array(auditEventSchema).optional(),
});

const storeSchema = z.record(z.string(), z.record(z.string(), overrideSchema));

type StoreShape = Record<string, Record<string, CredentialVaultOverride>>;

const listeners = new Set<() => void>();
let version = 0;

let state: StoreShape = loadDemoState(SLOT, storeSchema, {}) as StoreShape;

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function makeAuditEvent(
  actor: string,
  action: CredentialAuditAction,
  summary: string,
  severity: CredentialAuditEvent["severity"],
  reason?: string,
): CredentialAuditEvent {
  return {
    id: `caud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    actor,
    action,
    summary,
    reason,
    severity,
  };
}

function updateAccountOverride(
  tenantId: string,
  accountId: string,
  updater: (prev: CredentialVaultOverride) => CredentialVaultOverride,
): void {
  const tenantBucket = state[tenantId] ?? {};
  const prev = tenantBucket[accountId] ?? {};
  commit({
    ...state,
    [tenantId]: {
      ...tenantBucket,
      [accountId]: updater(prev),
    },
  });
}

function appendAudit(
  prev: CredentialVaultOverride,
  event: CredentialAuditEvent,
): CredentialAuditEvent[] {
  return [event, ...(prev.auditLog ?? [])].slice(0, 60);
}

export function getTenantCredentialOverrides(
  tenantId: string,
): Record<string, CredentialVaultOverride> {
  return state[tenantId] ?? {};
}

export function useTradingCredentialsVersion(): number {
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

export function logCredentialReveal(input: {
  tenantId: string;
  accountId: string;
  login: string;
  actor: string;
  reason: string;
}): void {
  const summary = `Revealed master trading password for #${input.login} (auto-mask 30s).`;
  updateAccountOverride(input.tenantId, input.accountId, (prev) => ({
    ...prev,
    auditLog: appendAudit(
      prev,
      makeAuditEvent(input.actor, "reveal_master", summary, "warning", input.reason),
    ),
  }));
  recordAudit({
    action: "credentials.reveal_master",
    entity: "account",
    entityId: input.accountId,
    module: "trading",
    severity: "warning",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function logCredentialCopy(input: {
  tenantId: string;
  accountId: string;
  login: string;
  actor: string;
  field: "master" | "investor" | "login" | "server" | "handoff-link" | "webterminal-url";
}): void {
  const summary = `Copied ${input.field} for trading login #${input.login}.`;
  updateAccountOverride(input.tenantId, input.accountId, (prev) => ({
    ...prev,
    auditLog: appendAudit(
      prev,
      makeAuditEvent(
        input.actor,
        "copy_secret",
        summary,
        input.field === "master" ? "warning" : "info",
      ),
    ),
  }));
  recordAudit({
    action: "credentials.copy",
    entity: "account",
    entityId: input.accountId,
    module: "trading",
    severity: input.field === "master" ? "warning" : "info",
    summary,
  });
}

export function rotateVaultPasswords(input: {
  tenantId: string;
  accountId: string;
  login: string;
  actor: string;
  scope: PasswordRotationScope;
  masterPassword?: string;
  investorPassword?: string;
  reason: string;
  forceChangeOnNextLogin?: boolean;
  revokeActiveSessions?: boolean;
  currentSessionIds?: string[];
  dispatchChannel?: CredentialDeliveryChannel | null;
}): void {
  const now = new Date().toISOString();
  const scopeLabel =
    input.scope === "both"
      ? "master & investor passwords"
      : `${input.scope} password`;
  const revokedIds = input.revokeActiveSessions ? input.currentSessionIds ?? [] : [];
  const summary = `Rotated ${scopeLabel} for #${input.login}${
    revokedIds.length > 0 ? ` and killed ${revokedIds.length} active session(s)` : ""
  }${input.dispatchChannel ? ` · dispatched via ${input.dispatchChannel}` : " · silent"}.`;

  updateAccountOverride(input.tenantId, input.accountId, (prev) => {
    const nextRevoked = Array.from(
      new Set([...(prev.revokedSessionIds ?? []), ...revokedIds]),
    );
    const handoffLink =
      input.dispatchChannel === "one-time-link"
        ? buildOneTimeHandoffLink(input.accountId, input.login, input.actor, now)
        : prev.activeHandoffLink;

    return {
      ...prev,
      masterPassword:
        input.scope === "master" || input.scope === "both"
          ? input.masterPassword ?? prev.masterPassword
          : prev.masterPassword,
      investorPassword:
        input.scope === "investor" || input.scope === "both"
          ? input.investorPassword ?? prev.investorPassword
          : prev.investorPassword,
      lastRotatedAt: now,
      forceChangeOnNextLogin:
        input.forceChangeOnNextLogin ?? prev.forceChangeOnNextLogin,
      revokedSessionIds: nextRevoked,
      ...(input.dispatchChannel
        ? {
            deliveryStatus: "delivered" as const,
            lastDispatchedAt: now,
            lastDispatchChannel: input.dispatchChannel,
            activeHandoffLink: handoffLink,
          }
        : {}),
      auditLog: appendAudit(
        prev,
        makeAuditEvent(input.actor, "rotate_password", summary, "warning", input.reason),
      ),
    };
  });

  emitLifecycle({
    entity: { kind: "account", id: input.accountId },
    name: "account.password-reset",
    actor: "prop-admin",
    key: `${input.accountId}:pw-reset:${Date.now()}`,
    payload: {
      login: input.login,
      scope: input.scope,
      revokedSessions: revokedIds.length,
      dispatchChannel: input.dispatchChannel ?? null,
    },
  });

  recordAudit({
    action: "credentials.rotate_password",
    entity: "account",
    entityId: input.accountId,
    module: "trading",
    severity: "warning",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function bulkRotateVaultPasswords(input: {
  tenantId: string;
  items: Array<{ accountId: string; login: string; activeSessionIds: string[] }>;
  actor: string;
  reason: string;
  revokeActiveSessions: boolean;
  dispatchChannel?: CredentialDeliveryChannel | null;
}): number {
  const now = new Date().toISOString();
  const tenantBucket = { ...(state[input.tenantId] ?? {}) };
  let rotatedCount = 0;

  for (const item of input.items) {
    const prev = tenantBucket[item.accountId] ?? {};
    const nextMaster = generateStrongTradingPassword();
    const revoked = input.revokeActiveSessions ? item.activeSessionIds : [];
    const nextRevoked = Array.from(
      new Set([...(prev.revokedSessionIds ?? []), ...revoked]),
    );
    const summary = `Bulk-rotated master password for #${item.login}${
      revoked.length > 0 ? ` and killed ${revoked.length} session(s)` : ""
    }.`;

    tenantBucket[item.accountId] = {
      ...prev,
      masterPassword: nextMaster,
      lastRotatedAt: now,
      forceChangeOnNextLogin: true,
      revokedSessionIds: nextRevoked,
      ...(input.dispatchChannel
        ? {
            deliveryStatus: "delivered" as const,
            lastDispatchedAt: now,
            lastDispatchChannel: input.dispatchChannel,
            activeHandoffLink:
              input.dispatchChannel === "one-time-link"
                ? buildOneTimeHandoffLink(item.accountId, item.login, input.actor, now)
                : prev.activeHandoffLink,
          }
        : {}),
      auditLog: appendAudit(
        prev,
        makeAuditEvent(input.actor, "rotate_password", summary, "warning", input.reason),
      ),
    };

    emitLifecycle({
      entity: { kind: "account", id: item.accountId },
      name: "account.password-reset",
      actor: "prop-admin",
      key: `${item.accountId}:bulk-pw-reset:${Date.now()}`,
      payload: { login: item.login, scope: "master", bulk: true },
    });

    rotatedCount += 1;
  }

  commit({
    ...state,
    [input.tenantId]: tenantBucket,
  });

  recordAudit({
    action: "credentials.bulk_rotate",
    entity: "account",
    module: "trading",
    severity: "warning",
    summary: `Bulk-rotated master passwords for ${rotatedCount} trading login(s). Reason: ${input.reason}`,
  });

  return rotatedCount;
}

export function revokeTerminalSessions(input: {
  tenantId: string;
  accountId: string;
  login: string;
  actor: string;
  sessionIds: string[];
  reason: string;
}): void {
  if (input.sessionIds.length === 0) return;
  const summary = `Revoked ${input.sessionIds.length} active terminal session(s) for #${input.login}.`;
  updateAccountOverride(input.tenantId, input.accountId, (prev) => ({
    ...prev,
    revokedSessionIds: Array.from(
      new Set([...(prev.revokedSessionIds ?? []), ...input.sessionIds]),
    ),
    auditLog: appendAudit(
      prev,
      makeAuditEvent(input.actor, "revoke_sessions", summary, "critical", input.reason),
    ),
  }));
  recordAudit({
    action: "credentials.revoke_sessions",
    entity: "account",
    entityId: input.accountId,
    module: "trading",
    severity: "warning",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function toggleCredentialReadOnlyLock(input: {
  tenantId: string;
  accountId: string;
  login: string;
  actor: string;
  locked: boolean;
  reason: string;
}): void {
  const summary = input.locked
    ? `Locked #${input.login} into Read-Only (Investor) mode.`
    : `Restored full trading access for #${input.login} (unlocked read-only mode).`;

  updateAccountOverride(input.tenantId, input.accountId, (prev) => ({
    ...prev,
    readOnlyLocked: input.locked,
    readOnlyReason: input.locked ? input.reason : undefined,
    auditLog: appendAudit(
      prev,
      makeAuditEvent(
        input.actor,
        "toggle_read_only",
        summary,
        input.locked ? "critical" : "warning",
        input.reason,
      ),
    ),
  }));

  if (input.locked) {
    blockAccount(input.accountId, input.login, input.reason);
  } else {
    reenableAccount(input.accountId, input.login);
  }
}

export function dispatchAccountCredentials(input: {
  tenantId: string;
  accountId: string;
  login: string;
  actor: string;
  channel: CredentialDeliveryChannel;
  emailOverride?: string;
}): OneTimeHandoffLink | null {
  const now = new Date().toISOString();
  const handoffLink =
    input.channel === "one-time-link"
      ? buildOneTimeHandoffLink(input.accountId, input.login, input.actor, now)
      : null;

  const destination =
    input.channel === "email" && input.emailOverride?.trim()
      ? ` (${input.emailOverride.trim()})`
      : "";
  const action: CredentialAuditAction =
    input.channel === "one-time-link" ? "create_handoff_link" : "dispatch_credentials";
  const summary =
    input.channel === "one-time-link"
      ? `Generated 15-minute burn-after-reading handoff link for #${input.login}.`
      : `Dispatched credentials for #${input.login} via ${input.channel}${destination}.`;

  updateAccountOverride(input.tenantId, input.accountId, (prev) => ({
    ...prev,
    deliveryStatus: "delivered",
    lastDispatchedAt: now,
    lastDispatchChannel: input.channel,
    emailOverride:
      input.channel === "email" && input.emailOverride?.trim()
        ? input.emailOverride.trim()
        : prev.emailOverride,
    activeHandoffLink: handoffLink ?? prev.activeHandoffLink,
    auditLog: appendAudit(
      prev,
      makeAuditEvent(input.actor, action, summary, "info"),
    ),
  }));

  emitLifecycle({
    entity: { kind: "provisioning", id: input.accountId },
    name: "provisioning.credentials",
    actor: "prop-admin",
    key: `${input.accountId}:creds:${Date.now()}`,
    payload: {
      login: input.login,
      channel: input.channel,
      emailOverride: input.emailOverride?.trim() || null,
    },
  });

  recordAudit({
    action: "credentials.dispatch",
    entity: "account",
    entityId: input.accountId,
    module: "trading",
    severity: "info",
    summary,
  });

  return handoffLink;
}

export function bulkDispatchCredentials(input: {
  tenantId: string;
  items: Array<{ accountId: string; login: string }>;
  actor: string;
  channel: CredentialDeliveryChannel;
}): number {
  const now = new Date().toISOString();
  const tenantBucket = { ...(state[input.tenantId] ?? {}) };
  let count = 0;

  for (const item of input.items) {
    const prev = tenantBucket[item.accountId] ?? {};
    const handoffLink =
      input.channel === "one-time-link"
        ? buildOneTimeHandoffLink(item.accountId, item.login, input.actor, now)
        : prev.activeHandoffLink;

    tenantBucket[item.accountId] = {
      ...prev,
      deliveryStatus: "delivered",
      lastDispatchedAt: now,
      lastDispatchChannel: input.channel,
      activeHandoffLink: handoffLink,
      auditLog: appendAudit(
        prev,
        makeAuditEvent(
          input.actor,
          input.channel === "one-time-link"
            ? "create_handoff_link"
            : "dispatch_credentials",
          `Bulk-dispatched credentials for #${item.login} via ${input.channel}.`,
          "info",
        ),
      ),
    };

    emitLifecycle({
      entity: { kind: "provisioning", id: item.accountId },
      name: "provisioning.credentials",
      actor: "prop-admin",
      key: `${item.accountId}:bulk-creds:${Date.now()}`,
      payload: { login: item.login, channel: input.channel, bulk: true },
    });

    count += 1;
  }

  commit({
    ...state,
    [input.tenantId]: tenantBucket,
  });

  recordAudit({
    action: "credentials.bulk_dispatch",
    entity: "account",
    module: "trading",
    severity: "info",
    summary: `Bulk-dispatched credentials for ${count} account(s) via ${input.channel}.`,
  });

  return count;
}

export function updateAccountIpAllowlist(input: {
  tenantId: string;
  accountId: string;
  login: string;
  actor: string;
  ipAllowlist: string[];
  enforceIpAllowlist: boolean;
}): void {
  const summary = `Updated IP/VPS allowlist for #${input.login} (${input.ipAllowlist.length} rule(s), strict enforce: ${input.enforceIpAllowlist ? "ON" : "OFF"}).`;
  updateAccountOverride(input.tenantId, input.accountId, (prev) => ({
    ...prev,
    ipAllowlist: input.ipAllowlist,
    enforceIpAllowlist: input.enforceIpAllowlist,
    auditLog: appendAudit(
      prev,
      makeAuditEvent(
        input.actor,
        "update_ip_allowlist",
        summary,
        input.enforceIpAllowlist ? "warning" : "info",
      ),
    ),
  }));
  recordAudit({
    action: "credentials.ip_allowlist",
    entity: "account",
    entityId: input.accountId,
    module: "trading",
    severity: input.enforceIpAllowlist ? "warning" : "info",
    summary,
  });
}

export function toggleForcePasswordChange(input: {
  tenantId: string;
  accountId: string;
  login: string;
  actor: string;
  enabled: boolean;
}): void {
  const summary = input.enabled
    ? `Enabled forced password change on next terminal login for #${input.login}.`
    : `Disabled forced password change on next terminal login for #${input.login}.`;
  updateAccountOverride(input.tenantId, input.accountId, (prev) => ({
    ...prev,
    forceChangeOnNextLogin: input.enabled,
    auditLog: appendAudit(
      prev,
      makeAuditEvent(input.actor, "toggle_force_change", summary, "info"),
    ),
  }));
  recordAudit({
    action: "credentials.force_change_toggle",
    entity: "account",
    entityId: input.accountId,
    module: "trading",
    severity: "info",
    summary,
  });
}
