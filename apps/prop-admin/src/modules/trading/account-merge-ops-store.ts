"use client";

/**
 * Persistent Operational Store for the Account Merge & Split Queue
 * (`pfaas:demo:account-merge-ops`).
 *
 * Stores merge/split policy config, extended per-account telemetry (equity,
 * pending orders, unsettled profit, payouts, platform, split %, KYC status),
 * funded account split requests, and provisioning approval metadata.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import {
  createDefaultMergeSplitPolicy,
  type AccountSplitRequest,
  type MergeSplitPolicyConfig,
  type SourceAccountTelemetry,
} from "@/modules/trading/account-merge-logic";

const SLOT = "account-merge-ops";

const policySchema = z.object({
  maxAllocationCapUsd: z.number(),
  minSplitTrancheUsd: z.number(),
  requireZeroDrawdown: z.boolean(),
  requireNoPendingOrders: z.boolean(),
  requireSettledPayouts: z.boolean(),
  resetPayoutClockOnMerge: z.boolean(),
  profitSplitRule: z.enum(["min", "weighted", "max"]),
  dualControlThresholdUsd: z.number(),
  dailyLossPct: z.number(),
  maxDrawdownPct: z.number(),
});

const telemetrySchema = z.object({
  currentEquityUsd: z.number(),
  pendingOrdersCount: z.number(),
  unsettledProfitUsd: z.number(),
  pendingPayoutCount: z.number(),
  platform: z.enum(["MT5", "cTrader", "TradeLocker", "DXTrade", "Match-Trader"]),
  profitSplitPct: z.number(),
  kycVerified: z.boolean(),
  hasActiveRiskFlag: z.boolean(),
});

const splitRequestSchema = z.object({
  id: z.string(),
  traderId: z.string(),
  traderName: z.string(),
  traderEmail: z.string(),
  sourceAccountId: z.string(),
  programName: z.string(),
  platform: z.enum(["MT5", "cTrader", "TradeLocker", "DXTrade", "Match-Trader"]),
  sourceBalanceUsd: z.number(),
  currentEquityUsd: z.number(),
  openPositionCount: z.number(),
  pendingOrdersCount: z.number(),
  targetTranchesUsd: z.array(z.number()),
  requestedAt: z.string(),
  status: z.enum(["pending", "split", "rejected"]),
  provisionedAccountIds: z.array(z.string()).optional(),
  decisionNote: z.string().optional(),
  decidedBy: z.string().optional(),
  secondApprover: z.string().optional(),
});

const approvalMetaSchema = z.object({
  targetBridgeName: z.string(),
  secondApprover: z.string().optional(),
  approvedBy: z.string(),
  approvedAt: z.string(),
});

const storeSchema = z.object({
  policy: policySchema,
  telemetryByAccountId: z.record(z.string(), telemetrySchema),
  splitRequests: z.array(splitRequestSchema),
  approvalMetaById: z.record(z.string(), approvalMetaSchema),
});

export interface ApprovalMeta {
  targetBridgeName: string;
  secondApprover?: string;
  approvedBy: string;
  approvedAt: string;
}

interface StoreShape {
  policy: MergeSplitPolicyConfig;
  telemetryByAccountId: Record<string, SourceAccountTelemetry>;
  splitRequests: AccountSplitRequest[];
  approvalMetaById: Record<string, ApprovalMeta>;
}

const DEFAULT_STATE: StoreShape = {
  policy: createDefaultMergeSplitPolicy(),
  telemetryByAccountId: {
    "ACC-90210": {
      currentEquityUsd: 102_400,
      pendingOrdersCount: 0,
      unsettledProfitUsd: 2_400,
      pendingPayoutCount: 0,
      platform: "MT5",
      profitSplitPct: 80,
      kycVerified: true,
      hasActiveRiskFlag: false,
    },
    "ACC-90288": {
      currentEquityUsd: 100_000,
      pendingOrdersCount: 0,
      unsettledProfitUsd: 0,
      pendingPayoutCount: 0,
      platform: "MT5",
      profitSplitPct: 85,
      kycVerified: true,
      hasActiveRiskFlag: false,
    },
    "ACC-88412": {
      currentEquityUsd: 196_800,
      pendingOrdersCount: 2,
      unsettledProfitUsd: 0,
      pendingPayoutCount: 1,
      platform: "MT5",
      profitSplitPct: 80,
      kycVerified: true,
      hasActiveRiskFlag: false,
    },
    "ACC-88450": {
      currentEquityUsd: 254_100,
      pendingOrdersCount: 0,
      unsettledProfitUsd: 4_100,
      pendingPayoutCount: 0,
      platform: "cTrader",
      profitSplitPct: 90,
      kycVerified: true,
      hasActiveRiskFlag: false,
    },
  },
  splitRequests: [
    {
      id: "SPL-2026-01",
      traderId: "TR-1088",
      traderName: "Marcus Thorne",
      traderEmail: "marcus.thorne@fxdesk.io",
      sourceAccountId: "ACC-91004",
      programName: "2-Step Standard Funded",
      platform: "MT5",
      sourceBalanceUsd: 200_000,
      currentEquityUsd: 200_000,
      openPositionCount: 0,
      pendingOrdersCount: 0,
      targetTranchesUsd: [100_000, 100_000],
      requestedAt: "2026-12-29T09:15:00Z",
      status: "pending",
    },
    {
      id: "SPL-2026-02",
      traderId: "TR-1102",
      traderName: "Nadia Benali",
      traderEmail: "nadia.benali@alphafx.co",
      sourceAccountId: "ACC-91420",
      programName: "Prime Funded",
      platform: "cTrader",
      sourceBalanceUsd: 300_000,
      currentEquityUsd: 294_500,
      openPositionCount: 0,
      pendingOrdersCount: 1,
      targetTranchesUsd: [150_000, 150_000],
      requestedAt: "2026-12-29T14:22:00Z",
      status: "pending",
    },
  ],
  approvalMetaById: {},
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

export function useAccountMergeOpsVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
    () => 0,
  );
}

export function getAccountMergeOpsState(): StoreShape {
  return state;
}

export function updateMergeSplitPolicy(
  policy: MergeSplitPolicyConfig,
  actor: string,
): void {
  commit({ ...state, policy });
  recordAudit({
    action: "Updated Account Merge & Split Policy",
    entity: "account-merge-policy",
    entityId: "tenant-policy",
    module: "trading",
    severity: "warning",
    summary: `Cap=$${policy.maxAllocationCapUsd.toLocaleString()}, minSplit=$${policy.minSplitTrancheUsd.toLocaleString()}, splitRule=${policy.profitSplitRule}, dualControl>=$${policy.dualControlThresholdUsd.toLocaleString()} by ${actor}`,
  });
}

export function createAccountSplitRequest(
  input: Omit<AccountSplitRequest, "id" | "requestedAt" | "status">,
  actor: string,
): AccountSplitRequest {
  const req: AccountSplitRequest = {
    ...input,
    id: `SPL-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`,
    requestedAt: new Date().toISOString(),
    status: "pending",
  };
  commit({ ...state, splitRequests: [req, ...state.splitRequests] });
  recordAudit({
    action: "Created Account Split Request",
    entity: "account",
    entityId: req.id,
    module: "trading",
    severity: "info",
    summary: `Queued split for ${req.traderName} (${req.sourceAccountId} → ${req.targetTranchesUsd.map((t) => `$${t / 1000}K`).join(" + ")}) by ${actor}`,
  });
  return req;
}

export function decideAccountSplit(
  id: string,
  status: "split" | "rejected",
  note: string,
  actor: string,
  secondApprover?: string,
): void {
  const target = state.splitRequests.find((s) => s.id === id);
  const provisionedAccountIds =
    status === "split" && target
      ? target.targetTranchesUsd.map(
          (_, idx) => `ACC-SPL-${Date.now().toString().slice(-4)}-${idx + 1}`,
        )
      : undefined;

  commit({
    ...state,
    splitRequests: state.splitRequests.map((s) =>
      s.id === id
        ? {
            ...s,
            status,
            provisionedAccountIds,
            decisionNote: note,
            decidedBy: actor,
            secondApprover: secondApprover || undefined,
          }
        : s,
    ),
  });

  recordAudit({
    action: status === "split" ? "Approved Funded Account Split" : "Rejected Account Split",
    entity: "account",
    entityId: id,
    module: "trading",
    severity: status === "split" ? "warning" : "info",
    summary: provisionedAccountIds
      ? `Provisioned ${provisionedAccountIds.join(" + ")} by ${actor}${secondApprover ? ` (co-signed: ${secondApprover})` : ""}`
      : note,
  });
}

export function recordApprovalMeta(requestId: string, meta: ApprovalMeta): void {
  commit({
    ...state,
    approvalMetaById: {
      ...state.approvalMetaById,
      [requestId]: meta,
    },
  });
}

export function clearPendingOrdersTelemetry(accountId: string, actor: string): void {
  const prev = state.telemetryByAccountId[accountId];
  if (!prev) return;
  commit({
    ...state,
    telemetryByAccountId: {
      ...state.telemetryByAccountId,
      [accountId]: { ...prev, pendingOrdersCount: 0 },
    },
  });
  recordAudit({
    action: "Verified Zero Pending Orders",
    entity: "account",
    entityId: accountId,
    module: "trading",
    severity: "info",
    summary: `Re-polled bridge pending orders for ${accountId} by ${actor} — 0 remaining`,
  });
}
