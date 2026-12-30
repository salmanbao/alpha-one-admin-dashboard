/**
 * PFaaS Prop Admin — Async Data Jobs, Saved Mapping Presets & Cohort Sync Store
 *
 * Hydration-safe `useSyncExternalStore` + `localStorage` persistence for:
 * - Async Import & Export background jobs (up to 500k rows) with 15-min expiring
 *   signed download links, SHA-256 checksums, and 30-day rollback snapshots.
 * - Saved named column-mapping presets (FPFX, PropAccount, Tradeify, custom).
 * - Scheduled Trader Cohort Syncs to S3, GCS, SFTP, BigQuery, and Snowflake.
 */

import { useSyncExternalStore } from "react";
import type { MigrationField } from "@pfaas/platform-core";

export type DataJobDirection = "import" | "export" | "dsar" | "cohort_sync";
export type DataJobStatus =
  | "queued"
  | "processing"
  | "paused"
  | "ready"
  | "completed"
  | "cancelled"
  | "failed"
  | "rolled_back";

export interface DataJobRecord {
  id: string;
  tenantId: string;
  direction: DataJobDirection;
  title: string;
  format: "CSV" | "XLSX" | "JSONL" | "ZIP" | "DSAR_ZIP" | "PARQUET_SYNC";
  status: DataJobStatus;
  progressPct: number;
  totalRows: number;
  processedRows: number;
  actor: string;
  piiMode: "masked" | "unmasked";
  justification?: string;
  passwordProtected?: boolean;
  watermarkTag?: string;
  sha256: string;
  signedUrlToken: string;
  signedUrlExpiresAt: string;
  rollbackAvailableUntil?: string;
  fileName: string;
  /** Optional inline payload for small/demo browser re-download while URL is unexpired */
  inlinePayload?: string;
  inlineMime?: string;
  destinationTarget?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedMappingPreset {
  id: string;
  name: string;
  provider: string;
  description: string;
  mapping: Partial<Record<MigrationField, string>>;
  builtIn?: boolean;
  createdAt: string;
}

export type WarehouseDestinationType =
  | "aws_s3"
  | "gcs"
  | "sftp"
  | "bigquery"
  | "snowflake";

export interface CohortSyncSchedule {
  id: string;
  tenantId: string;
  name: string;
  segmentKey:
    | "all_traders"
    | "funded_active"
    | "phase_2_candidates"
    | "vip_platinum"
    | "kyc_pending"
    | "high_risk_drawdown";
  segmentLabel: string;
  destinationType: WarehouseDestinationType;
  destinationUri: string;
  format: "CSV" | "XLSX" | "JSONL";
  cadence: "Hourly" | "Daily (02:00 UTC)" | "Weekly (Mon 06:00 UTC)" | "Monthly";
  piiPolicy: "masked" | "unmasked_encrypted";
  sha256Manifest: boolean;
  retentionDays: number;
  failureWebhookUrl: string;
  enabled: boolean;
  lastRunAt: string;
  lastRunStatus: "Delivered 200 OK" | "Retrying (Attempt 2/3)" | "Failed (Auth)" | "Pending";
  lastRowCount: number;
  lastSha256: string;
  retryCount: number;
}

interface DataJobsStoreState {
  jobs: DataJobRecord[];
  mappingPresets: SavedMappingPreset[];
  cohortSyncs: CohortSyncSchedule[];
}

const STORAGE_KEY = "pfaas:prop-admin:data-jobs-v1";

function minutesFromNowIso(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

function daysFromNowIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

const BUILTIN_MAPPING_PRESETS: SavedMappingPreset[] = [
  {
    id: "preset-fpfx",
    name: "Legacy FPFX Weekly Feed",
    provider: "FPFX Tech",
    description: "Standard FPFX CRM & MT5 snapshot schema with affiliate & tax columns.",
    builtIn: true,
    createdAt: "2025-04-01T00:00:00.000Z",
    mapping: {
      externalUserId: "fpfx_user_id",
      fullName: "trader_full_name",
      email: "email_address",
      phone: "mobile_phone",
      country: "country_code",
      traderStatus: "profile_status",
      joinedAt: "registered_date",
      accountId: "mt5_login",
      accountPlatform: "trading_platform",
      brokerServer: "mt5_server",
      challengePlanId: "plan_sku",
      challengePhase: "stage_name",
      accountStatus: "acct_state",
      initialBalance: "starting_balance",
      balance: "current_balance",
      equity: "current_equity",
      dailyDdRemaining: "daily_loss_buffer",
      maxDdRemaining: "max_dd_buffer",
      closedTrades: "trade_count",
      totalPnl: "net_pnl_usd",
      winRate: "win_pct",
      affiliateIbCode: "ib_ref_code",
      totalPayoutsUsd: "lifetime_payouts",
      kycStatus: "kyc_state",
      taxFormStatus: "tax_doc_state",
      fundedContractSigned: "agreement_signed",
      vipTier: "loyalty_tier",
    },
  },
  {
    id: "preset-propaccount",
    name: "PropAccount Standard Export",
    provider: "PropAccount",
    description: "PropAccount multi-phase challenge and Match-Trader/cTrader login sheet.",
    builtIn: true,
    createdAt: "2025-04-10T00:00:00.000Z",
    mapping: {
      externalUserId: "customer_uid",
      fullName: "full_name",
      email: "email",
      phone: "phone",
      country: "country_iso2",
      joinedAt: "created_at",
      accountId: "broker_login",
      accountPlatform: "platform",
      brokerServer: "broker_server",
      challengePlanId: "challenge_plan_id",
      challengePhase: "phase",
      accountStatus: "account_status",
      initialBalance: "initial_balance",
      balance: "balance",
      equity: "equity",
      closedTrades: "closed_trades",
      totalPnl: "total_pnl",
      winRate: "win_rate_pct",
      kycStatus: "kyc_status",
    },
  },
  {
    id: "preset-tradeify",
    name: "Tradeify / MyFundedFX Migration",
    provider: "Tradeify / MyFundedFX",
    description: "Futures & FX cohort export including TradeLocker/DXTrade and payout totals.",
    builtIn: true,
    createdAt: "2025-04-15T00:00:00.000Z",
    mapping: {
      traderId: "trader_id",
      externalUserId: "external_user_id",
      fullName: "full_name",
      email: "email",
      phone: "phone",
      country: "country_iso2",
      traderStatus: "status",
      joinedAt: "joined_at",
      accountId: "account_id",
      accountPlatform: "platform",
      brokerServer: "broker_server",
      challengePlanId: "challenge_plan_id",
      challengePhase: "phase",
      accountStatus: "account_status",
      initialBalance: "initial_balance",
      balance: "balance",
      equity: "equity",
      dailyDdRemaining: "daily_dd_remaining",
      maxDdRemaining: "max_dd_remaining",
      closedTrades: "closed_trades",
      totalPnl: "total_pnl",
      winRate: "win_rate_pct",
      affiliateIbCode: "affiliate_ib_code",
      totalPayoutsUsd: "total_payouts_usd",
      kycStatus: "kyc_status",
      taxFormStatus: "tax_form_status",
      fundedContractSigned: "funded_contract_signed",
      vipTier: "vip_tier",
    },
  },
];

const SEEDED_JOBS: DataJobRecord[] = [
  {
    id: "job-exp-9041",
    tenantId: "tenant-alpha",
    direction: "export",
    title: "Funded Core Traders — Full Canonical 28-Field Snapshot",
    format: "XLSX",
    status: "ready",
    progressPct: 100,
    totalRows: 12480,
    processedRows: 12480,
    actor: "Sarah Chen",
    piiMode: "masked",
    justification: "Monthly external risk & liquidity partner reconciliation",
    passwordProtected: true,
    watermarkTag: "Sarah Chen · 2025-05-19T08:15:00Z",
    sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    signedUrlToken: "sig_9041_f8a21c",
    signedUrlExpiresAt: "2027-01-01T00:00:00.000Z",
    fileName: "alpha-funded-traders-canonical-28.xlsx",
    createdAt: "2025-05-19T08:14:10.000Z",
    updatedAt: "2025-05-19T08:15:02.000Z",
  },
  {
    id: "job-dsa-9104",
    tenantId: "tenant-alpha",
    direction: "dsar",
    title: "GDPR Art. 20 DSAR Pack — Elena Althaus (72h SLA)",
    format: "DSAR_ZIP",
    status: "ready",
    progressPct: 100,
    totalRows: 418,
    processedRows: 418,
    actor: "Compliance Desk",
    piiMode: "unmasked",
    justification: "GDPR Art. 20 subject access request DSAR-2026-0144",
    passwordProtected: true,
    watermarkTag: "DSAR-2026-0144 · Compliance Desk",
    sha256: "2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae",
    signedUrlToken: "sig_9104_d7e31a",
    signedUrlExpiresAt: "2027-01-01T00:00:00.000Z",
    fileName: "dsar-elena-althaus-2026-0144.zip",
    createdAt: "2025-05-19T06:40:00.000Z",
    updatedAt: "2025-05-19T06:42:18.000Z",
  },
  {
    id: "job-coh-9088",
    tenantId: "tenant-alpha",
    direction: "cohort_sync",
    title: "Weekly Payout & Tax Compliance SFTP Drop (W-8/W-9)",
    format: "XLSX",
    status: "failed",
    progressPct: 39,
    totalRows: 612,
    processedRows: 240,
    actor: "Scheduler Worker",
    piiMode: "unmasked",
    justification: "Automated weekly tax partner reporting sync",
    passwordProtected: true,
    watermarkTag: "SFTP-TaxPartner · Auto-Sync",
    sha256: "9b74c9897bac770ffc029102a200c5de90123456789abcdef0123456789abcde",
    signedUrlToken: "sig_9088_a11f40",
    signedUrlExpiresAt: "2025-05-19T06:17:00.000Z",
    destinationTarget: "sftp://compliance-drop.taxpartner.io/inbound/alpha/",
    fileName: "alpha-tax-cohort-w8-w9-2025w20.xlsx",
    createdAt: "2025-05-19T06:00:00.000Z",
    updatedAt: "2025-05-19T06:02:14.000Z",
  },
  {
    id: "job-imp-8820",
    tenantId: "tenant-alpha",
    direction: "import",
    title: "Q2 Legacy FPFX Cutover (Chunked Async Worker)",
    format: "CSV",
    status: "completed",
    progressPct: 100,
    totalRows: 28450,
    processedRows: 28450,
    actor: "Sarah Chen",
    piiMode: "unmasked",
    justification: "Legacy broker migration wave 2 (idempotent upsert)",
    sha256: "8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4",
    signedUrlToken: "sig_8820_c19b0e",
    signedUrlExpiresAt: "2025-05-18T14:45:00.000Z",
    rollbackAvailableUntil: "2027-06-18T14:30:00.000Z",
    fileName: "fpfx-wave2-traders-28k.csv",
    createdAt: "2025-05-18T14:18:00.000Z",
    updatedAt: "2025-05-18T14:30:00.000Z",
  },
];

const SEEDED_COHORT_SYNCS: CohortSyncSchedule[] = [
  {
    id: "sync-s3-funded",
    tenantId: "tenant-alpha",
    name: "Nightly Funded Traders Canonical Warehouse Mirror",
    segmentKey: "funded_active",
    segmentLabel: "Funded & Scaling Traders",
    destinationType: "aws_s3",
    destinationUri: "s3://alpha-capital-bi-vault/traders/canonical-28/",
    format: "JSONL",
    cadence: "Daily (02:00 UTC)",
    piiPolicy: "masked",
    sha256Manifest: true,
    retentionDays: 90,
    failureWebhookUrl: "https://hooks.alphacapital.io/ops/export-alerts",
    enabled: true,
    lastRunAt: "Today 02:00 UTC",
    lastRunStatus: "Delivered 200 OK",
    lastRowCount: 4180,
    lastSha256: "7a9c1f03b8d2e14992f8a1b5c3d7e904a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6",
    retryCount: 0,
  },
  {
    id: "sync-snowflake-crm",
    tenantId: "tenant-alpha",
    name: "Snowflake Growth & Affiliate Attribution Cohort",
    segmentKey: "all_traders",
    segmentLabel: "All Active Tenant Traders",
    destinationType: "snowflake",
    destinationUri: "snowflake://ALPHA_PROD.ANALYTICS.TRADER_COHORTS",
    format: "CSV",
    cadence: "Hourly",
    piiPolicy: "masked",
    sha256Manifest: true,
    retentionDays: 30,
    failureWebhookUrl: "https://hooks.alphacapital.io/growth/warehouse-sync",
    enabled: true,
    lastRunAt: "14:00 UTC",
    lastRunStatus: "Delivered 200 OK",
    lastRowCount: 18940,
    lastSha256: "4e1243bd22c66e76c2ba9eddc1f91394e57f9f83f0a1b2c3d4e5f60718293a4b",
    retryCount: 0,
  },
  {
    id: "sync-sftp-tax",
    tenantId: "tenant-alpha",
    name: "Weekly Payout & Tax Compliance SFTP Drop (W-8/W-9)",
    segmentKey: "vip_platinum",
    segmentLabel: "VIP Platinum & High-Payout Cohort",
    destinationType: "sftp",
    destinationUri: "sftp://compliance-drop.taxpartner.io/inbound/alpha/",
    format: "XLSX",
    cadence: "Weekly (Mon 06:00 UTC)",
    piiPolicy: "unmasked_encrypted",
    sha256Manifest: true,
    retentionDays: 14,
    failureWebhookUrl: "https://hooks.alphacapital.io/compliance/pagerduty",
    enabled: true,
    lastRunAt: "May 19 06:02 UTC",
    lastRunStatus: "Retrying (Attempt 2/3)",
    lastRowCount: 612,
    lastSha256: "9b74c9897bac770ffc029102a200c5de90123456789abcdef0123456789abcde",
    retryCount: 2,
  },
  {
    id: "sync-bq-risk",
    tenantId: "tenant-alpha",
    name: "BigQuery Drawdown & Breach Telemetry Feed",
    segmentKey: "high_risk_drawdown",
    segmentLabel: "High-Risk Drawdown Watchlist",
    destinationType: "bigquery",
    destinationUri: "bq://alpha-risk-gcp.surveillance.trader_risk_snapshots",
    format: "JSONL",
    cadence: "Hourly",
    piiPolicy: "masked",
    sha256Manifest: true,
    retentionDays: 60,
    failureWebhookUrl: "https://hooks.alphacapital.io/risk/bq-alerts",
    enabled: true,
    lastRunAt: "14:00 UTC",
    lastRunStatus: "Delivered 200 OK",
    lastRowCount: 342,
    lastSha256: "1c8aff950685c2ed4bc3174f3472287b56d9517b9c948127319a09a7a36deac8",
    retryCount: 0,
  },
];

const DEFAULT_STATE: DataJobsStoreState = {
  jobs: SEEDED_JOBS,
  mappingPresets: BUILTIN_MAPPING_PRESETS,
  cohortSyncs: SEEDED_COHORT_SYNCS,
};

let cachedState: DataJobsStoreState | null = null;
const listeners = new Set<() => void>();

function readStore(): DataJobsStoreState {
  if (typeof window === "undefined") return DEFAULT_STATE;
  if (cachedState) return cachedState;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedState = DEFAULT_STATE;
      return cachedState;
    }
    const parsed = JSON.parse(raw) as Partial<DataJobsStoreState>;
    cachedState = {
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : SEEDED_JOBS,
      mappingPresets: Array.isArray(parsed.mappingPresets)
        ? parsed.mappingPresets
        : BUILTIN_MAPPING_PRESETS,
      cohortSyncs: Array.isArray(parsed.cohortSyncs)
        ? parsed.cohortSyncs
        : SEEDED_COHORT_SYNCS,
    };
    return cachedState;
  } catch {
    cachedState = DEFAULT_STATE;
    return cachedState;
  }
}

