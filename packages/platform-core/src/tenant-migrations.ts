import { useSyncExternalStore } from "react";

export type MigrationStatus =
  | "draft"
  | "ready"
  | "running"
  | "paused"
  | "completed"
  | "rolled-back";

export type MigrationField =
  | "traderId"
  | "externalUserId"
  | "fullName"
  | "email"
  | "phone"
  | "country"
  | "traderStatus"
  | "joinedAt"
  | "accountId"
  | "accountPlatform"
  | "brokerServer"
  | "challengePlanId"
  | "challengePhase"
  | "accountStatus"
  | "initialBalance"
  | "balance"
  | "equity"
  | "dailyDdRemaining"
  | "maxDdRemaining"
  | "currency"
  | "leverage"
  | "closedTrades"
  | "totalPnl"
  | "winRate"
  | "affiliateIbCode"
  | "totalPayoutsUsd"
  | "kycStatus"
  | "taxFormStatus"
  | "fundedContractSigned"
  | "vipTier";

export type MigrationImportMode = "create_only" | "upsert" | "link_only";

export interface MigrationFieldDiff {
  field: string;
  from: string;
  to: string;
}

export interface MigrationScope {
  traderProfiles: boolean;
  accountSnapshots: boolean;
  tradingSummary: boolean;
  kycStatus: boolean;
}

export interface MigrationRow {
  id: string;
  sourceRow: number;
  traderId?: string;
  externalUserId: string;
  fullName: string;
  email: string;
  phone?: string;
  targetUserId?: string;
  country: string;
  traderStatus?: string;
  joinedAt: string;
  accountId: string;
  accountPlatform: string;
  brokerServer?: string;
  challengePlanId?: string;
  challengePhase: string;
  accountStatus: string;
  initialBalance?: number | null;
  balance: number | null;
  equity: number | null;
  dailyDdRemaining?: number | null;
  maxDdRemaining?: number | null;
  currency: string;
  leverage: string;
  closedTrades: number | null;
  totalPnl: number | null;
  winRate: number | null;
  affiliateIbCode?: string;
  totalPayoutsUsd?: number | null;
  kycStatus: string;
  taxFormStatus?: string;
  fundedContractSigned?: string;
  vipTier?: string;
  sanctionFlag?: string;
  upsertDiffs?: MigrationFieldDiff[];
  action: "include" | "link" | "upsert" | "skip";
  issues: string[];
}

export interface MigrationAuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface MigrationDryRun {
  newUsers: number;
  linkedUsers?: number;
  accountSnapshots: number;
  skippedRows: number;
  conflictEmails: number;
  invalidRows: number;
  runAt: string;
}

export interface MigrationReconciliation {
  sourceUsers: number;
  importedUsers: number;
  linkedUsers?: number;
  accountSnapshots: number;
  skippedRows: number;
  unmatchedRows: number;
  completedAt: string;
}

export interface TenantMigration {
  id: string;
  tenantId: string;
  tenantName: string;
  name: string;
  sourceProvider: string;
  status: MigrationStatus;
  step: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  sourceFileName: string;
  sourceHeaders: string[];
  sourceRows: Record<string, string>[];
  fieldMapping: Partial<Record<MigrationField, string>>;
  scope: MigrationScope;
  rows: MigrationRow[];
  dryRun: MigrationDryRun | null;
  progressPct: number;
  progressMessage: string;
  reconciliation: MigrationReconciliation | null;
  platformReview: "not-requested" | "requested" | "reviewed";
  inviteResends: number;
  inviteTokens: Record<string, string>;
  importMode?: MigrationImportMode;
  idempotencyHash?: string;
  throttleRatePerMin?: number;
  suppressInvites?: boolean;
  rollbackExpiresAt?: string;
  ingressSource?: "file_upload" | "broker_api" | "competitor_preset" | "sftp_s3";
  audit: MigrationAuditEntry[];
}

export interface LegacyAccountSnapshot {
  externalId: string;
  label: string;
  platform: string;
  phase: string;
  status: string;
  balance: number | null;
  equity: number | null;
  currency: string;
  leverage: string;
  closedTrades: number | null;
  totalPnl: number | null;
  winRate: number | null;
  asOf: string;
}

export interface MigratedTraderProfile {
  id: string;
  migrationId: string;
  tenantId: string;
  sourceProvider: string;
  externalUserId: string;
  fullName: string;
  email: string;
  country: string;
  joinedAt: string;
  status: "invited";
  linkedToExisting: boolean;
  legacyKycStatus: string;
  challengePhase: "phase-1" | "phase-2" | "funded" | "none";
  inviteToken: string;
  inviteStatus: "pending" | "claimed";
  claimedAt?: string;
  legacyAccounts: LegacyAccountSnapshot[];
}

