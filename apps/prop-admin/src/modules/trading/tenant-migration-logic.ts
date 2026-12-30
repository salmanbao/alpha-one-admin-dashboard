/**
 * Pure Prop-Firm Tenant Migration Intelligence Engine
 *
 * Zero React, DOM, or store imports so unit tests run cleanly under `bun test`.
 * Covers:
 * - Plan SKU & Broker Server Crosswalk extraction, auto-matching & coverage
 * - Prop-firm Financial Integrity & Compliance Anomaly detection (pre-breached
 *   accounts, DD math mismatches, negative balances/equity, funded KYC/tax/contract
 *   gaps, affiliate IB attribution rollups, unmapped/degraded infrastructure)
 * - Validation table multi-filtering & search
 * - Dual-control (Maker/Checker) cutover & rollback typed confirmation governance
 * - Reconciliation certificate & crosswalk audit CSV builders
 */

import type { MigrationRow } from "@pfaas/platform-core";

export const DUAL_CONTROL_BALANCE_THRESHOLD_USD = 500_000;

export interface TargetPlanOption {
  id: string;
  name: string;
  type: string;
  drawdownModel: string;
  profitSplitPct: number;
  sizes: number[];
}

export interface TargetServerOption {
  id: string;
  name: string;
  platform: string;
  region: string;
  status: "online" | "degraded" | "offline";
}

export interface CrosswalkSourceItem {
  sourceValue: string;
  rowCount: number;
  platforms: string[];
  samplePhases: string[];
}

export interface CrosswalkCoverage {
  totalSkus: number;
  mappedSkus: number;
  unmappedSkus: string[];
  totalServers: number;
  mappedServers: number;
  unmappedServers: string[];
  degradedTargetServers: string[];
  coveragePct: number;
}

export type MigrationAnomalyCode =
  | "pre_breached_account"
  | "dd_math_mismatch"
  | "negative_balance_or_equity"
  | "funded_missing_kyc"
  | "funded_missing_contract"
  | "funded_missing_tax_form"
  | "unmapped_plan_sku"
  | "unmapped_broker_server"
  | "degraded_target_server";

export interface MigrationAnomaly {
  id: string;
  rowId: string;
  sourceRow: number;
  email: string;
  accountId: string;
  code: MigrationAnomalyCode;
  severity: "critical" | "warning";
  label: string;
  detail: string;
}

export interface IbBreakdownEntry {
  code: string;
  count: number;
  totalBalanceUsd: number;
}

export interface CohortFinancialSummary {
  activeRows: number;
  skippedRows: number;
  fundedAccounts: number;
  evalAccounts: number;
  fundedCapitalUsd: number;
  evalCapitalUsd: number;
  totalMigratedBalanceUsd: number;
  totalMigratedEquityUsd: number;
  historicalPayoutsUsd: number;
  uniqueIbCodes: number;
  ibAttributedRows: number;
  ibBreakdown: IbBreakdownEntry[];
  anomalies: MigrationAnomaly[];
  criticalAnomalyCount: number;
  warningAnomalyCount: number;
  unacknowledgedCriticalCount: number;
}

export type ValidationRowFilter =
  | "all"
  | "blocking"
  | "anomalies"
  | "sanctioned"
  | "upsert"
  | "skipped";

export interface CutoverGovernanceInput {
  fundedAccounts: number;
  totalMigratedBalanceUsd: number;
  eligibleRowCount: number;
  currentOperatorName: string;
  secondApproverName: string;
  changeTicketRef: string;
  typedConfirmation: string;
  acks: {
    freeze: boolean;
    credentials: boolean;
    livePositions: boolean;
  };
  unacknowledgedCriticalAnomalies: number;
}

export interface CutoverGovernanceResult {
  requiresDualControl: boolean;
  expectedConfirmationPhrase: string;
  confirmationMatches: boolean;
  secondApproverValid: boolean;
  canExecute: boolean;
  reasons: string[];
}

