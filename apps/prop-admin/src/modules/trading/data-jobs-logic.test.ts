import test from "node:test";
import assert from "node:assert/strict";
import type { CohortSyncSchedule, DataJobRecord } from "@/lib/platform/data-jobs-store";
import {
  buildArtifactManifestJson,
  buildDataJobsLedgerCsvRows,
  buildEnrichedDataJobs,
  computeDataJobsMetrics,
  createDefaultDataJobsPolicy,
  filterAndSortDataJobs,
  validateDataJobsPolicy,
  validateNewJobInput,
  validateRollbackConfirmation,
  validateUnmaskedDownloadRequest,
} from "./data-jobs-logic";

const NOW = new Date("2026-12-30T12:00:00.000Z").getTime();

function makeJob(overrides: Partial<DataJobRecord>): DataJobRecord {
  return {
    id: "job-1",
    tenantId: "tenant-alpha",
    direction: "export",
    title: "Funded Snapshot",
    format: "XLSX",
    status: "ready",
    progressPct: 100,
    totalRows: 1000,
    processedRows: 1000,
    actor: "Sarah Chen",
    piiMode: "masked",
    sha256: "abc123def456",
    signedUrlToken: "tok_1",
    signedUrlExpiresAt: new Date(NOW + 15 * 60_000).toISOString(),
    fileName: "funded.xlsx",
    createdAt: "2026-12-30T11:00:00.000Z",
    updatedAt: "2026-12-30T11:05:00.000Z",
    ...overrides,
  };
}

function makeSync(overrides: Partial<CohortSyncSchedule>): CohortSyncSchedule {
  return {
    id: "sync-1",
    tenantId: "tenant-alpha",
    name: "Nightly S3",
    segmentKey: "funded_active",
    segmentLabel: "Funded",
    destinationType: "aws_s3",
    destinationUri: "s3://bucket/path/",
    format: "JSONL",
    cadence: "Daily (02:00 UTC)",
    piiPolicy: "masked",
    sha256Manifest: true,
    retentionDays: 30,
    failureWebhookUrl: "https://hooks.example.com",
    enabled: true,
    lastRunAt: "Today 02:00 UTC",
    lastRunStatus: "Delivered 200 OK",
    lastRowCount: 500,
    lastSha256: "sha",
    retryCount: 0,
    ...overrides,
  };
}

test("validates DLP and retention policy bounds", () => {
  const def = createDefaultDataJobsPolicy();
  assert.equal(validateDataJobsPolicy(def), null);
  assert.notEqual(validateDataJobsPolicy({ ...def, signedUrlTtlMinutes: 2 }), null);
  assert.notEqual(validateDataJobsPolicy({ ...def, maxDownloadsPerToken: 20 }), null);
  assert.notEqual(validateDataJobsPolicy({ ...def, artifactRetentionDays: 3 }), null);
  assert.notEqual(validateDataJobsPolicy({ ...def, rollbackRetentionDays: 120 }), null);
});

test("enriches jobs with expiry, revocation, download cap, and rollback eligibility", () => {
  const policy = { ...createDefaultDataJobsPolicy(), maxDownloadsPerToken: 2 };
  const jobs = [
    makeJob({ id: "j-ok", signedUrlToken: "tok_ok" }),
    makeJob({ id: "j-exp", signedUrlExpiresAt: new Date(NOW - 60_000).toISOString() }),
    makeJob({ id: "j-rev", signedUrlToken: "tok_rev" }),
    makeJob({ id: "j-cap", signedUrlToken: "tok_cap" }),
    makeJob({
      id: "j-rb",
      direction: "import",
      status: "completed",
      rollbackAvailableUntil: new Date(NOW + 86_400_000).toISOString(),
    }),
  ];

  const enriched = buildEnrichedDataJobs(
    jobs,
    {
      "j-rev": { revokedTokens: ["tok_rev"], downloads: [], retryAttempts: 0, chunkSize: 500 },
      "j-cap": {
        revokedTokens: [],
        retryAttempts: 0,
        chunkSize: 500,
        downloads: [
          { id: "d1", at: "2026-12-30T11:10:00Z", actor: "A", token: "tok_cap", justification: "ok", piiMode: "masked" },
          { id: "d2", at: "2026-12-30T11:20:00Z", actor: "B", token: "tok_cap", justification: "ok", piiMode: "masked" },
        ],
      },
    },
    policy,
    NOW,
  );

  const byId = new Map(enriched.map((j) => [j.id, j]));
  assert.equal(byId.get("j-ok")!.canDownload, true);
  assert.equal(byId.get("j-exp")!.canDownload, false);
  assert.equal(byId.get("j-exp")!.downloadBlockReason, "Signed URL expired");
  assert.equal(byId.get("j-rev")!.canDownload, false);
  assert.equal(byId.get("j-rev")!.downloadBlockReason, "Link manually revoked");
  assert.equal(byId.get("j-cap")!.canDownload, false);
  assert.equal(byId.get("j-cap")!.remainingDownloads, 0);
  assert.equal(byId.get("j-cap")!.lastDownloadedBy, "B");
  assert.equal(byId.get("j-rb")!.canRollback, true);
});