export const TENANT_MIGRATIONS_STORAGE_KEY = "pfaas:demo:tenant-migrations";
export const TENANT_MIGRATIONS_EVENT = "pfaas:tenant-migrations:changed";

const EMPTY_MIGRATIONS: TenantMigration[] = [];
const listeners = new Set<() => void>();
let snapshot: TenantMigration[] | null = null;
let storageListenerAttached = false;
let migrationSequence = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTenantMigration(value: unknown): value is TenantMigration {
  if (!isRecord(value)) return false;
  const scope = value.scope;
  const nullableNumber = (item: unknown) => item === null || typeof item === "number";
  const rowIsValid = (row: unknown): row is MigrationRow =>
    isRecord(row) &&
    typeof row.id === "string" &&
    typeof row.sourceRow === "number" &&
    typeof row.externalUserId === "string" &&
    typeof row.fullName === "string" &&
    typeof row.email === "string" &&
    (row.targetUserId === undefined || typeof row.targetUserId === "string") &&
    typeof row.country === "string" &&
    typeof row.joinedAt === "string" &&
    typeof row.accountId === "string" &&
    typeof row.accountPlatform === "string" &&
    typeof row.challengePhase === "string" &&
    typeof row.accountStatus === "string" &&
    nullableNumber(row.balance) &&
    nullableNumber(row.equity) &&
    typeof row.currency === "string" &&
    typeof row.leverage === "string" &&
    nullableNumber(row.closedTrades) &&
    nullableNumber(row.totalPnl) &&
    nullableNumber(row.winRate) &&
    typeof row.kycStatus === "string" &&
    (row.action === "include" || row.action === "link" || row.action === "upsert" || row.action === "skip") &&
    Array.isArray(row.issues) &&
    row.issues.every((issue) => typeof issue === "string");
  const auditIsValid = (entry: unknown): entry is MigrationAuditEntry =>
    isRecord(entry) &&
    typeof entry.id === "string" &&
    typeof entry.at === "string" &&
    typeof entry.actor === "string" &&
    typeof entry.action === "string" &&
    typeof entry.detail === "string";
  return (
    typeof value.id === "string" &&
    typeof value.tenantId === "string" &&
    typeof value.tenantName === "string" &&
    typeof value.name === "string" &&
    typeof value.sourceProvider === "string" &&
    ["draft", "ready", "running", "paused", "completed", "rolled-back"].includes(String(value.status)) &&
    typeof value.step === "number" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    typeof value.createdBy === "string" &&
    typeof value.sourceFileName === "string" &&
    Array.isArray(value.sourceHeaders) &&
    value.sourceHeaders.every((header) => typeof header === "string") &&
    Array.isArray(value.sourceRows) &&
    value.sourceRows.every(
      (row) => isRecord(row) && Object.values(row).every((cell) => typeof cell === "string"),
    ) &&
    isRecord(value.fieldMapping) &&
    Object.values(value.fieldMapping).every((field) => typeof field === "string") &&
    isRecord(scope) &&
    typeof scope.traderProfiles === "boolean" &&
    typeof scope.accountSnapshots === "boolean" &&
    typeof scope.tradingSummary === "boolean" &&
    typeof scope.kycStatus === "boolean" &&
    Array.isArray(value.rows) &&
    value.rows.every(rowIsValid) &&
    (value.dryRun === null ||
      (isRecord(value.dryRun) &&
        typeof value.dryRun.newUsers === "number" &&
        (value.dryRun.linkedUsers === undefined || typeof value.dryRun.linkedUsers === "number") &&
        typeof value.dryRun.accountSnapshots === "number" &&
        typeof value.dryRun.skippedRows === "number" &&
        typeof value.dryRun.conflictEmails === "number" &&
        typeof value.dryRun.invalidRows === "number" &&
        typeof value.dryRun.runAt === "string")) &&
    typeof value.progressPct === "number" &&
    typeof value.progressMessage === "string" &&
    (value.reconciliation === null ||
      (isRecord(value.reconciliation) &&
        typeof value.reconciliation.sourceUsers === "number" &&
        typeof value.reconciliation.importedUsers === "number" &&
        (value.reconciliation.linkedUsers === undefined ||
          typeof value.reconciliation.linkedUsers === "number") &&
        typeof value.reconciliation.accountSnapshots === "number" &&
        typeof value.reconciliation.skippedRows === "number" &&
        typeof value.reconciliation.unmatchedRows === "number" &&
        typeof value.reconciliation.completedAt === "string")) &&
    ["not-requested", "requested", "reviewed"].includes(String(value.platformReview)) &&
    typeof value.inviteResends === "number" &&
    isRecord(value.inviteTokens) &&
    Object.values(value.inviteTokens).every((token) => typeof token === "string") &&
    Array.isArray(value.audit) &&
    value.audit.every(auditIsValid)
  );
}