export function extractCrosswalkSources(
  rows: readonly MigrationRow[],
): { skus: CrosswalkSourceItem[]; servers: CrosswalkSourceItem[] } {
  const skuMap = new Map<
    string,
    { rowCount: number; platforms: Set<string>; phases: Set<string> }
  >();
  const serverMap = new Map<
    string,
    { rowCount: number; platforms: Set<string>; phases: Set<string> }
  >();

  for (const row of rows) {
    if (row.action === "skip") continue;

    const sku = row.challengePlanId?.trim();
    if (sku) {
      const entry = skuMap.get(sku) ?? {
        rowCount: 0,
        platforms: new Set<string>(),
        phases: new Set<string>(),
      };
      entry.rowCount += 1;
      if (row.accountPlatform?.trim()) entry.platforms.add(row.accountPlatform.trim());
      if (row.challengePhase?.trim()) entry.phases.add(row.challengePhase.trim());
      skuMap.set(sku, entry);
    }

    const server = row.brokerServer?.trim();
    if (server) {
      const entry = serverMap.get(server) ?? {
        rowCount: 0,
        platforms: new Set<string>(),
        phases: new Set<string>(),
      };
      entry.rowCount += 1;
      if (row.accountPlatform?.trim()) entry.platforms.add(row.accountPlatform.trim());
      if (row.challengePhase?.trim()) entry.phases.add(row.challengePhase.trim());
      serverMap.set(server, entry);
    }
  }

  const toItems = (
    map: Map<string, { rowCount: number; platforms: Set<string>; phases: Set<string> }>,
  ): CrosswalkSourceItem[] =>
    [...map.entries()]
      .map(([sourceValue, meta]) => ({
        sourceValue,
        rowCount: meta.rowCount,
        platforms: [...meta.platforms].sort(),
        samplePhases: [...meta.phases].sort(),
      }))
      .sort((a, b) => b.rowCount - a.rowCount || a.sourceValue.localeCompare(b.sourceValue));

  return {
    skus: toItems(skuMap),
    servers: toItems(serverMap),
  };
}

function parseSkuHints(sku: string): { sizeUsd: number | null; typeHint: string | null } {
  const upper = sku.toUpperCase();
  let sizeUsd: number | null = null;
  const sizeMatch = upper.match(/(\d+(?:\.\d+)?)\s*K/);
  if (sizeMatch) {
    const parsed = Number(sizeMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      sizeUsd = Math.round(parsed * 1000);
    }
  }

  let typeHint: string | null = null;
  if (upper.includes("3STEP") || upper.includes("3-STEP")) typeHint = "3-step";
  else if (upper.includes("2STEP") || upper.includes("2-STEP")) typeHint = "2-step";
  else if (upper.includes("1STEP") || upper.includes("1-STEP") || upper.includes("EXPRESS")) {
    typeHint = "1-step";
  } else if (upper.includes("INSTANT")) typeHint = "instant";

  return { sizeUsd, typeHint };
}

export function suggestPlanCrosswalk(
  skus: readonly CrosswalkSourceItem[],
  targets: readonly TargetPlanOption[],
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!targets.length) return result;

  for (const sku of skus) {
    const { sizeUsd, typeHint } = parseSkuHints(sku.sourceValue);
    const exactBoth =
      typeHint && sizeUsd
        ? targets.find(
            (t) =>
              t.type.toLowerCase() === typeHint &&
              t.sizes.some((s) => s === sizeUsd),
          )
        : undefined;
    const matchType = typeHint
      ? targets.find((t) => t.type.toLowerCase() === typeHint)
      : undefined;
    const matchSize = sizeUsd
      ? targets.find((t) => t.sizes.some((s) => s === sizeUsd))
      : undefined;

    const chosen = exactBoth ?? matchType ?? matchSize ?? targets[0];
    result[sku.sourceValue] = chosen.id;
  }

  return result;
}

function normalizePlatformKey(raw: string): string {
  const clean = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (clean.includes("mt5") || clean.includes("metatrader5")) return "mt5";
  if (clean.includes("mt4") || clean.includes("metatrader4")) return "mt4";
  if (clean.includes("ctrader") || clean.includes("spotware")) return "ctrader";
  if (clean.includes("tradelocker") || clean === "tl") return "tradelocker";
  if (clean.includes("dxtrade") || clean === "dx") return "dxtrade";
  if (clean.includes("matchtrader") || clean.includes("match")) return "matchtrader";
  return clean;
}

export function suggestServerCrosswalk(
  servers: readonly CrosswalkSourceItem[],
  targets: readonly TargetServerOption[],
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!targets.length) return result;

  for (const server of servers) {
    const platformKeys = new Set(
      [...server.platforms, server.sourceValue].map(normalizePlatformKey).filter(Boolean),
    );
    const matchingPlatform = targets.filter((t) => {
      const targetKey = normalizePlatformKey(t.platform);
      const targetNameKey = normalizePlatformKey(t.name);
      return (
        (targetKey && platformKeys.has(targetKey)) ||
        [...platformKeys].some((k) => k.length >= 2 && targetNameKey.includes(k))
      );
    });

    const onlineMatch = matchingPlatform.find((t) => t.status === "online");
    const anyOnline = targets.find((t) => t.status === "online");
    const chosen = onlineMatch ?? matchingPlatform[0] ?? anyOnline ?? targets[0];
    result[server.sourceValue] = chosen.id;
  }

  return result;
}

