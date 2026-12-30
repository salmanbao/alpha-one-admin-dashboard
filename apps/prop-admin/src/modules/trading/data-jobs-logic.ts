/**
 * Pure Data Jobs, DLP & Chain-of-Custody Governance Engine
 *
 * Zero React, DOM, or store imports so unit tests run cleanly under `bun test`
 * and `node:test`. Type-only imports from `data-jobs-store.ts` erase at runtime.
 */

import type {
  CohortSyncSchedule,
  DataJobDirection,
  DataJobRecord,
} from "@/lib/platform/data-jobs-store";

export interface DataJobsPolicyConfig {
  signedUrlTtlMinutes: number;
  maxDownloadsPerToken: number;
  artifactRetentionDays: number;
  rollbackRetentionDays: number;
  requireUnmaskedJustification: boolean;
  autoEncryptUnmaskedExports: boolean;
  alertOnFailedSyncs: boolean;
}

export interface ArtifactDownloadEvent {
  id: string;
  at: string;
  actor: string;
  token: string;
  justification: string;
  piiMode: "masked" | "unmasked";
}

export interface JobOpsMeta {
  revokedTokens: string[];
  downloads: ArtifactDownloadEvent[];
  failureReason?: string;
  failedRowsCount?: number;
  retryAttempts: number;
  chunkSize: number;
}

export interface EnrichedDataJob extends DataJobRecord {
  isExpired: boolean;
  isRevoked: boolean;
  minsLeft: number;
  downloadCount: number;
  remainingDownloads: number;
  canDownload: boolean;
  downloadBlockReason: string | null;
  canRollback: boolean;
  failureReason: string | null;
  failedRowsCount: number;
  retryAttempts: number;
  chunkSize: number;
  lastDownloadedAt: string | null;
  lastDownloadedBy: string | null;
  downloads: ArtifactDownloadEvent[];
}

export interface DataJobsMetrics {
  totalJobs: number;
  activeJobs: number;
  readyJobs: number;
  failedOrPausedJobs: number;
  unmaskedJobs: number;
  expiredOrRevokedReadyJobs: number;
  totalProcessedRows: number;
  totalDownloadsLogged: number;
  unhealthySyncs: number;
}

export type DataJobStatusFilter =
  | "all"
  | "active"
  | "ready"
  | "paused"
  | "failed"
  | "rolled_back"
  | "expired_or_revoked";

export type DataJobPiiFilter = "all" | "unmasked" | "masked";

export type DataJobSortKey = "newest" | "largest" | "expiring_soon";

export type NewJobTemplateKey =
  | "funded_risk"
  | "payout_tax"
  | "gdpr_dsar"
  | "ib_commissions"
  | "warehouse_sync";

export interface NewJobFormInput {
  templateKey: NewJobTemplateKey;
  title: string;
  format: DataJobRecord["format"];
  estimatedRows: number;
  piiMode: "masked" | "unmasked";
  justification: string;
  passwordProtected: boolean;
  destinationTarget: string;
}

export function createDefaultDataJobsPolicy(): DataJobsPolicyConfig {
  return {
    signedUrlTtlMinutes: 15,
    maxDownloadsPerToken: 3,
    artifactRetentionDays: 30,
    rollbackRetentionDays: 30,
    requireUnmaskedJustification: true,
    autoEncryptUnmaskedExports: true,
    alertOnFailedSyncs: true,
  };
}

export function validateDataJobsPolicy(policy: DataJobsPolicyConfig): string | null {
  if (
    !Number.isFinite(policy.signedUrlTtlMinutes) ||
    policy.signedUrlTtlMinutes < 5 ||
    policy.signedUrlTtlMinutes > 60
  ) {
    return "Signed URL TTL must be between 5 and 60 minutes.";
  }
  if (
    !Number.isFinite(policy.maxDownloadsPerToken) ||
    policy.maxDownloadsPerToken < 1 ||
    policy.maxDownloadsPerToken > 10
  ) {
    return "Max downloads per token must be between 1 and 10.";
  }
  if (
    !Number.isFinite(policy.artifactRetentionDays) ||
    policy.artifactRetentionDays < 7 ||
    policy.artifactRetentionDays > 365
  ) {
    return "Artifact retention must be between 7 and 365 days.";
  }
  if (
    !Number.isFinite(policy.rollbackRetentionDays) ||
    policy.rollbackRetentionDays < 7 ||
    policy.rollbackRetentionDays > 90
  ) {
    return "Rollback snapshot retention must be between 7 and 90 days.";
  }
  return null;
}

