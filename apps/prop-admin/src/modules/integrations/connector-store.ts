"use client";

/**
 * M1 — Connector store (Expanded 35-Category BYOK Catalog).
 *
 * Single source of truth for configured connector records. The hub
 * table, the 4-tab configuration drawer, the 5-step BYOK onboarding
 * wizard, and the activity log all render from this store so a
 * mutation on one surface updates every other surface instantly.
 *
 * Security: `recordAudit()` writes field names and masked fingerprints
 * only — raw secrets are never logged or echoed to toasts.
 */

import { useEffect, useState } from "react";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { demoConnectorsSchema } from "@/lib/platform/validation";
import {
  maskSecretFingerprint,
  readTenantDelegatedConnectorsForTenant,
  removeTenantDelegatedConnector,
  subscribeTenantDelegatedConnectors,
  upsertTenantDelegatedConnector,
} from "@pfaas/platform-core";
import { getConnectorDefinition } from "./registry";
import type { ConnectorRecord, HubStatusFilter } from "./types";

/* ------------------------------------------------------------------ */
/* Seed data (deterministic offsets from load time — no Math.random)   */
/* ------------------------------------------------------------------ */

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Active connectors 24h ago — baseline for the KPI delta chip. */
const ACTIVE_PREV_24H = 8;

function iso(offsetMs: number): string {
  return new Date(Date.now() - offsetMs).toISOString();
}

