"use client";

/**
 * Persistent Operational Store for the Bulk Account Operations Studio
 * (`pfaas:demo:bulk-account-ops`).
 *
 * Dispatches real per-account mutations through `account-interventions-store`
 * (which syncs `account-state-store` and emits typed `@pfaas/lifecycle` events)
 * and `trading-credentials-store` (`bulkRotateVaultPasswords`), persists
 * per-account outcomes, and supports 1-click rollback on reversible runs.
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { applyAccountIntervention } from "@/lib/account-interventions-store";
import { bulkRotateVaultPasswords } from "@/modules/trading/trading-credentials-store";
import {
  getBulkOperationDef,
  type BulkCandidateAccount,
  type BulkDryRunSummary,
  type BulkOperationId,
  type BulkOperationParams,
  type BulkOperationRunRecord,
  type BulkRunItemOutcome,
} from "@/modules/trading/bulk-account-ops-logic";

const SLOT = "bulk-account-ops";

const itemOutcomeSchema = z.object({
  accountId: z.string(),
  login: z.string(),
  traderName: z.string(),
  outcome: z.enum(["succeeded", "skipped", "failed"]),
  detail: z.string(),
});

const runRecordSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  opId: z.enum([
    "block",
    "unblock",
    "close_only",
    "extend_days",
    "balance_adjust",
    "group_swap",
    "leverage_swap",
    "dd_reset",
    "reset",
    "rotate_passwords",
    "sync_bridge",
  ]),
  opLabel: z.string(),
  executedAt: z.string(),
  actor: z.string(),
  reason: z.string(),
  schedule: z.enum(["immediate", "maintenance_window"]),
  notifyTraders: z.boolean(),
  reversible: z.boolean(),
  rolledBackAt: z.string().nullable(),
  totalTargeted: z.number(),
  succeededCount: z.number(),
  skippedCount: z.number(),
  failedCount: z.number(),
  status: z.enum(["completed", "partial", "scheduled", "rolled_back"]),
  paramsSnapshot: z.object({
    extendDays: z.number().optional(),
    balanceDeltaUsd: z.number().optional(),
    targetServerGroup: z.string().optional(),
    targetLeverage: z.number().optional(),
    closeOnlyTarget: z.boolean().optional(),
  }),
  items: z.array(itemOutcomeSchema),
});

const storeSchema = z.record(z.string(), z.array(runRecordSchema));

type StoreShape = Record<string, BulkOperationRunRecord[]>;

const listeners = new Set<() => void>();
let version = 0;

let state: StoreShape = loadDemoState(SLOT, storeSchema, {}) as StoreShape;

function commit(next: StoreShape): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

export function getBulkOperationRuns(tenantId: string): BulkOperationRunRecord[] {
  return state[tenantId] ?? [];
}

export function useBulkAccountOpsVersion(): number {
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

export function executeBulkAccountOperation(input: {
  tenantId: string;
  opId: BulkOperationId;
  dryRun: BulkDryRunSummary;
  candidatesById: Record<string, BulkCandidateAccount | undefined>;
  params: BulkOperationParams;
  actor: string;
}): BulkOperationRunRecord {
  const def = getBulkOperationDef(input.opId);
  const now = new Date().toISOString();
  const runId = `BULK-${Date.now().toString(36).toUpperCase()}`;

  const items: BulkRunItemOutcome[] = [];
  let succeededCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  if (input.params.schedule === "maintenance_window") {
    for (const v of input.dryRun.verdicts) {
      if (v.eligibility === "skipped") {
        skippedCount += 1;
        items.push({
          accountId: v.accountId,
          login: v.login,
          traderName: v.traderName,
          outcome: "skipped",
          detail: v.note,
        });
      } else {
        succeededCount += 1;
        items.push({
          accountId: v.accountId,
          login: v.login,
          traderName: v.traderName,
          outcome: "succeeded",
          detail: "Scheduled for next maintenance window.",
        });
      }
    }
  } else if (input.opId === "rotate_passwords") {
    const eligible = input.dryRun.verdicts.filter(
      (v) => v.eligibility !== "skipped",
    );
    for (const v of input.dryRun.verdicts) {
      if (v.eligibility === "skipped") {
        skippedCount += 1;
        items.push({
          accountId: v.accountId,
          login: v.login,
          traderName: v.traderName,
          outcome: "skipped",
          detail: v.note,
        });
      }
    }
    if (eligible.length > 0) {
      bulkRotateVaultPasswords({
        tenantId: input.tenantId,
        actor: input.actor,
        reason: input.params.reason.trim(),
        revokeActiveSessions: input.params.revokeSessionsOnRotate,
        dispatchChannel: input.params.notifyTraders ? "one-time-link" : null,
        items: eligible.map((v) => ({
          accountId: v.accountId,
          login: v.login,
          activeSessionIds: [],
        })),
      });
      for (const v of eligible) {
        succeededCount += 1;
        items.push({
          accountId: v.accountId,
          login: v.login,
          traderName: v.traderName,
          outcome: "succeeded",
          detail: input.params.notifyTraders
            ? "Rotated master password & generated 15m OTL."
            : "Rotated master password silently.",
        });
      }
    }
  } else {
    for (const v of input.dryRun.verdicts) {
      if (v.eligibility === "skipped") {
        skippedCount += 1;
        items.push({
          accountId: v.accountId,
          login: v.login,
          traderName: v.traderName,
          outcome: "skipped",
          detail: v.note,
        });
        continue;
      }

      const candidate = input.candidatesById[v.accountId];
      const currentPhase = candidate?.effectivePhase ?? v.phase;

      const interventionType =
        input.opId === "block"
          ? "disable"
          : input.opId === "unblock"
            ? "enable"
            : input.opId;

      const res = applyAccountIntervention({
        accountId: v.accountId,
        login: v.login,
        currentPhase,
        type: interventionType,
        reason: input.params.reason.trim(),
        actor: input.actor,
        deltaUsd:
          input.opId === "balance_adjust"
            ? input.params.balanceDeltaUsd
            : undefined,
        extendDays:
          input.opId === "extend_days" ? input.params.extendDays : undefined,
        serverGroup:
          input.opId === "group_swap"
            ? input.params.targetServerGroup.trim()
            : undefined,
        leverage:
          input.opId === "leverage_swap"
            ? input.params.targetLeverage
            : undefined,
        closeOnly:
          input.opId === "close_only"
            ? input.params.closeOnlyTarget
            : undefined,
      });

      if (res.ok) {
        succeededCount += 1;
        items.push({
          accountId: v.accountId,
          login: v.login,
          traderName: v.traderName,
          outcome: "succeeded",
          detail: `Executed ${def.shortLabel}${
            input.opId === "balance_adjust"
              ? ` (${input.params.balanceDeltaUsd >= 0 ? "+" : ""}$${input.params.balanceDeltaUsd})`
              : input.opId === "extend_days"
                ? ` (+${input.params.extendDays}d)`
                : input.opId === "group_swap"
                  ? ` (${input.params.targetServerGroup})`
                  : input.opId === "leverage_swap"
                    ? ` (1:${input.params.targetLeverage})`
                    : ""
          }.`,
        });
      } else {
        failedCount += 1;
        items.push({
          accountId: v.accountId,
          login: v.login,
          traderName: v.traderName,
          outcome: "failed",
          detail: res.error,
        });
      }
    }
  }

  const status: BulkOperationRunRecord["status"] =
    input.params.schedule === "maintenance_window"
      ? "scheduled"
      : failedCount > 0 || (skippedCount > 0 && succeededCount > 0)
        ? "partial"
        : "completed";

  const record: BulkOperationRunRecord = {
    id: runId,
    tenantId: input.tenantId,
    opId: input.opId,
    opLabel: def.label,
    executedAt: now,
    actor: input.actor,
    reason: input.params.reason.trim(),
    schedule: input.params.schedule,
    notifyTraders: input.params.notifyTraders,
    reversible:
      def.reversible &&
      input.params.schedule === "immediate" &&
      succeededCount > 0,
    rolledBackAt: null,
    totalTargeted: input.dryRun.totalSelected,
    succeededCount,
    skippedCount,
    failedCount,
    status,
    paramsSnapshot: {
      extendDays:
        input.opId === "extend_days" ? input.params.extendDays : undefined,
      balanceDeltaUsd:
        input.opId === "balance_adjust"
          ? input.params.balanceDeltaUsd
          : undefined,
      targetServerGroup:
        input.opId === "group_swap"
          ? input.params.targetServerGroup.trim()
          : undefined,
      targetLeverage:
        input.opId === "leverage_swap"
          ? input.params.targetLeverage
          : undefined,
      closeOnlyTarget:
        input.opId === "close_only"
          ? input.params.closeOnlyTarget
          : undefined,
    },
    items,
  };

  const tenantRuns = state[input.tenantId] ?? [];
  commit({
    ...state,
    [input.tenantId]: [record, ...tenantRuns].slice(0, 60),
  });

  recordAudit({
    action: `bulk_ops.${input.opId}`,
    entity: "account",
    entityId: runId,
    module: "trading",
    severity:
      def.riskLevel === "critical" || def.riskLevel === "high"
        ? "warning"
        : "info",
    summary: `Bulk ${def.label} (${runId}): ${succeededCount} succeeded, ${skippedCount} skipped, ${failedCount} failed. Reason: ${input.params.reason.trim()}`,
  });

  return record;
}

export function rollbackBulkOperationRun(input: {
  tenantId: string;
  runId: string;
  actor: string;
  reason: string;
  candidatesById: Record<string, BulkCandidateAccount | undefined>;
}): { ok: boolean; error?: string; reversedCount: number } {
  const tenantRuns = state[input.tenantId] ?? [];
  const target = tenantRuns.find((r) => r.id === input.runId);
  if (!target) {
    return { ok: false, error: "Run not found.", reversedCount: 0 };
  }
  if (!target.reversible || target.rolledBackAt) {
    return {
      ok: false,
      error: "This run is not reversible or has already been rolled back.",
      reversedCount: 0,
    };
  }
  if (input.reason.trim().length < 5) {
    return {
      ok: false,
      error: "Provide a rollback audit reason (minimum 5 characters).",
      reversedCount: 0,
    };
  }

  let reversedCount = 0;
  const succeededItems = target.items.filter((i) => i.outcome === "succeeded");

  for (const item of succeededItems) {
    const currentPhase =
      input.candidatesById[item.accountId]?.effectivePhase ?? "Phase 1";
    const rollbackReason = `Rollback of ${target.id}: ${input.reason.trim()}`;

    if (target.opId === "block") {
      applyAccountIntervention({
        accountId: item.accountId,
        login: item.login,
        currentPhase,
        type: "enable",
        reason: rollbackReason,
        actor: input.actor,
      });
      reversedCount += 1;
    } else if (target.opId === "unblock") {
      applyAccountIntervention({
        accountId: item.accountId,
        login: item.login,
        currentPhase,
        type: "disable",
        reason: rollbackReason,
        actor: input.actor,
      });
      reversedCount += 1;
    } else if (target.opId === "close_only") {
      applyAccountIntervention({
        accountId: item.accountId,
        login: item.login,
        currentPhase,
        type: "close_only",
        closeOnly: !(target.paramsSnapshot.closeOnlyTarget ?? true),
        reason: rollbackReason,
        actor: input.actor,
      });
      reversedCount += 1;
    } else if (
      target.opId === "balance_adjust" &&
      typeof target.paramsSnapshot.balanceDeltaUsd === "number"
    ) {
      applyAccountIntervention({
        accountId: item.accountId,
        login: item.login,
        currentPhase,
        type: "balance_adjust",
        deltaUsd: -target.paramsSnapshot.balanceDeltaUsd,
        reason: rollbackReason,
        actor: input.actor,
      });
      reversedCount += 1;
    }
  }

  const now = new Date().toISOString();
  commit({
    ...state,
    [input.tenantId]: tenantRuns.map((r) =>
      r.id === input.runId
        ? { ...r, status: "rolled_back" as const, rolledBackAt: now }
        : r,
    ),
  });

  recordAudit({
    action: "bulk_ops.rollback",
    entity: "account",
    entityId: target.id,
    module: "trading",
    severity: "warning",
    summary: `Rolled back ${target.id} (${target.opLabel}) across ${reversedCount} account(s). Reason: ${input.reason.trim()}`,
  });

  return { ok: true, reversedCount };
}