export function buildEnrichedDataJobs(
  jobs: readonly DataJobRecord[],
  metaById: Record<string, JobOpsMeta>,
  policy: DataJobsPolicyConfig,
  nowMs: number,
): EnrichedDataJob[] {
  return jobs.map((job) => {
    const meta = metaById[job.id];
    const revokedTokens = meta?.revokedTokens ?? [];
    const downloads = meta?.downloads ?? [];
    const expiresMs = new Date(job.signedUrlExpiresAt).getTime();
    const isExpired = Number.isFinite(expiresMs) ? expiresMs < nowMs : false;
    const isRevoked = revokedTokens.includes(job.signedUrlToken);
    const minsLeft = Number.isFinite(expiresMs)
      ? Math.max(0, Math.round((expiresMs - nowMs) / 60_000))
      : 0;

    const tokenDownloadCount = downloads.filter((d) => d.token === job.signedUrlToken).length;
    const remainingDownloads = Math.max(0, policy.maxDownloadsPerToken - tokenDownloadCount);
    const isDownloadableStatus = job.status === "ready" || job.status === "completed";

    let downloadBlockReason: string | null = null;
    if (isDownloadableStatus) {
      if (isRevoked) downloadBlockReason = "Link manually revoked";
      else if (isExpired) downloadBlockReason = "Signed URL expired";
      else if (remainingDownloads === 0) downloadBlockReason = "Max download cap reached for this token";
    }

    const canDownload = isDownloadableStatus && downloadBlockReason === null;
    const canRollback =
      job.direction === "import" &&
      job.status === "completed" &&
      Boolean(job.rollbackAvailableUntil) &&
      new Date(job.rollbackAvailableUntil!).getTime() > nowMs;

    const sortedDownloads = [...downloads].sort(
      (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
    );
    const latest = sortedDownloads[0];

    return {
      ...job,
      isExpired,
      isRevoked,
      minsLeft,
      downloadCount: downloads.length,
      remainingDownloads,
      canDownload,
      downloadBlockReason,
      canRollback,
      failureReason: meta?.failureReason ?? null,
      failedRowsCount: meta?.failedRowsCount ?? Math.max(0, job.totalRows - job.processedRows),
      retryAttempts: meta?.retryAttempts ?? 0,
      chunkSize: meta?.chunkSize ?? 500,
      lastDownloadedAt: latest?.at ?? null,
      lastDownloadedBy: latest?.actor ?? null,
      downloads: sortedDownloads,
    };
  });
}

export function computeDataJobsMetrics(
  jobs: readonly EnrichedDataJob[],
  cohortSyncs: readonly CohortSyncSchedule[],
): DataJobsMetrics {
  const activeJobs = jobs.filter(
    (j) => j.status === "queued" || j.status === "processing",
  ).length;
  const readyJobs = jobs.filter(
    (j) => j.status === "ready" || j.status === "completed",
  ).length;
  const failedOrPausedJobs = jobs.filter(
    (j) => j.status === "failed" || j.status === "paused" || j.status === "cancelled",
  ).length;
  const unmaskedJobs = jobs.filter((j) => j.piiMode === "unmasked").length;
  const expiredOrRevokedReadyJobs = jobs.filter(
    (j) => (j.status === "ready" || j.status === "completed") && (j.isExpired || j.isRevoked),
  ).length;
  const totalProcessedRows = jobs.reduce((sum, j) => sum + j.processedRows, 0);
  const totalDownloadsLogged = jobs.reduce((sum, j) => sum + j.downloadCount, 0);
  const unhealthySyncs = cohortSyncs.filter(
    (s) => s.enabled && s.lastRunStatus !== "Delivered 200 OK",
  ).length;

  return {
    totalJobs: jobs.length,
    activeJobs,
    readyJobs,
    failedOrPausedJobs,
    unmaskedJobs,
    expiredOrRevokedReadyJobs,
    totalProcessedRows,
    totalDownloadsLogged,
    unhealthySyncs,
  };
}

export function filterAndSortDataJobs(
  jobs: readonly EnrichedDataJob[],
  opts: {
    direction: "all" | DataJobDirection;
    status: DataJobStatusFilter;
    pii: DataJobPiiFilter;
    query: string;
    sort: DataJobSortKey;
  },
): EnrichedDataJob[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = jobs.filter((job) => {
    if (opts.direction !== "all" && job.direction !== opts.direction) return false;
    if (opts.pii !== "all" && job.piiMode !== opts.pii) return false;

    if (opts.status === "active") {
      if (job.status !== "queued" && job.status !== "processing") return false;
    } else if (opts.status === "ready") {
      if (job.status !== "ready" && job.status !== "completed") return false;
    } else if (opts.status === "paused") {
      if (job.status !== "paused") return false;
    } else if (opts.status === "failed") {
      if (job.status !== "failed" && job.status !== "cancelled") return false;
    } else if (opts.status === "rolled_back") {
      if (job.status !== "rolled_back") return false;
    } else if (opts.status === "expired_or_revoked") {
      if (!job.isExpired && !job.isRevoked) return false;
    }

    if (!q) return true;
    const hay = [
      job.id,
      job.title,
      job.fileName,
      job.actor,
      job.destinationTarget ?? "",
      job.sha256,
      job.justification ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const sorted = [...filtered];
  if (opts.sort === "largest") {
    sorted.sort((a, b) => b.totalRows - a.totalRows || b.createdAt.localeCompare(a.createdAt));
  } else if (opts.sort === "expiring_soon") {
    sorted.sort((a, b) => {
      const aExp = new Date(a.signedUrlExpiresAt).getTime();
      const bExp = new Date(b.signedUrlExpiresAt).getTime();
      return aExp - bExp;
    });
  } else {
    sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return sorted;
}

export function validateUnmaskedDownloadRequest(input: {
  justification: string;
  dlpAttested: boolean;
  policy: DataJobsPolicyConfig;
}): string | null {
  if (!input.policy.requireUnmaskedJustification) return null;
  if (input.justification.trim().length < 10) {
    return "Enter a business justification or ticket reference (min 10 characters) for unmasked PII access.";
  }
  if (!input.dlpAttested) {
    return "Confirm the DLP handling and non-redistribution attestation checkbox.";
  }
  return null;
}

export function validateRollbackConfirmation(input: {
  jobId: string;
  typedPhrase: string;
  reason: string;
}): { expectedPhrase: string; valid: boolean; error: string | null } {
  const expectedPhrase = `ROLLBACK ${input.jobId.toUpperCase()}`;
  if (input.reason.trim().length < 10) {
    return {
      expectedPhrase,
      valid: false,
      error: "Provide a rollback reason (minimum 10 characters) for the audit log.",
    };
  }
  if (input.typedPhrase.trim().toUpperCase() !== expectedPhrase) {
    return {
      expectedPhrase,
      valid: false,
      error: `Type "${expectedPhrase}" exactly to confirm snapshot rollback.`,
    };
  }
  return { expectedPhrase, valid: true, error: null };
}

export function validateNewJobInput(
  input: NewJobFormInput,
  policy: DataJobsPolicyConfig,
): string | null {
  if (input.title.trim().length < 3) {
    return "Job title must be at least 3 characters.";
  }
  if (!Number.isFinite(input.estimatedRows) || input.estimatedRows < 1 || input.estimatedRows > 500_000) {
    return "Estimated rows must be between 1 and 500,000.";
  }
  if (
    input.templateKey === "warehouse_sync" &&
    !input.destinationTarget.trim()
  ) {
    return "Specify a destination URI for warehouse cohort syncs (e.g., s3://, sftp://, bq://, snowflake://).";
  }
  if (
    input.piiMode === "unmasked" &&
    policy.requireUnmaskedJustification &&
    input.justification.trim().length < 10
  ) {
    return "Unmasked PII jobs require a business justification (minimum 10 characters).";
  }
  return null;
}

export function buildArtifactManifestJson(
  job: EnrichedDataJob,
  tenantName: string,
): Record<string, unknown> {
  return {
    manifestVersion: "1.0",
    generatedAt: new Date().toISOString(),
    tenant: {
      id: job.tenantId,
      name: tenantName,
    },
    artifact: {
      jobId: job.id,
      title: job.title,
      direction: job.direction,
      format: job.format,
      fileName: job.fileName,
      status: job.status,
      totalRows: job.totalRows,
      processedRows: job.processedRows,
      failedRowsCount: job.failedRowsCount,
      sha256: job.sha256,
      piiMode: job.piiMode,
      passwordProtected: Boolean(job.passwordProtected),
      watermarkTag: job.watermarkTag ?? null,
      destinationTarget: job.destinationTarget ?? null,
      justification: job.justification ?? null,
    },
    signedUrl: {
      token: job.signedUrlToken,
      expiresAt: job.signedUrlExpiresAt,
      expired: job.isExpired,
      revoked: job.isRevoked,
      remainingDownloads: job.remainingDownloads,
    },
    chainOfCustody: {
      createdBy: job.actor,
      createdAt: job.createdAt,
      totalDownloads: job.downloadCount,
      downloads: job.downloads,
    },
  };
}

export function buildDataJobsLedgerCsvRows(
  jobs: readonly EnrichedDataJob[],
): Record<string, string | number>[] {
  return jobs.map((job) => ({
    job_id: job.id,
    direction: job.direction,
    title: job.title,
    format: job.format,
    status: job.status,
    pii_mode: job.piiMode,
    password_protected: job.passwordProtected ? "yes" : "no",
    actor: job.actor,
    processed_rows: job.processedRows,
    total_rows: job.totalRows,
    failed_rows: job.failedRowsCount,
    retry_attempts: job.retryAttempts,
    downloads_logged: job.downloadCount,
    link_state: job.isRevoked ? "revoked" : job.isExpired ? "expired" : "active",
    sha256: job.sha256,
    justification: job.justification ?? "",
    destination_target: job.destinationTarget ?? "",
    created_at: job.createdAt,
    signed_url_expires_at: job.signedUrlExpiresAt,
  }));
}
