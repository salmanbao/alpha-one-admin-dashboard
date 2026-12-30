"use client";

/**
 * Persistent Operational & DLP Store for the Data Jobs & Download Center
 * (`pfaas:demo:data-jobs-ops`).
 *
 * Tracks chain-of-custody download events, manually revoked signed URL tokens,
 * failure diagnostics/retry counts, and tenant-level DLP & retention policy.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import {
  createDefaultDataJobsPolicy,
  type ArtifactDownloadEvent,
  type DataJobsPolicyConfig,
  type JobOpsMeta,
} from "@/modules/trading/data-jobs-logic";

const SLOT = "data-jobs-ops";

const policySchema = z.object({
  signedUrlTtlMinutes: z.number(),
  maxDownloadsPerToken: z.number(),
  artifactRetentionDays: z.number(),
  rollbackRetentionDays: z.number(),
  requireUnmaskedJustification: z.boolean(),
  autoEncryptUnmaskedExports: z.boolean(),
  alertOnFailedSyncs: z.boolean(),
});

const downloadEventSchema = z.object({
  id: z.string(),
  at: z.string(),
  actor: z.string(),
  token: z.string(),
  justification: z.string(),
  piiMode: z.enum(["masked", "unmasked"]),
});

const jobMetaSchema = z.object({
  revokedTokens: z.array(z.string()),
  downloads: z.array(downloadEventSchema),
  failureReason: z.string().optional(),
  failedRowsCount: z.number().optional(),
  retryAttempts: z.number(),
  chunkSize: z.number(),
});

const storeSchema = z.object({
  policy: policySchema,
  metaById: z.record(z.string(), jobMetaSchema),
});

interface StoreShape {
  policy: DataJobsPolicyConfig;
  metaById: Record<string, JobOpsMeta>;
}

const DEFAULT_STATE: StoreShape = {
  policy: createDefaultDataJobsPolicy(),
  metaById: {
    "job-exp-9041": {
      revokedTokens: [],
      downloads: [
        {
          id: "dl-seed-9041-1",
          at: "2025-05-19T08:18:42.000Z",
          actor: "Sarah Chen",
          token: "sig_9041_f8a21c",
          justification: "Monthly external risk & liquidity partner reconciliation",
          piiMode: "masked",
        },
      ],
      retryAttempts: 0,
      chunkSize: 1000,
    },
    "job-coh-9088": {
      revokedTokens: [],
      downloads: [],
      failureReason: "SFTP SSH handshake timeout (exit 255) — retry 2/3 exhausted",
      failedRowsCount: 372,
      retryAttempts: 2,
      chunkSize: 500,
    },
  },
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

function getOrEmptyMeta(jobId: string): JobOpsMeta {
  return (
    state.metaById[jobId] ?? {
      revokedTokens: [],
      downloads: [],
      retryAttempts: 0,
      chunkSize: 500,
    }
  );
}

export function useDataJobsOpsVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
    () => 0,
  );
}

export function getDataJobsOpsState(): StoreShape {
  return state;
}

export function updateDataJobsPolicy(
  policy: DataJobsPolicyConfig,
  actor: string,
): void {
  commit({
    ...state,
    policy,
  });
  recordAudit({
    action: "Updated data jobs DLP policy",
    entity: "data-jobs-policy",
    entityId: "tenant-policy",
    module: "trading",
    severity: "warning",
    summary: `TTL=${policy.signedUrlTtlMinutes}m, maxDownloads=${policy.maxDownloadsPerToken}, artifactRetention=${policy.artifactRetentionDays}d, rollbackRetention=${policy.rollbackRetentionDays}d, requireUnmaskedJustification=${policy.requireUnmaskedJustification} by ${actor}`,
  });
}

export function recordArtifactDownload(
  jobId: string,
  event: Omit<ArtifactDownloadEvent, "id" | "at">,
): void {
  const prev = getOrEmptyMeta(jobId);
  const entry: ArtifactDownloadEvent = {
    ...event,
    id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
  };
  commit({
    ...state,
    metaById: {
      ...state.metaById,
      [jobId]: {
        ...prev,
        downloads: [entry, ...prev.downloads].slice(0, 50),
      },
    },
  });
}

export function revokeSignedToken(
  jobId: string,
  token: string,
  actor: string,
  reason: string,
): void {
  const prev = getOrEmptyMeta(jobId);
  const nextRevoked = prev.revokedTokens.includes(token)
    ? prev.revokedTokens
    : [...prev.revokedTokens, token];
  commit({
    ...state,
    metaById: {
      ...state.metaById,
      [jobId]: {
        ...prev,
        revokedTokens: nextRevoked,
      },
    },
  });
  recordAudit({
    action: "Revoked signed artifact download token",
    entity: "data-job",
    entityId: jobId,
    module: "trading",
    severity: "warning",
    summary: `Revoked token ${token} by ${actor}${reason ? ` — ${reason}` : ""}`,
  });
}

export function recordJobRetry(jobId: string, actor: string): void {
  const prev = getOrEmptyMeta(jobId);
  commit({
    ...state,
    metaById: {
      ...state.metaById,
      [jobId]: {
        ...prev,
        retryAttempts: prev.retryAttempts + 1,
        failureReason: undefined,
        failedRowsCount: 0,
      },
    },
  });
  recordAudit({
    action: "Retried background data job",
    entity: "data-job",
    entityId: jobId,
    module: "trading",
    severity: "info",
    summary: `Retry attempt #${prev.retryAttempts + 1} queued by ${actor}`,
  });
}

export function setJobFailureMeta(
  jobId: string,
  failureReason: string,
  failedRowsCount: number,
): void {
  const prev = getOrEmptyMeta(jobId);
  commit({
    ...state,
    metaById: {
      ...state.metaById,
      [jobId]: {
        ...prev,
        failureReason,
        failedRowsCount,
      },
    },
  });
}
