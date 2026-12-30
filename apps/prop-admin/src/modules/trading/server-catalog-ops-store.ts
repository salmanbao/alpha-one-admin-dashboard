"use client";

/**
 * Persistent Operational Metadata & Audit Store for the Trading Server Catalog
 * (`pfaas:demo:server-catalog-ops`).
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import type {
  ServerCatalogAuditEntry,
  ServerOpsMetadata,
} from "@/modules/trading/server-catalog-logic";

const SLOT = "server-catalog-ops";

const opsPatchSchema = z.object({
  failoverServerId: z.string().nullable().optional(),
  priority: z.enum(["primary", "secondary", "standby"]).optional(),
  protocol: z
    .enum([
      "MT5 Manager API",
      "MT4 Manager API",
      "FIX 4.4",
      "cTrader Open API",
      "REST + WebSocket",
    ])
    .optional(),
  timezone: z.string().optional(),
  tlsCertDaysRemaining: z.number().optional(),
  apiKeyRotatedAt: z.string().optional(),
  quoteTicksPerSec: z.number().optional(),
  orderRejectRatePct: z.number().optional(),
  autoFailoverEnabled: z.boolean().optional(),
  autoDrainLoadPct: z.number().optional(),
});

const logEntrySchema = z.object({
  id: z.string(),
  at: z.string(),
  actor: z.string(),
  action: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
  summary: z.string(),
  reason: z.string().optional(),
});

const storeSchema = z.object({
  opsById: z.record(z.string(), opsPatchSchema),
  logs: z.array(logEntrySchema),
});

interface StoreShape {
  opsById: Record<string, Partial<ServerOpsMetadata>>;
  logs: ServerCatalogAuditEntry[];
}

const DEFAULT_STATE: StoreShape = {
  opsById: {},
  logs: [],
};

const listeners = new Set<() => void>();
let version = 0;

let state: StoreShape = loadDemoState(SLOT, storeSchema, DEFAULT_STATE) as StoreShape;

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

function makeLog(
  actor: string,
  action: string,
  severity: ServerCatalogAuditEntry["severity"],
  summary: string,
  reason?: string,
): ServerCatalogAuditEntry {
  return {
    id: `srvlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    actor,
    action,
    severity,
    summary,
    reason,
  };
}

export function getServerCatalogOpsState(): StoreShape {
  return state;
}

export function useServerCatalogOpsVersion(): number {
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

export function recordServerCatalogEvent(input: {
  actor: string;
  action: string;
  severity: ServerCatalogAuditEntry["severity"];
  summary: string;
  reason?: string;
}): void {
  commit({
    ...state,
    logs: [
      makeLog(input.actor, input.action, input.severity, input.summary, input.reason),
      ...state.logs,
    ].slice(0, 80),
  });
}

export function updateServerOpsMetadata(input: {
  serverId: string;
  serverName: string;
  patch: Partial<ServerOpsMetadata>;
  actor: string;
  reason: string;
}): void {
  const summary = `Updated ops/failover metadata for ${input.serverName}.`;
  commit({
    opsById: {
      ...state.opsById,
      [input.serverId]: {
        ...state.opsById[input.serverId],
        ...input.patch,
      },
    },
    logs: [
      makeLog(input.actor, "ops_updated", "info", summary, input.reason),
      ...state.logs,
    ].slice(0, 80),
  });
  recordAudit({
    action: "bridge_server.ops_updated",
    entity: "bridge-server",
    entityId: input.serverId,
    module: "trading",
    severity: "info",
    summary: `${summary} Reason: ${input.reason}`,
  });
}

export function rotateBridgeServerApiKey(input: {
  serverId: string;
  serverName: string;
  actor: string;
  reason: string;
}): void {
  const now = new Date().toISOString();
  const summary = `Rotated bridge API credentials & renewed TLS session token for ${input.serverName}.`;
  commit({
    opsById: {
      ...state.opsById,
      [input.serverId]: {
        ...state.opsById[input.serverId],
        apiKeyRotatedAt: now,
        tlsCertDaysRemaining: 365,
      },
    },
    logs: [
      makeLog(input.actor, "api_key_rotated", "warning", summary, input.reason),
      ...state.logs,
    ].slice(0, 80),
  });
  recordAudit({
    action: "bridge_server.api_key_rotated",
    entity: "bridge-server",
    entityId: input.serverId,
    module: "trading",
    severity: "warning",
    summary: `${summary} Reason: ${input.reason}`,
  });
}