test("computes metrics, filters across facets, and sorts accurately", () => {
  const policy = createDefaultDataJobsPolicy();
  const enriched = buildEnrichedDataJobs(
    [
      makeJob({ id: "j1", direction: "export", totalRows: 500, piiMode: "masked", createdAt: "2026-12-30T10:00:00Z" }),
      makeJob({ id: "j2", direction: "dsar", totalRows: 2000, piiMode: "unmasked", createdAt: "2026-12-30T12:00:00Z", signedUrlExpiresAt: new Date(NOW - 1000).toISOString() }),
      makeJob({ id: "j3", direction: "import", status: "queued", totalRows: 5000, processedRows: 0, createdAt: "2026-12-30T11:00:00Z" }),
    ],
    {},
    policy,
    NOW,
  );
  const syncs = [
    makeSync({ id: "s1", lastRunStatus: "Delivered 200 OK" }),
    makeSync({ id: "s2", lastRunStatus: "Retrying (Attempt 2/3)" }),
  ];

  const metrics = computeDataJobsMetrics(enriched, syncs);
  assert.equal(metrics.totalJobs, 3);
  assert.equal(metrics.activeJobs, 1);
  assert.equal(metrics.readyJobs, 2);
  assert.equal(metrics.unmaskedJobs, 1);
  assert.equal(metrics.expiredOrRevokedReadyJobs, 1);
  assert.equal(metrics.unhealthySyncs, 1);

  assert.deepEqual(
    filterAndSortDataJobs(enriched, { direction: "dsar", status: "all", pii: "all", query: "", sort: "newest" }).map((j) => j.id),
    ["j2"],
  );
  assert.deepEqual(
    filterAndSortDataJobs(enriched, { direction: "all", status: "expired_or_revoked", pii: "all", query: "", sort: "newest" }).map((j) => j.id),
    ["j2"],
  );
  assert.deepEqual(
    filterAndSortDataJobs(enriched, { direction: "all", status: "all", pii: "unmasked", query: "", sort: "newest" }).map((j) => j.id),
    ["j2"],
  );
  assert.deepEqual(
    filterAndSortDataJobs(enriched, { direction: "all", status: "all", pii: "all", query: "", sort: "largest" }).map((j) => j.id),
    ["j3", "j2", "j1"],
  );
});

test("validates unmasked download attestation, rollback phrase, and new job inputs", () => {
  const policy = createDefaultDataJobsPolicy();
  assert.notEqual(validateUnmaskedDownloadRequest({ justification: "short", dlpAttested: true, policy }), null);
  assert.notEqual(validateUnmaskedDownloadRequest({ justification: "DSAR-2026-0144 verified request", dlpAttested: false, policy }), null);
  assert.equal(validateUnmaskedDownloadRequest({ justification: "DSAR-2026-0144 verified request", dlpAttested: true, policy }), null);

  const badRollback = validateRollbackConfirmation({
    jobId: "job-imp-8820",
    typedPhrase: "ROLLBACK",
    reason: "Wrong column mapping imported",
  });
  assert.equal(badRollback.valid, false);
  assert.equal(badRollback.expectedPhrase, "ROLLBACK JOB-IMP-8820");

  const goodRollback = validateRollbackConfirmation({
    jobId: "job-imp-8820",
    typedPhrase: "rollback job-imp-8820",
    reason: "Wrong column mapping imported",
  });
  assert.equal(goodRollback.valid, true);

  assert.notEqual(
    validateNewJobInput(
      {
        templateKey: "warehouse_sync",
        title: "Sync",
        format: "JSONL",
        estimatedRows: 100,
        piiMode: "masked",
        justification: "",
        passwordProtected: false,
        destinationTarget: "",
      },
      policy,
    ),
    null,
  );
  assert.equal(
    validateNewJobInput(
      {
        templateKey: "gdpr_dsar",
        title: "GDPR DSAR Export",
        format: "DSAR_ZIP",
        estimatedRows: 250,
        piiMode: "unmasked",
        justification: "DSAR ticket #2026-0199 approved by DPO",
        passwordProtected: true,
        destinationTarget: "",
      },
      policy,
    ),
    null,
  );
});

test("builds manifest JSON and compliance audit ledger CSV rows", () => {
  const policy = createDefaultDataJobsPolicy();
  const [job] = buildEnrichedDataJobs([makeJob({ id: "j-m1" })], {}, policy, NOW);
  const manifest = buildArtifactManifestJson(job, "Alpha Funded");
  assert.equal(manifest.manifestVersion, "1.0");
  assert.equal((manifest.artifact as Record<string, unknown>).sha256, "abc123def456");

  const rows = buildDataJobsLedgerCsvRows([job]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].job_id, "j-m1");
  assert.equal(rows[0].link_state, "active");
});