export function evaluateCrosswalkCoverage(
  skus: readonly CrosswalkSourceItem[],
  servers: readonly CrosswalkSourceItem[],
  planMap: Record<string, string>,
  serverMap: Record<string, string>,
  targetServers: readonly TargetServerOption[],
): CrosswalkCoverage {
  const serverById = new Map(targetServers.map((s) => [s.id, s]));

  const unmappedSkus = skus
    .filter((item) => !planMap[item.sourceValue])
    .map((item) => item.sourceValue);
  const mappedSkus = skus.length - unmappedSkus.length;

  const unmappedServers = servers
    .filter((item) => !serverMap[item.sourceValue] || !serverById.has(serverMap[item.sourceValue]))
    .map((item) => item.sourceValue);
  const mappedServers = servers.length - unmappedServers.length;

  const degradedSet = new Set<string>();
  for (const item of servers) {
    const targetId = serverMap[item.sourceValue];
    const target = targetId ? serverById.get(targetId) : undefined;
    if (target && target.status !== "online") {
      degradedSet.add(`${target.name} (${target.status})`);
    }
  }

  const totalItems = skus.length + servers.length;
  const mappedItems = mappedSkus + mappedServers;
  const coveragePct = totalItems === 0 ? 100 : Math.round((mappedItems / totalItems) * 100);

  return {
    totalSkus: skus.length,
    mappedSkus,
    unmappedSkus,
    totalServers: servers.length,
    mappedServers,
    unmappedServers,
    degradedTargetServers: [...degradedSet].sort(),
    coveragePct,
  };
}

function isFundedPhase(phase: string): boolean {
  return phase.trim().toLowerCase().includes("funded");
}

function isClosedOrBreachedStatus(status: string): boolean {
  const s = status.trim().toLowerCase();
  return s.includes("breach") || s.includes("closed") || s.includes("archived") || s.includes("fail");
}