function readStorage(): TenantMigration[] {
  if (typeof window === "undefined") return EMPTY_MIGRATIONS;
  try {
    const raw = window.localStorage.getItem(TENANT_MIGRATIONS_STORAGE_KEY);
    if (!raw) return EMPTY_MIGRATIONS;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isTenantMigration) : EMPTY_MIGRATIONS;
  } catch {
    return EMPTY_MIGRATIONS;
  }
}

function getSnapshot(): TenantMigration[] {
  if (typeof window === "undefined") return EMPTY_MIGRATIONS;
  if (snapshot === null) snapshot = readStorage();
  return snapshot;
}

function notify(next: TenantMigration[]): void {
  snapshot = next;
  listeners.forEach((listener) => listener());
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(TENANT_MIGRATIONS_EVENT));
  }
}

function handleStorage(event: StorageEvent): void {
  if (event.key === TENANT_MIGRATIONS_STORAGE_KEY || event.key === null) {
    notify(readStorage());
  }
}

export function subscribeTenantMigrations(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined" && !storageListenerAttached) {
    window.addEventListener("storage", handleStorage);
    storageListenerAttached = true;
  }
  return () => listeners.delete(listener);
}

export function useTenantMigrations(): TenantMigration[] {
  return useSyncExternalStore(
    subscribeTenantMigrations,
    getSnapshot,
    () => EMPTY_MIGRATIONS,
  );
}

export function readTenantMigrations(): TenantMigration[] {
  return getSnapshot();
}

function commit(next: TenantMigration[]): TenantMigration[] {
  if (typeof window === "undefined") {
    throw new Error("Migration projects can only be changed in the browser.");
  }
  window.localStorage.setItem(TENANT_MIGRATIONS_STORAGE_KEY, JSON.stringify(next));
  notify(next);
  return next;
}

export function createTenantMigration(input: {
  tenantId: string;
  tenantName: string;
  name: string;
  sourceProvider: string;
  createdBy: string;
}): TenantMigration {
  const now = new Date().toISOString();
  const id = `mig-${Date.now().toString(36)}-${(++migrationSequence).toString(36)}`;
  const project: TenantMigration = {
    ...input,
    id,
    status: "draft",
    step: 0,
    createdAt: now,
    updatedAt: now,
    sourceFileName: "",
    sourceHeaders: [],
    sourceRows: [],
    fieldMapping: {},
    scope: {
      traderProfiles: true,
      accountSnapshots: true,
      tradingSummary: true,
      kycStatus: false,
    },
    rows: [],
    dryRun: null,
    progressPct: 0,
    progressMessage: "",
    reconciliation: null,
    platformReview: "not-requested",
    inviteResends: 0,
    inviteTokens: {},
    audit: [
      {
        id: `${id}-created`,
        at: now,
        actor: input.createdBy,
        action: "Migration draft created",
        detail: `${input.name} · source: ${input.sourceProvider}`,
      },
    ],
  };
  commit([project, ...readTenantMigrations()]);
  return project;
}