function seedRecords(): ConnectorRecord[] {
  return [
    {
      id: "con-klaviyo",
      definitionId: "klaviyo",
      status: "connected",
      active: true,
      eventLogging: true,
      config: { credentials: '{"private_key": "pk_demo_not_real"}', list_id: "XyZ123" },
      connectedAt: iso(42 * DAY),
      lastSync: iso(4 * MIN),
      nextSync: iso(-11 * MIN),
      events24h: 1284,
      eventsPrev24h: 1102,
      health: "ok",
      latencyMs: 182,
      accountLabel: "Alpha Capital",
      ownershipMode: "tenant_byok",
      environment: "live",
      failoverPriority: 2,
      webhookSecretFingerprint: "whsec_••••9A2F",
      subscribedEvents: ["email.bounced", "email.unsubscribed"],
    },
    {
      id: "con-mailchimp",
      definitionId: "mailchimp",
      status: "connected",
      active: true,
      eventLogging: true,
      config: { api_key: "abc123def456-us1", server: "us1" },
      connectedAt: iso(38 * DAY),
      lastSync: iso(12 * MIN),
      nextSync: iso(-3 * MIN),
      events24h: 842,
      eventsPrev24h: 890,
      health: "ok",
      latencyMs: 240,
      accountLabel: "alpha-capital",
      ownershipMode: "tenant_byok",
      environment: "live",
      failoverPriority: 3,
      webhookSecretFingerprint: "whsec_••••4C1E",
    },
    {
      id: "con-ga4",
      definitionId: "ga4",
      status: "connected",
      active: true,
      eventLogging: true,
      config: { measurement_id: "G-DEMO12345", api_secret: "demo_secret_not_real" },
      connectedAt: iso(30 * DAY),
      lastSync: iso(2 * MIN),
      nextSync: iso(-13 * MIN),
      events24h: 5120,
      eventsPrev24h: 4877,
      health: "ok",
      latencyMs: 96,
      accountLabel: "properties/448129017",
      ownershipMode: "tenant_byok",
      environment: "live",
    },
    {
      id: "con-meta-pixel",
      definitionId: "meta-pixel",
      status: "degraded",
      active: true,
      eventLogging: true,
      config: { pixel_id: "1234567890123456", access_token: "demo_token_not_real" },
      connectedAt: iso(21 * DAY),
      lastSync: iso(2 * HOUR),
      lastError: "Rate limited by Meta Graph API (HTTP 429) — retrying with backoff.",
      lastErrorAt: iso(40 * MIN),
      events24h: 2310,
      eventsPrev24h: 3005,
      health: "warn",
      latencyMs: 610,
      accountLabel: "pixel 1234567890123456",
      ownershipMode: "tenant_byok",
      environment: "live",
    },
    {
      id: "con-hubspot",
      definitionId: "hubspot",
      status: "error",
      active: true,
      eventLogging: true,
      config: { portal_id: "12345678" },
      connectedAt: iso(15 * DAY),
      lastSync: iso(3 * HOUR),
      lastError: "OAuth refresh token expired — HTTP 401 invalid_grant. Reconnect to resume sync.",
      lastErrorAt: iso(25 * MIN),
      events24h: 12,
      eventsPrev24h: 402,
      health: "fail",
      accountLabel: "Alpha Capital CRM",
      ownershipMode: "tenant_byok",
      environment: "live",
    },
    {
      id: "con-slack",
      definitionId: "slack",
      status: "connected",
      active: false,
      eventLogging: true,
      config: { webhook_url: "https://hooks.slack.com/services/demo/not-real", channel: "#alerts" },
      connectedAt: iso(10 * HOUR),
      lastSync: iso(30 * MIN),
      nextSync: iso(-6 * MIN),
      events24h: 96,
      eventsPrev24h: 88,
      health: "ok",
      latencyMs: 133,
      ownershipMode: "tenant_byok",
      environment: "live",
    },
    {
      id: "con-discord",
      definitionId: "discord",
      status: "connected",
      active: true,
      eventLogging: false,
      config: { webhook_url: "https://discord.com/api/webhooks/demo/not-real" },
      connectedAt: iso(9 * DAY),
      lastSync: iso(65 * MIN),
      events24h: 41,
      eventsPrev24h: 39,
      health: "ok",
      latencyMs: 210,
      ownershipMode: "tenant_byok",
      environment: "live",
    },
    {
      id: "con-listmonk",
      definitionId: "listmonk",
      status: "connected",
      active: true,
      eventLogging: true,
      config: { base_url: "https://lists.alphacapital.io", token: "demo_token_not_real" },
      connectedAt: iso(6 * HOUR),
      lastSync: iso(18 * MIN),
      nextSync: iso(-7 * MIN),
      events24h: 264,
      eventsPrev24h: 250,
      health: "ok",
      latencyMs: 305,
      accountLabel: "listmonk@alphacapital.io",
      ownershipMode: "tenant_byok",
      environment: "live",
    },
    {
      id: "con-postmark",
      definitionId: "postmark",
      status: "connected",
      active: true,
      eventLogging: true,
      config: { server_token: "pm_live_demo_8821c4a9", from_email: "alerts@alphacapital.io" },
      connectedAt: iso(19 * DAY),
      lastSync: iso(3 * MIN),
      nextSync: iso(-12 * MIN),
      events24h: 3420,
      eventsPrev24h: 3180,
      health: "ok",
      latencyMs: 112,
      accountLabel: "Alpha Transactional Stream",
      ownershipMode: "tenant_byok",
      environment: "live",
      failoverPriority: 1,
      webhookSecretFingerprint: "whsec_••••7B3D",
      subscribedEvents: ["Delivery", "Bounce", "SpamComplaint"],
    },
    {
      id: "con-riseworks",
      definitionId: "riseworks",
      status: "connected",
      active: true,
      eventLogging: true,
      config: { api_key: "rise_live_demo_9912f3a1", wallet_id: "0x8A91...F4B2", auto_approve_limit_usd: "2500" },
      connectedAt: iso(27 * DAY),
      lastSync: iso(6 * MIN),
      nextSync: iso(-9 * MIN),
      events24h: 148,
      eventsPrev24h: 132,
      health: "ok",
      latencyMs: 280,
      accountLabel: "Alpha Treasury Escrow",
      ownershipMode: "tenant_byok",
      environment: "live",
      failoverPriority: 1,
      webhookSecretFingerprint: "whsec_••••3E8F",
      subscribedEvents: ["contractor.onboarded", "payout.settled", "payout.failed"],
    },
    {
      id: "con-google-ads",
      definitionId: "google-ads",
      status: "disconnected",
      active: false,
      eventLogging: false,
      config: {},
      events24h: 0,
      eventsPrev24h: 0,
      health: "idle",
      ownershipMode: "tenant_byok",
      environment: "sandbox",
    },
    {
      id: "con-sendgrid",
      definitionId: "sendgrid",
      status: "disconnected",
      active: false,
      eventLogging: false,
      config: {},
      events24h: 0,
      eventsPrev24h: 0,
      health: "idle",
      ownershipMode: "tenant_byok",
      environment: "sandbox",
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

let records: ConnectorRecord[] = loadDemoState(
  "connectors",
  demoConnectorsSchema,
  seedRecords(),
);

const listeners = new Set<() => void>();
let version = 0;

/**
 * Replace raw secret field values with non-reversible fingerprints before
 * retaining in memory or persisting to `localStorage`. JSON secret fields
 * are wrapped as `{"masked":"••••..."}` so they remain valid JSON and
 * pass subsequent `JSON.parse()` / length checks. Idempotent.
 */
export function sanitizeConnectorConfig(
  definitionId: string,
  config: Record<string, string>,
): Record<string, string> {
  const def = getConnectorDefinition(definitionId);
  const out: Record<string, string> = { ...config };
  if (!def) return out;

  for (const field of def.fields) {
    if (!field.secret && field.type !== "secret") continue;
    const raw = out[field.key];
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (field.json) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (
          parsed &&
          typeof parsed === "object" &&
          !Array.isArray(parsed) &&
          Object.keys(parsed as Record<string, unknown>).length === 1 &&
          typeof (parsed as Record<string, unknown>).masked === "string" &&
          ((parsed as Record<string, unknown>).masked as string).includes("••••")
        ) {
          out[field.key] = trimmed;
          continue;
        }
      } catch {
        // Fall through to mask raw/invalid string safely.
      }
      out[field.key] = JSON.stringify({ masked: maskSecretFingerprint(trimmed) });
    } else if (trimmed.includes("••••")) {
      out[field.key] = trimmed;
    } else {
      out[field.key] = maskSecretFingerprint(trimmed);
    }
  }
  return out;
}

let activeTenantContext = {
  id: "alpha-capital",
  slug: "alpha-capital",
  name: "Alpha Capital",
};
let delegatedSyncBound = false;

/**
 * Pull any connectors configured or updated via Platform Super Admin's
 * cross-app `pfaas-integrations-sync` store into `connector-store.ts`
 * so both dashboards stay in lockstep.
 */
export function syncDelegatedConnectorsForTenant(
  tenantId: string,
  tenantSlug?: string,
  tenantName?: string,
): void {
  activeTenantContext = {
    id: tenantId || activeTenantContext.id,
    slug: tenantSlug || activeTenantContext.slug,
    name: tenantName || tenantSlug || tenantId || activeTenantContext.name,
  };

  if (!delegatedSyncBound) {
    delegatedSyncBound = true;
    subscribeTenantDelegatedConnectors(() => {
      syncDelegatedConnectorsForTenant(
        activeTenantContext.id,
        activeTenantContext.slug,
        activeTenantContext.name,
      );
    });
  }

  const delegated = readTenantDelegatedConnectorsForTenant(
    activeTenantContext.id,
    activeTenantContext.slug,
  );
  if (delegated.length === 0) return;

  let changed = false;
  let nextRecords = [...records];

  for (const d of delegated) {
    const def = getConnectorDefinition(d.providerId);
    if (!def) continue;
    const idx = nextRecords.findIndex(
      (r) =>
        r.definitionId === def.id ||
        r.definitionId === d.providerId ||
        (def.legacyRegistryId !== undefined && r.definitionId === def.legacyRegistryId),
    );
    const sanitized = sanitizeConnectorConfig(def.id, d.config);
    const accountLabel =
      d.configuredBy === "platform_super_admin"
        ? `Configured via Platform Super Admin (${d.configuredByName})`
        : `${def.name} (${d.environment})`;

    if (idx >= 0) {
      const prev = nextRecords[idx];
      const nextRec: ConnectorRecord = {
        ...prev,
        status: d.status,
        active: d.status === "connected",
        eventLogging: d.status === "connected" ? true : prev.eventLogging,
        config: { ...prev.config, ...sanitized },
        ownershipMode: d.ownershipMode,
        environment: d.environment,
        webhookSecretFingerprint:
          d.webhookSecretFingerprint ?? prev.webhookSecretFingerprint,
        lastSync: d.status === "connected" ? d.updatedAt : prev.lastSync,
        connectedAt:
          d.status === "connected" ? prev.connectedAt ?? d.updatedAt : undefined,
        health: d.status === "connected" ? "ok" : "idle",
        latencyMs: d.dryRunLatencyMs ?? prev.latencyMs,
        accountLabel,
      };
      if (
        prev.status !== nextRec.status ||
        prev.ownershipMode !== nextRec.ownershipMode ||
        prev.environment !== nextRec.environment ||
        JSON.stringify(prev.config) !== JSON.stringify(nextRec.config) ||
        prev.accountLabel !== nextRec.accountLabel
      ) {
        nextRecords[idx] = nextRec;
        changed = true;
      }
    } else if (d.status === "connected") {
      nextRecords = [
        {
          id: `con-${def.id}`,
          definitionId: def.id,
          status: "connected",
          active: true,
          eventLogging: true,
          config: sanitized,
          connectedAt: d.updatedAt,
          lastSync: d.updatedAt,
          events24h: 0,
          eventsPrev24h: 0,
          health: "ok",
          latencyMs: d.dryRunLatencyMs ?? 140,
          accountLabel,
          ownershipMode: d.ownershipMode,
          environment: d.environment,
          webhookSecretFingerprint: d.webhookSecretFingerprint,
        },
        ...nextRecords,
      ];
      changed = true;
    }
  }

  if (changed) {
    records = nextRecords;
    emit();
  }
}

function emit(): void {
  version += 1;
  saveDemoState(
    "connectors",
    records.map((r) => ({
      ...r,
      config: sanitizeConnectorConfig(r.definitionId, r.config),
    })),
  );
  listeners.forEach((l) => l());
}

function replace(id: string, patch: Partial<ConnectorRecord>): void {
  records = records.map((r) => (r.id === id ? { ...r, ...patch } : r));
}

function byId(id: string): ConnectorRecord | undefined {
  return records.find((r) => r.id === id);
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

export function getConnectors(): ConnectorRecord[] {
  return records;
}

export function getConnector(id: string): ConnectorRecord | undefined {
  return byId(id);
}

/** Subscribe the calling component to store mutations. */
export function useConnectorVersion(): number {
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

/** KPI aggregates for the hub MetricCard row (spec 5.1). */
export interface HubKpis {
  total: number;
  totalDelta: number;
  connected: number;
  connectedDelta: number;
  active: number;
  activeDelta: number;
  events24h: number;
  eventsDelta: number;
  needsAttention: number;
}

export function getHubKpis(list: ConnectorRecord[] = records): HubKpis {
  const total = list.length;
  const connected = list.filter((r) => r.status !== "disconnected").length;
  const active = list.filter((r) => r.active).length;
  const events24h = list.reduce((s, r) => s + r.events24h, 0);
  const eventsPrev = list.reduce((s, r) => s + r.eventsPrev24h, 0);
  const added24h = list.filter((r) => {
    if (!r.connectedAt) return false;
    return Date.now() - new Date(r.connectedAt).getTime() < DAY;
  }).length;
  const needsAttention = list.filter(
    (r) => r.status === "degraded" || r.status === "error",
  ).length;

  const pct = (now: number, before: number): number => {
    if (before <= 0) return now > 0 ? 100 : 0;
    return Math.round(((now - before) / before) * 100);
  };

  return {
    total,
    totalDelta: pct(total, total - added24h),
    connected,
    connectedDelta: pct(connected, Math.max(1, connected - added24h)),
    active,
    activeDelta: pct(active, ACTIVE_PREV_24H),
    events24h,
    eventsDelta: pct(events24h, eventsPrev),
    needsAttention,
  };
}

/** Row predicate for the hub toolbar filters. */
export function matchesHubFilters(
  r: ConnectorRecord,
  opts: {
    preset: string;
    status: HubStatusFilter;
    categories: readonly string[];
    query: string;
  },
): boolean {
  const def = getConnectorDefinition(r.definitionId);
  if (opts.preset === "attention" && r.status !== "degraded" && r.status !== "error") {
    return false;
  }
  if (opts.preset === "connected" && r.status !== "connected") return false;
  if (opts.status !== "all" && r.status !== opts.status) return false;
  if (opts.categories.length > 0 && (!def || !opts.categories.includes(def.category))) {
    return false;
  }
  if (opts.query.trim()) {
    const q = opts.query.trim().toLowerCase();
    const haystack = `${def?.name ?? ""} ${def?.category ?? ""} ${def?.authKind ?? ""} ${(def?.tags ?? []).join(" ")}`.toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Writes (optimistic + audit; caller confirms with toast)             */
/* ------------------------------------------------------------------ */

function audit(
  action: string,
  entityId: string,
  summary: string,
  severity: "info" | "warning" | "critical" = "info",
): void {
  recordAudit({
    action,
    entity: "integration_connector",
    entityId,
    module: "integrations",
    summary,
    severity,
  });
}

/** Active switch — optimistic, audit + toast handled by the caller. */
export function toggleConnectorActive(id: string): boolean {
  const rec = byId(id);
  if (!rec) return false;
  const next = !rec.active;
  replace(id, { active: next });
  audit(
    next ? "Activated connector" : "Paused connector",
    id,
    `${getConnectorDefinition(rec.definitionId)?.name ?? rec.definitionId} → ${next ? "active" : "inactive"}`,
  );
  emit();
  return next;
}

/** Event-logging switch — optimistic, audit + toast handled by the caller. */
export function toggleConnectorEventLogging(id: string): boolean {
  const rec = byId(id);
  if (!rec) return false;
  const next = !rec.eventLogging;
  replace(id, { eventLogging: next });
  audit(
    next ? "Enabled connector event logging" : "Disabled connector event logging",
    id,
    `${getConnectorDefinition(rec.definitionId)?.name ?? rec.definitionId} event logging ${next ? "on" : "off"}`,
    next ? "info" : "warning",
  );
  emit();
  return next;
}

/**
 * Save config/options from the drawer. Validates JSON fields before
 * writing; returns the list of invalid field keys (empty = ok).
 * The audit entry records field names and masked fingerprints only —
 * never raw secrets.
 */
export function saveConnectorConfig(
  id: string,
  patch: Partial<
    Pick<
      ConnectorRecord,
      | "config"
      | "active"
      | "eventLogging"
      | "nextSync"
      | "syncFrequency"
      | "audienceTarget"
      | "ownershipMode"
      | "environment"
      | "failoverPriority"
      | "webhookSecretFingerprint"
      | "subscribedEvents"
      | "status"
    >
  >,
): string[] {
  const rec = byId(id);
  if (!rec) return ["__missing"];
  const def = getConnectorDefinition(rec.definitionId);

  if (patch.config) {
    const invalid: string[] = [];
    for (const field of def?.fields ?? []) {
      if (!field.json) continue;
      const value = patch.config[field.key];
      if (!value) continue;
      try {
        JSON.parse(value);
      } catch {
        invalid.push(field.key);
      }
    }
    if (invalid.length > 0) return invalid;
  }

  const changedFields = patch.config
    ? Object.keys(patch.config).filter((k) => rec.config[k] !== patch.config![k])
    : [];
  const envChange =
    patch.environment && patch.environment !== rec.environment
      ? ` · env=${patch.environment}`
      : "";
  const modeChange =
    patch.ownershipMode && patch.ownershipMode !== rec.ownershipMode
      ? ` · mode=${patch.ownershipMode}`
      : "";
  const priorityChange =
    patch.failoverPriority !== undefined && patch.failoverPriority !== rec.failoverPriority
      ? ` · failover=#${patch.failoverPriority}`
      : "";

  const sanitizedPatch = patch.config
    ? { ...patch, config: sanitizeConnectorConfig(rec.definitionId, patch.config) }
    : patch;

  replace(id, sanitizedPatch);
  const updatedRec = byId(id);
  if (updatedRec && def && updatedRec.status === "connected") {
    upsertTenantDelegatedConnector({
      tenantId: activeTenantContext.slug || activeTenantContext.id,
      tenantName: activeTenantContext.name,
      providerId: def.id,
      category: def.categoryId,
      ownershipMode: updatedRec.ownershipMode ?? "tenant_byok",
      environment: updatedRec.environment ?? "live",
      config: updatedRec.config,
      webhookSecretFingerprint: updatedRec.webhookSecretFingerprint,
      configuredBy: "tenant_admin",
      configuredByName: activeTenantContext.name,
      dryRunPassed: true,
      dryRunLatencyMs: updatedRec.latencyMs,
      status: "connected",
    });
  }
  audit(
    "Updated connector config",
    id,
    `${def?.name ?? rec.definitionId} — changed fields: ${changedFields.length > 0 ? changedFields.join(", ") : "options only"}${envChange}${modeChange}${priorityChange}`,
  );
  emit();
  return [];
}

/**
 * Disconnect — flips status to disconnected, purges credentials and
 * stops sync. The row stays so it can be reconnected later.
 */
export function disconnectConnector(id: string): void {
  const rec = byId(id);
  if (!rec) return;
  const name = getConnectorDefinition(rec.definitionId)?.name ?? rec.definitionId;
  replace(id, {
    status: "disconnected",
    active: false,
    eventLogging: false,
    config: {},
    health: "idle",
    lastSync: undefined,
    nextSync: undefined,
    lastError: undefined,
    lastErrorAt: undefined,
    connectedAt: undefined,
    accountLabel: undefined,
    events24h: 0,
    eventsPrev24h: 0,
    latencyMs: undefined,
  });
  removeTenantDelegatedConnector(
    activeTenantContext.slug || activeTenantContext.id,
    rec.definitionId,
  );
  audit(
    "Disconnected connector",
    id,
    `${name} — credentials purged, event sync stopped`,
    "warning",
  );
  emit();
}

/** Result of a simulated provider dry-run test call. */
export interface TestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  accountLabel?: string;
  probeStages?: Array<{
    stage: string;
    passed: boolean;
    detail: string;
  }>;
}

/**
 * Test Connection — simulated dry-run probe against current form values.
 * Returns structured 4-stage telemetry for Step 3 of the 5-step BYOK wizard.
 */
export function testConnectorValues(
  definitionId: string,
  config: Record<string, string>,
  opts?: { ownershipMode?: "platform_pool" | "tenant_byok"; environment?: "sandbox" | "live" },
): Promise<TestResult> {
  const def = getConnectorDefinition(definitionId);
  const rec = records.find((r) => r.definitionId === definitionId);
  const latencyMs = 95 + ((definitionId.length * 37) % 290);
  const env = opts?.environment ?? "live";
  const isPool = opts?.ownershipMode === "platform_pool";

  return new Promise<TestResult>((resolve) => {
    setTimeout(() => {
      if (!def) {
        resolve({
          ok: false,
          latencyMs,
          message: "Unknown connector — it is not in the registry.",
        });
        return;
      }

      if (isPool) {
        resolve({
          ok: true,
          latencyMs,
          message: `${def.name} Platform Shared Pool session verified (${env}).`,
          accountLabel: `PFaaS Pooled Sub-Tenant (${env})`,
          probeStages: [
            { stage: "1. Credential Format Valid", passed: true, detail: "Master KMS sub-tenant key injected" },
            { stage: "2. Auth Handshake", passed: true, detail: `HTTP 200 OK · ${latencyMs}ms (${env})` },
            { stage: "3. Required Scopes Verified", passed: true, detail: def.dryRunProbeLabel },
            { stage: "4. Workspace / Account Identity", passed: true, detail: `PFaaS Pooled Sub-Tenant · ${def.name}` },
          ],
        });
        return;
      }

      const missing = def.fields
        .filter((f) => f.required && f.type !== "boolean" && f.type !== "readonly_copy" && !(config[f.key] ?? "").trim())
        .map((f) => f.label);
      if (missing.length > 0) {
        resolve({
          ok: false,
          latencyMs,
          message: `Missing required credentials: ${missing.join(", ")}.`,
          probeStages: [
            { stage: "1. Credential Format Valid", passed: false, detail: `Missing: ${missing.join(", ")}` },
          ],
        });
        return;
      }

      let secretFingerprint = "verified";
      for (const f of def.fields) {
        if (f.json && config[f.key]) {
          try {
            JSON.parse(config[f.key]);
          } catch {
            resolve({
              ok: false,
              latencyMs,
              message: `${f.label} is not valid JSON — the provider rejected it.`,
              probeStages: [
                { stage: "1. Credential Format Valid", passed: false, detail: `${f.label} JSON parse failed` },
              ],
            });
            return;
          }
        }
        if (f.secret && (config[f.key] ?? "").trim().length > 0) {
          if ((config[f.key] ?? "").trim().length < 6) {
            resolve({
              ok: false,
              latencyMs,
              message: `HTTP 401 invalid credentials — ${f.label} looks too short to be a valid key.`,
              probeStages: [
                { stage: "1. Credential Format Valid", passed: true, detail: "Schema validated" },
                { stage: "2. Auth Handshake", passed: false, detail: `HTTP 401 — ${f.label} rejected` },
              ],
            });
            return;
          }
          secretFingerprint = maskSecretFingerprint(config[f.key]);
        }
      }

      const unchanged =
        rec !== undefined && JSON.stringify(rec.config) === JSON.stringify(config);
      if (unchanged && rec!.status === "error") {
        resolve({
          ok: false,
          latencyMs,
          message: rec!.lastError ?? `${def.name} rejected the credentials (HTTP 401).`,
          probeStages: [
            { stage: "1. Credential Format Valid", passed: true, detail: "Schema validated" },
            { stage: "2. Auth Handshake", passed: false, detail: rec!.lastError ?? "HTTP 401 Unauthorized" },
          ],
        });
        return;
      }

      const acct = rec?.accountLabel ?? `${def.name} (${env === "sandbox" ? "Sandbox" : "Production"})`;
      resolve({
        ok: true,
        latencyMs,
        message: `${def.name} dry-run probe succeeded (${def.dryRunProbeLabel}).`,
        accountLabel: acct,
        probeStages: [
          { stage: "1. Credential Format Valid", passed: true, detail: `KMS fingerprint ${secretFingerprint}` },
          { stage: "2. Auth Handshake", passed: true, detail: `HTTP 200 OK · ${latencyMs}ms (${env})` },
          { stage: "3. Required Scopes Verified", passed: true, detail: def.dryRunProbeLabel },
          { stage: "4. Workspace / Account Identity", passed: true, detail: acct },
        ],
      });
    }, 350 + (latencyMs % 250));
  });
}

/** Test a saved record using its stored credentials. */
export function testConnector(id: string): Promise<TestResult> {
  const rec = byId(id);
  if (!rec) {
    return Promise.resolve({ ok: false, latencyMs: 250, message: "Connector not found." });
  }
  return testConnectorValues(rec.definitionId, rec.config, {
    ownershipMode: rec.ownershipMode,
    environment: rec.environment,
  });
}

let lastCreatedConnectorId: string | null = null;

export function getLastCreatedConnectorId(): string | null {
  return lastCreatedConnectorId;
}

/**
 * Install or update a connector from the catalog (5-step BYOK wizard / JSON import).
 */
export function addConnector(
  definitionId: string,
  config: Record<string, string>,
  opts?: {
    eventLogging?: boolean;
    syncFrequency?: ConnectorRecord["syncFrequency"];
    audienceTarget?: string;
    ownershipMode?: "platform_pool" | "tenant_byok";
    environment?: "sandbox" | "live";
    failoverPriority?: number;
    webhookSecretFingerprint?: string;
    subscribedEvents?: string[];
    saveAsDraft?: boolean;
    accountLabel?: string;
  },
): ConnectorRecord | undefined {
  const def = getConnectorDefinition(definitionId);
  if (!def) return undefined;
  const existing = records.find((r) => r.definitionId === def.id);
  const isDraft = Boolean(opts?.saveAsDraft);
  const ownershipMode = opts?.ownershipMode ?? "tenant_byok";
  const environment = opts?.environment ?? "live";

  const sanitizedConfig = sanitizeConnectorConfig(def.id, config);

  const record: ConnectorRecord = {
    id: existing?.id ?? `con-${def.id}-${Date.now().toString(36)}`,
    definitionId: def.id,
    status: isDraft ? "disconnected" : "connected",
    active: !isDraft,
    eventLogging: opts?.eventLogging ?? true,
    config: sanitizedConfig,
    connectedAt: isDraft ? undefined : new Date().toISOString(),
    lastSync: isDraft ? undefined : new Date().toISOString(),
    events24h: existing?.events24h ?? 0,
    eventsPrev24h: existing?.eventsPrev24h ?? 0,
    health: isDraft ? "idle" : "ok",
    latencyMs: isDraft ? undefined : 185,
    syncFrequency: opts?.syncFrequency ?? "hourly",
    audienceTarget: opts?.audienceTarget,
    ownershipMode,
    environment,
    failoverPriority: opts?.failoverPriority,
    webhookSecretFingerprint: opts?.webhookSecretFingerprint,
    subscribedEvents: opts?.subscribedEvents,
    accountLabel: opts?.accountLabel ?? existing?.accountLabel ?? `${def.name} (${environment})`,
  };

  records = existing
    ? records.map((r) => (r.id === existing.id ? record : r))
    : [record, ...records];
  lastCreatedConnectorId = record.id;

  const secretFields = def.fields
    .filter((f) => f.secret && config[f.key])
    .map((f) => `${f.key}=${maskSecretFingerprint(config[f.key])}`);

  audit(
    isDraft ? "Saved connector draft" : "Activated BYOK connector",
    record.id,
    `${def.name} (${def.category}, ${ownershipMode}, ${environment}${opts?.failoverPriority ? `, failover=#${opts.failoverPriority}` : ""}${secretFields.length > 0 ? `, keys: ${secretFields.join(", ")}` : ""})`,
  );
  if (!isDraft) {
    upsertTenantDelegatedConnector({
      tenantId: activeTenantContext.slug || activeTenantContext.id,
      tenantName: activeTenantContext.name,
      providerId: def.id,
      category: def.categoryId,
      ownershipMode,
      environment,
      config: sanitizedConfig,
      webhookSecretFingerprint: opts?.webhookSecretFingerprint,
      configuredBy: "tenant_admin",
      configuredByName: activeTenantContext.name,
      dryRunPassed: true,
      dryRunLatencyMs: record.latencyMs,
      status: "connected",
    });
  }
  emit();
  return record;
}