export function analyzeMigrationCohort(
  rows: readonly MigrationRow[],
  opts: {
    planMap: Record<string, string>;
    serverMap: Record<string, string>;
    targetServers: readonly TargetServerOption[];
    acknowledgedAnomalyIds: ReadonlySet<string>;
  },
): CohortFinancialSummary {
  const serverById = new Map(opts.targetServers.map((s) => [s.id, s]));
  const ibMap = new Map<string, { count: number; totalBalanceUsd: number }>();
  const anomalies: MigrationAnomaly[] = [];

  let activeRows = 0;
  let skippedRows = 0;
  let fundedAccounts = 0;
  let evalAccounts = 0;
  let fundedCapitalUsd = 0;
  let evalCapitalUsd = 0;
  let totalMigratedBalanceUsd = 0;
  let totalMigratedEquityUsd = 0;
  let historicalPayoutsUsd = 0;
  let ibAttributedRows = 0;

  const pushAnomaly = (
    row: MigrationRow,
    code: MigrationAnomalyCode,
    severity: "critical" | "warning",
    label: string,
    detail: string,
  ) => {
    anomalies.push({
      id: `${row.id}:${code}`,
      rowId: row.id,
      sourceRow: row.sourceRow,
      email: row.email,
      accountId: row.accountId || "—",
      code,
      severity,
      label,
      detail,
    });
  };

  for (const row of rows) {
    if (row.action === "skip") {
      skippedRows += 1;
      continue;
    }

    activeRows += 1;
    const balance = row.balance != null && Number.isFinite(row.balance) ? row.balance : 0;
    const equity = row.equity != null && Number.isFinite(row.equity) ? row.equity : 0;
    const payouts =
      row.totalPayoutsUsd != null && Number.isFinite(row.totalPayoutsUsd)
        ? row.totalPayoutsUsd
        : 0;
    const funded = isFundedPhase(row.challengePhase ?? "");

    totalMigratedBalanceUsd += balance;
    totalMigratedEquityUsd += equity;
    historicalPayoutsUsd += payouts;

    if (funded) {
      fundedAccounts += 1;
      fundedCapitalUsd += balance;
    } else {
      evalAccounts += 1;
      evalCapitalUsd += balance;
    }

    const ibCode = row.affiliateIbCode?.trim();
    if (ibCode) {
      ibAttributedRows += 1;
      const entry = ibMap.get(ibCode) ?? { count: 0, totalBalanceUsd: 0 };
      entry.count += 1;
      entry.totalBalanceUsd += balance;
      ibMap.set(ibCode, entry);
    }

    // Financial integrity checks
    if ((row.balance != null && row.balance < 0) || (row.equity != null && row.equity < 0)) {
      pushAnomaly(
        row,
        "negative_balance_or_equity",
        "critical",
        "Negative balance/equity",
        `Row #${row.sourceRow} (${row.accountId || row.email}) reports negative balance ($${balance.toLocaleString()}) or equity ($${equity.toLocaleString()}).`,
      );
    }

    if (!isClosedOrBreachedStatus(row.accountStatus ?? "")) {
      const equityExhausted = row.equity != null && row.equity <= 0;
      const maxDdExhausted = row.maxDdRemaining != null && row.maxDdRemaining <= 0;
      const dailyDdExhausted = row.dailyDdRemaining != null && row.dailyDdRemaining <= 0;
      if (equityExhausted || maxDdExhausted || dailyDdExhausted) {
        const trigger = equityExhausted
          ? `equity=$${equity.toLocaleString()}`
          : maxDdExhausted
          ? `max DD remaining=$${row.maxDdRemaining}`
          : `daily DD remaining=$${row.dailyDdRemaining}`;
        pushAnomaly(
          row,
          "pre_breached_account",
          "critical",
          "Pre-breached active account",
          `Row #${row.sourceRow} (${row.accountId || row.email}) is marked "${row.accountStatus || "active"}" but has ${trigger}.`,
        );
      }
    }

    if (
      row.dailyDdRemaining != null &&
      row.maxDdRemaining != null &&
      row.dailyDdRemaining > row.maxDdRemaining
    ) {
      pushAnomaly(
        row,
        "dd_math_mismatch",
        "critical",
        "Drawdown math mismatch",
        `Daily DD remaining ($${row.dailyDdRemaining.toLocaleString()}) exceeds Max DD remaining ($${row.maxDdRemaining.toLocaleString()}) on ${row.accountId || row.email}.`,
      );
    }

    // Funded compliance gates
    if (funded) {
      if ((row.kycStatus ?? "").trim().toLowerCase() !== "approved") {
        pushAnomaly(
          row,
          "funded_missing_kyc",
          "critical",
          "Funded account missing KYC",
          `Funded account ${row.accountId || row.email} has KYC status "${row.kycStatus || "empty"}" (must be approved before payout).`,
        );
      }

      const contractVal = (row.fundedContractSigned ?? "").trim();
      if (!/^signed|yes|true$/i.test(contractVal)) {
        pushAnomaly(
          row,
          "funded_missing_contract",
          "warning",
          "Funded contract unsigned",
          `Funded account ${row.accountId || row.email} has contract status "${contractVal || "missing"}".`,
        );
      }

      const taxVal = (row.taxFormStatus ?? "").trim();
      if (!taxVal || /pending|not|missing/i.test(taxVal)) {
        pushAnomaly(
          row,
          "funded_missing_tax_form",
          "warning",
          "Funded tax form incomplete",
          `Funded account ${row.accountId || row.email} has W-8/W-9 tax status "${taxVal || "missing"}".`,
        );
      }
    }

    // Crosswalk checks
    const sku = row.challengePlanId?.trim();
    if (sku && !opts.planMap[sku]) {
      pushAnomaly(
        row,
        "unmapped_plan_sku",
        "warning",
        "Unmapped plan SKU",
        `Legacy SKU "${sku}" is not mapped to a target PFaaS challenge template in Step 3.`,
      );
    }

    const server = row.brokerServer?.trim();
    if (server) {
      const targetId = opts.serverMap[server];
      const target = targetId ? serverById.get(targetId) : undefined;
      if (!target) {
        pushAnomaly(
          row,
          "unmapped_broker_server",
          "warning",
          "Unmapped broker server",
          `Legacy server "${server}" is not mapped to an active bridge server in Step 3.`,
        );
      } else if (target.status !== "online") {
        pushAnomaly(
          row,
          "degraded_target_server",
          "warning",
          "Target server degraded/offline",
          `Mapped bridge server "${target.name}" is currently ${target.status}.`,
        );
      }
    }
  }

  const criticalAnomalyCount = anomalies.filter((a) => a.severity === "critical").length;
  const warningAnomalyCount = anomalies.filter((a) => a.severity === "warning").length;
  const unacknowledgedCriticalCount = anomalies.filter(
    (a) => a.severity === "critical" && !opts.acknowledgedAnomalyIds.has(a.id),
  ).length;

  const ibBreakdown = [...ibMap.entries()]
    .map(([code, data]) => ({ code, count: data.count, totalBalanceUsd: data.totalBalanceUsd }))
    .sort((a, b) => b.count - a.count || b.totalBalanceUsd - a.totalBalanceUsd);

  return {
    activeRows,
    skippedRows,
    fundedAccounts,
    evalAccounts,
    fundedCapitalUsd,
    evalCapitalUsd,
    totalMigratedBalanceUsd,
    totalMigratedEquityUsd,
    historicalPayoutsUsd,
    uniqueIbCodes: ibBreakdown.length,
    ibAttributedRows,
    ibBreakdown,
    anomalies,
    criticalAnomalyCount,
    warningAnomalyCount,
    unacknowledgedCriticalCount,
  };
}