export function updateTenantMigration(
  migrationId: string,
  updater: (current: TenantMigration) => TenantMigration,
): TenantMigration | undefined {
  const current = readTenantMigrations();
  let updated: TenantMigration | undefined;
  const next = current.map((project) => {
    if (project.id !== migrationId) return project;
    updated = {
      ...updater(project),
      updatedAt: new Date().toISOString(),
    };
    return updated;
  });
  if (!updated) return undefined;
  commit(next);
  return updated;
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

const phaseValue = (value: string): MigratedTraderProfile["challengePhase"] => {
  const normalized = value.trim().toLowerCase().replace(/_/g, "-");
  if (normalized === "phase-1" || normalized === "phase-2" || normalized === "funded") {
    return normalized;
  }
  return "none";
};

export function listMigratedTraderProfiles(tenantId: string): MigratedTraderProfile[] {
  const projects = readTenantMigrations().filter(
    (project) => project.tenantId === tenantId && project.status === "completed" && project.scope.traderProfiles,
  );
  const profiles: MigratedTraderProfile[] = [];

  for (const project of projects) {
    const grouped = new Map<string, MigrationRow[]>();
    for (const row of project.rows) {
      if (row.action === "skip" || !row.email.trim() || !row.fullName.trim()) continue;
      const emailKey = row.email.trim().toLowerCase();
      const emailRows = grouped.get(emailKey) ?? [];
      emailRows.push(row);
      grouped.set(emailKey, emailRows);
    }

    for (const [emailKey, rows] of grouped) {
      const primary = rows[0];
      const userKey = `${project.id}:${emailKey}`;
      const claimed = project.audit.some(
        (entry) => entry.action === "Trader invitation claimed" && entry.detail === emailKey,
      );
      const claimedEntry = claimed
        ? project.audit.find(
            (entry) => entry.action === "Trader invitation claimed" && entry.detail === emailKey,
          )
        : undefined;
      const linkedToExisting = rows.some((row) => row.action === "link" || row.action === "upsert");
      const accounts = project.scope.accountSnapshots
        ? rows
            .filter((row) => row.accountId.trim())
            .map((row): LegacyAccountSnapshot => ({
              externalId: row.accountId.trim(),
              label: row.accountId.trim(),
              platform: row.accountPlatform.trim() || "Unspecified",
              phase: row.challengePhase.trim() || "Unknown",
              status: row.accountStatus.trim() || "Historical snapshot",
              balance: row.balance,
              equity: row.equity,
              currency: row.currency.trim() || "USD",
              leverage: row.leverage.trim() || "—",
              closedTrades: project.scope.tradingSummary ? row.closedTrades : null,
              totalPnl: project.scope.tradingSummary ? row.totalPnl : null,
              winRate: project.scope.tradingSummary ? row.winRate : null,
              asOf: project.reconciliation?.completedAt ?? project.createdAt,
            }))
        : [];
      profiles.push({
        id: linkedToExisting && primary.targetUserId
          ? primary.targetUserId
          : `migrated-${stableHash(userKey)}`,
        migrationId: project.id,
        tenantId: project.tenantId,
        sourceProvider: project.sourceProvider,
        externalUserId: primary.externalUserId.trim(),
        fullName: primary.fullName.trim(),
        email: primary.email.trim(),
        country: primary.country.trim() || "Not provided",
        joinedAt: primary.joinedAt.trim() || project.createdAt,
        // Claim is an acknowledgement only in the demo; it does not create
        // authenticated credentials or activate a trading account.
        status: "invited",
        linkedToExisting,
        legacyKycStatus: project.scope.kycStatus
          ? primary.kycStatus.trim() || "Not provided"
          : "Not imported",
        challengePhase: phaseValue(primary.challengePhase),
        inviteToken: project.inviteTokens[emailKey] ?? "",
        inviteStatus: claimed ? "claimed" : "pending",
        claimedAt: claimedEntry?.at,
        legacyAccounts: accounts,
      });
    }
  }
  return profiles;
}

export function claimMigratedTraderInvite(
  inviteToken: string,
): { status: "claimed" | "already-claimed"; profile: MigratedTraderProfile } | undefined {
  if (!inviteToken) return undefined;
  for (const profile of listMigratedTraderProfilesForAllTenants()) {
    if (!profile.inviteToken || profile.inviteToken !== inviteToken) continue;
    if (profile.inviteStatus === "claimed") {
      return { status: "already-claimed", profile };
    }
    updateTenantMigration(profile.migrationId, (project) => {
      const at = new Date().toISOString();
      return {
        ...project,
        audit: [
          ...project.audit,
          {
            id: `${project.id}-claim-${Date.now().toString(36)}`,
            at,
            actor: profile.email,
            action: "Trader invitation claimed",
            detail: profile.email.toLowerCase(),
          },
        ],
      };
    });
    const claimedProfile = listMigratedTraderProfiles(profile.tenantId).find(
      (candidate) => candidate.id === profile.id,
    );
    if (claimedProfile) return { status: "claimed", profile: claimedProfile };
  }
  return undefined;
}

export function findMigratedTraderInvite(inviteToken: string): MigratedTraderProfile | undefined {
  if (!inviteToken) return undefined;
  return listMigratedTraderProfilesForAllTenants().find(
    (profile) => profile.inviteToken !== "" && profile.inviteToken === inviteToken,
  );
}

function listMigratedTraderProfilesForAllTenants(): MigratedTraderProfile[] {
  const tenantIds = new Set(
    readTenantMigrations()
      .filter((project) => project.status === "completed")
      .map((project) => project.tenantId),
  );
  return [...tenantIds].flatMap((tenantId) => listMigratedTraderProfiles(tenantId));
}

export function resetTenantMigrations(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TENANT_MIGRATIONS_STORAGE_KEY);
  } catch {
    // Reset remains best-effort in private browsing and restricted environments.
  }
  notify(EMPTY_MIGRATIONS);
}