function writeStore(next: DataJobsStoreState): void {
  cachedState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota limits in private mode */
    }
  }
  listeners.forEach((fn) => fn());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDataJobsStore(): DataJobsStoreState {
  return useSyncExternalStore(subscribe, readStore, () => DEFAULT_STATE);
}

export function enqueueDataJob(
  input: Omit<
    DataJobRecord,
    | "id"
    | "status"
    | "progressPct"
    | "processedRows"
    | "signedUrlToken"
    | "signedUrlExpiresAt"
    | "createdAt"
    | "updatedAt"
  > & { immediateReady?: boolean },
): DataJobRecord {
  const now = new Date().toISOString();
  const id = `job-${input.direction.slice(0, 3)}-${Date.now().toString(36)}`;
  const record: DataJobRecord = {
    ...input,
    id,
    status: input.immediateReady ? "ready" : "queued",
    progressPct: input.immediateReady ? 100 : 8,
    processedRows: input.immediateReady ? input.totalRows : 0,
    signedUrlToken: `sig_${id}_${Math.random().toString(36).slice(2, 8)}`,
    signedUrlExpiresAt: minutesFromNowIso(15),
    rollbackAvailableUntil:
      input.direction === "import" ? daysFromNowIso(30) : undefined,
    createdAt: now,
    updatedAt: now,
  };
  const current = readStore();
  writeStore({ ...current, jobs: [record, ...current.jobs].slice(0, 60) });
  return record;
}