export function filterMigrationValidationRows(
  rows: readonly MigrationRow[],
  opts: {
    filter: ValidationRowFilter;
    query: string;
    unresolvedFn: (row: MigrationRow, all: readonly MigrationRow[]) => string[];
    anomalyRowIds: ReadonlySet<string>;
  },
): MigrationRow[] {
  const q = opts.query.trim().toLowerCase();

  return rows.filter((row) => {
    if (opts.filter === "blocking") {
      if (row.action === "skip") return false;
      if (opts.unresolvedFn(row, rows).length === 0) return false;
    } else if (opts.filter === "anomalies") {
      if (!opts.anomalyRowIds.has(row.id)) return false;
    } else if (opts.filter === "sanctioned") {
      if (!row.sanctionFlag) return false;
    } else if (opts.filter === "upsert") {
      if (row.action !== "upsert" && row.action !== "link") return false;
    } else if (opts.filter === "skipped") {
      if (row.action !== "skip") return false;
    }

    if (!q) return true;
    const hay = [
      row.fullName,
      row.email,
      row.accountId,
      row.externalUserId,
      row.challengePlanId ?? "",
      row.brokerServer ?? "",
      row.affiliateIbCode ?? "",
      row.country,
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

export function evaluateCutoverGovernance(
  input: CutoverGovernanceInput,
): CutoverGovernanceResult {
  const requiresDualControl =
    input.fundedAccounts > 0 ||
    input.totalMigratedBalanceUsd >= DUAL_CONTROL_BALANCE_THRESHOLD_USD;
  const expectedConfirmationPhrase = `CUTOVER ${Math.max(1, input.eligibleRowCount)}`;
  const confirmationMatches =
    !requiresDualControl ||
    input.typedConfirmation.trim().toUpperCase() === expectedConfirmationPhrase;

  const approverTrim = input.secondApproverName.trim();
  const operatorTrim = input.currentOperatorName.trim();
  const secondApproverValid =
    !requiresDualControl ||
    (approverTrim.length >= 3 &&
      approverTrim.toLowerCase() !== operatorTrim.toLowerCase());

  const reasons: string[] = [];
  if (!input.acks.freeze) reasons.push("Confirm source provider freeze.");
  if (!input.acks.credentials) reasons.push("Confirm no passwords/credentials are imported.");
  if (!input.acks.livePositions) reasons.push("Confirm open positions are excluded.");
  if (input.unacknowledgedCriticalAnomalies > 0) {
    reasons.push(
      `Acknowledge ${input.unacknowledgedCriticalAnomalies} critical financial/compliance anomaly item(s) in Step 4.`,
    );
  }
  if (requiresDualControl) {
    if (!secondApproverValid) {
      reasons.push(
        "Dual-control required: enter a distinct second approver / risk officer name (min 3 characters).",
      );
    }
    if (!confirmationMatches) {
      reasons.push(`Type "${expectedConfirmationPhrase}" to confirm live cutover.`);
    }
  }

  return {
    requiresDualControl,
    expectedConfirmationPhrase,
    confirmationMatches,
    secondApproverValid,
    canExecute: reasons.length === 0,
    reasons,
  };
}

export function isRollbackPhraseValid(input: string): boolean {
  return input.trim().toUpperCase() === "ROLLBACK";
}

export function buildReconciliationCertificate(input: {
  projectId: string;
  projectName: string;
  tenantId: string;
  tenantName: string;
  sourceProvider: string;
  idempotencyHash: string;
  completedAt: string;
  operatorName: string;
  secondApproverName?: string;
  changeTicketRef?: string;
  summary: CohortFinancialSummary;
  coverage: CrosswalkCoverage;
  planMap: Record<string, string>;
  serverMap: Record<string, string>;
  reconciliation: {
    sourceUsers: number;
    importedUsers: number;
    linkedUsers: number;
    accountSnapshots: number;
    skippedRows: number;
    unmatchedRows: number;
  };
  inviteStats: {
    total: number;
    claimed: number;
    pending: number;
    claimRatePct: number;
  };
}): Record<string, unknown> {
  return {
    certificateVersion: "1.0",
    generatedAt: new Date().toISOString(),
    migration: {
      id: input.projectId,
      name: input.projectName,
      tenantId: input.tenantId,
      tenantName: input.tenantName,
      sourceProvider: input.sourceProvider,
      idempotencyHash: input.idempotencyHash,
      completedAt: input.completedAt,
    },
    governance: {
      operatorName: input.operatorName,
      secondApproverName: input.secondApproverName?.trim() || null,
      changeTicketRef: input.changeTicketRef?.trim() || null,
      criticalAnomaliesDetected: input.summary.criticalAnomalyCount,
      warningAnomaliesDetected: input.summary.warningAnomalyCount,
      unacknowledgedCriticalAtExport: input.summary.unacknowledgedCriticalCount,
    },
    counts: input.reconciliation,
    financialParity: {
      fundedAccounts: input.summary.fundedAccounts,
      evalAccounts: input.summary.evalAccounts,
      fundedCapitalUsd: input.summary.fundedCapitalUsd,
      evalCapitalUsd: input.summary.evalCapitalUsd,
      totalMigratedBalanceUsd: input.summary.totalMigratedBalanceUsd,
      totalMigratedEquityUsd: input.summary.totalMigratedEquityUsd,
      historicalPayoutsUsd: input.summary.historicalPayoutsUsd,
      uniqueIbCodes: input.summary.uniqueIbCodes,
      ibAttributedRows: input.summary.ibAttributedRows,
      ibBreakdown: input.summary.ibBreakdown,
    },
    infrastructureCrosswalk: {
      coveragePct: input.coverage.coveragePct,
      mappedSkus: input.coverage.mappedSkus,
      totalSkus: input.coverage.totalSkus,
      mappedServers: input.coverage.mappedServers,
      totalServers: input.coverage.totalServers,
      degradedTargetServers: input.coverage.degradedTargetServers,
      planCrosswalk: input.planMap,
      serverCrosswalk: input.serverMap,
    },
    inviteFunnel: input.inviteStats,
  };
}

export function buildCrosswalkAuditCsvRows(
  skus: readonly CrosswalkSourceItem[],
  servers: readonly CrosswalkSourceItem[],
  planMap: Record<string, string>,
  serverMap: Record<string, string>,
  targetPlans: readonly TargetPlanOption[],
  targetServers: readonly TargetServerOption[],
): Record<string, string | number>[] {
  const planById = new Map(targetPlans.map((p) => [p.id, p]));
  const serverById = new Map(targetServers.map((s) => [s.id, s]));

  const rows: Record<string, string | number>[] = [];

  for (const sku of skus) {
    const targetId = planMap[sku.sourceValue] ?? "";
    const target = targetId ? planById.get(targetId) : undefined;
    rows.push({
      type: "plan_sku",
      source_value: sku.sourceValue,
      row_count: sku.rowCount,
      platforms: sku.platforms.join("; "),
      target_id: targetId || "UNMAPPED",
      target_name: target?.name ?? "UNMAPPED",
      target_status: target ? `${target.type} / ${target.drawdownModel} / ${target.profitSplitPct}% split` : "missing",
    });
  }

  for (const server of servers) {
    const targetId = serverMap[server.sourceValue] ?? "";
    const target = targetId ? serverById.get(targetId) : undefined;
    rows.push({
      type: "broker_server",
      source_value: server.sourceValue,
      row_count: server.rowCount,
      platforms: server.platforms.join("; "),
      target_id: targetId || "UNMAPPED",
      target_name: target?.name ?? "UNMAPPED",
      target_status: target ? `${target.status} / ${target.region}` : "missing",
    });
  }

  return rows;
}