export function updateDataJob(
  jobId: string,
  updater: (job: DataJobRecord) => DataJobRecord,
): void {
  const current = readStore();
  writeStore({
    ...current,
    jobs: current.jobs.map((j) =>
      j.id === jobId
        ? { ...updater(j), updatedAt: new Date().toISOString() }
        : j,
    ),
  });
}

export function refreshSignedDownloadUrl(jobId: string, ttlMinutes = 15): void {
  updateDataJob(jobId, (j) => ({
    ...j,
    signedUrlToken: `sig_${j.id}_${Math.random().toString(36).slice(2, 8)}`,
    signedUrlExpiresAt: minutesFromNowIso(Math.max(5, Math.min(60, ttlMinutes))),
  }));
}

export function deleteMappingPreset(presetId: string): void {
  const current = readStore();
  writeStore({
    ...current,
    mappingPresets: current.mappingPresets.filter(
      (p) => p.id !== presetId || p.builtIn === true,
    ),
  });
}

export function purgeExpiredJobs(nowMs = Date.now()): number {
  const current = readStore();
  const kept = current.jobs.filter((job) => {
    const expired = new Date(job.signedUrlExpiresAt).getTime() < nowMs;
    const terminal =
      job.status === "cancelled" ||
      job.status === "failed" ||
      job.status === "rolled_back";
    return !(expired && terminal);
  });
  const removed = current.jobs.length - kept.length;
  if (removed > 0) {
    writeStore({ ...current, jobs: kept });
  }
  return removed;
}

export function saveMappingPreset(
  input: Omit<SavedMappingPreset, "id" | "createdAt">,
): SavedMappingPreset {
  const preset: SavedMappingPreset = {
    ...input,
    id: `preset-${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
  };
  const current = readStore();
  writeStore({
    ...current,
    mappingPresets: [preset, ...current.mappingPresets],
  });
  return preset;
}

export function upsertCohortSync(schedule: CohortSyncSchedule): void {
  const current = readStore();
  const exists = current.cohortSyncs.some((s) => s.id === schedule.id);
  writeStore({
    ...current,
    cohortSyncs: exists
      ? current.cohortSyncs.map((s) => (s.id === schedule.id ? schedule : s))
      : [schedule, ...current.cohortSyncs],
  });
}

export function deleteCohortSync(scheduleId: string): void {
  const current = readStore();
  writeStore({
    ...current,
    cohortSyncs: current.cohortSyncs.filter((s) => s.id !== scheduleId),
  });
}
