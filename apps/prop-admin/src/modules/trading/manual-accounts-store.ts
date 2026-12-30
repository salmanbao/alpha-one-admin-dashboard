"use client";

/**
 * Persistent Manual Provisioned Accounts Store (`pfaas:demo:manual-accounts`).
 *
 * Bridges `?view=trading-add-account` with `mock-data.ts` (`getTenantAccounts`
 * and `getTenantTraders`), `orders-ops-store.ts` (`createManualOrder`),
 * `add-on-entitlements-store.ts` (`purchaseAddOn`), session audit logs, and
 * cross-app lifecycle events.
 *
 * Uses `import type` for `Trader` and `TradingAccount` to avoid any circular
 * runtime dependency with `mock-data.ts`.
 */

import { useEffect, useState } from "react";
import { z } from "zod";
import { emitLifecycle } from "@pfaas/lifecycle";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { purchaseAddOn } from "@/lib/add-on-entitlements-store";
import { createManualOrder } from "@/modules/trading/orders-ops-store";
import type { Trader, TradingAccount } from "@/lib/platform/mock-data";
import {
  ACCOUNT_ORIGIN_META,
  generateProvisionedCredentials,
  mapToCoreTradingPlatform,
  type AccountOrigin,
  type ChallengeModelType,
  type DrawdownModelOption,
  type ExecutionBookMode,
  type KycGateOption,
  type ManualAccountDraft,
  type ProvisionedCredentials,
} from "@/modules/trading/manual-account-logic";

const SLOT = "manual-accounts";

const tradingAccountSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  traderId: z.string(),
  traderName: z.string(),
  login: z.string(),
  platform: z.enum(["MT5", "MT4", "DXTrade"]),
  type: z.enum(["challenge", "funded", "demo"]),
  phase: z.enum(["phase-1", "phase-2", "funded"]),
  balance: z.number(),
  equity: z.number(),
  leverage: z.string(),
  currency: z.string(),
  status: z.enum(["active", "breached", "passed", "pending", "in-progress", "blocked"]),
  createdAt: z.string(),
  phaseConfigId: z.string().optional(),
});

const traderSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  email: z.string(),
  country: z.string(),
  status: z.enum(["active", "invited", "suspended", "breached"]),
  joinedAt: z.string(),
  challengePhase: z.enum(["phase-1", "phase-2", "funded", "none"]).optional(),
  accountBalance: z.number(),
  equity: z.number(),
  totalPnl: z.number(),
  winRate: z.number(),
  trades: z.number(),
});

const credentialsSchema = z.object({
  login: z.string(),
  server: z.string(),
  managerGroup: z.string(),
  masterPassword: z.string(),
  investorPassword: z.string().nullable(),
  bridgeDispatchId: z.string(),
  generatedAt: z.string(),
});

const manualAccountRecordSchema = z.object({
  account: tradingAccountSchema,
  traderEmail: z.string(),
  brokerPlatform: z.string(),
  brokerServer: z.string(),
  managerGroup: z.string(),
  executionBook: z.enum(["B-Book (Simulated)", "A-Book (STP Live)", "Hybrid Threshold"]),
  origin: z.enum([
    "paid-otc",
    "comp-vip",
    "giveaway-contest",
    "free-retry",
    "broker-migration",
    "influencer-partner",
    "staff-test",
  ]),
  rationale: z.string(),
  ticketRef: z.string(),
  challengeName: z.string(),
  modelType: z.enum(["1-step", "2-step", "3-step", "instant"]),
  drawdownModel: z.enum(["static", "eod_trailing", "intraday_trailing"]),
  profitTargetPct: z.number(),
  dailyDrawdownPct: z.number(),
  maxDrawdownPct: z.number(),
  traderSplitPct: z.number(),
  payoutFrequency: z.string(),
  kycGate: z.enum([
    "pre-verified",
    "pending-verification",
    "kyc-before-payout",
    "exempt-internal",
  ]),
  linkedOrderId: z.string().nullable(),
  addOnIds: z.array(z.string()),
  credentials: credentialsSchema,
  createdBy: z.string(),
  createdAt: z.string(),
});

const manualAccountsStateSchema = z.object({
  records: z.array(manualAccountRecordSchema),
  newTraders: z.array(traderSchema),
});

export interface ManualProvisionedAccountRecord {
  account: TradingAccount;
  traderEmail: string;
  brokerPlatform: string;
  brokerServer: string;
  managerGroup: string;
  executionBook: ExecutionBookMode;
  origin: AccountOrigin;
  rationale: string;
  ticketRef: string;
  challengeName: string;
  modelType: ChallengeModelType;
  drawdownModel: DrawdownModelOption;
  profitTargetPct: number;
  dailyDrawdownPct: number;
  maxDrawdownPct: number;
  traderSplitPct: number;
  payoutFrequency: string;
  kycGate: KycGateOption;
  linkedOrderId: string | null;
  addOnIds: string[];
  credentials: ProvisionedCredentials;
  createdBy: string;
  createdAt: string;
}

interface ManualAccountsStoreState {
  records: ManualProvisionedAccountRecord[];
  newTraders: Trader[];
}

const EMPTY_STATE: ManualAccountsStoreState = {
  records: [],
  newTraders: [],
};

const listeners = new Set<() => void>();
let version = 0;

function readState(): ManualAccountsStoreState {
  const loaded = loadDemoState(SLOT, manualAccountsStateSchema, EMPTY_STATE);
  return {
    records: (loaded.records ?? []) as ManualProvisionedAccountRecord[],
    newTraders: (loaded.newTraders ?? []) as Trader[],
  };
}

let state: ManualAccountsStoreState = readState();

function commit(next: ManualAccountsStoreState): void {
  state = next;
  version += 1;
  saveDemoState(SLOT, state);
  listeners.forEach((fn) => fn());
}

export function getManualAccountRecords(tenantId?: string): ManualProvisionedAccountRecord[] {
  if (!tenantId) return [...state.records];
  return state.records.filter((r) => r.account.tenantId === tenantId);
}

export function getManualTradingAccounts(tenantId: string): TradingAccount[] {
  return state.records
    .filter((r) => r.account.tenantId === tenantId)
    .map((r) => r.account);
}

export function getManualTraders(tenantId: string): Trader[] {
  return state.newTraders.filter((t) => t.tenantId === tenantId);
}

export function useManualAccountsVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    state = readState();
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}

export interface ProvisionManualAccountInput {
  tenantId: string;
  draft: ManualAccountDraft;
  existingTrader?: {
    id: string;
    name: string;
    email: string;
    country: string;
  };
  actor: string;
}

export function provisionManualAccount(
  input: ProvisionManualAccountInput,
): ManualProvisionedAccountRecord {
  const { tenantId, draft, actor } = input;
  const now = new Date().toISOString();
  const stamp = Date.now().toString(36).toUpperCase();
  const accountId = `acc-man-${stamp}`;

  const isNewTrader = draft.traderMode === "new" || !input.existingTrader;
  const traderId = isNewTrader
    ? `trd-man-${stamp}`
    : input.existingTrader!.id;
  const traderName = isNewTrader
    ? draft.newTraderName.trim()
    : input.existingTrader!.name;
  const traderEmail = isNewTrader
    ? draft.newTraderEmail.trim().toLowerCase()
    : input.existingTrader!.email;
  const traderCountry = isNewTrader
    ? draft.newTraderCountry.trim().toUpperCase()
    : input.existingTrader!.country;

  const credentials = generateProvisionedCredentials({
    accountId,
    platform: draft.brokerPlatform,
    server: draft.brokerServer,
    managerGroup: draft.managerGroup,
    existingLogin: draft.provisioningMode === "link-existing" ? draft.existingLogin : undefined,
    generateInvestorPassword: draft.generateInvestorPassword,
    nowIso: now,
  });

  const corePlatform = mapToCoreTradingPlatform(draft.brokerPlatform);
  const account: TradingAccount = {
    id: accountId,
    tenantId,
    traderId,
    traderName,
    login: credentials.login,
    platform: corePlatform,
    type:
      draft.origin === "staff-test"
        ? "demo"
        : draft.phase === "funded"
          ? "funded"
          : "challenge",
    phase: draft.phase,
    balance: draft.initialBalance,
    equity: draft.initialBalance,
    leverage: draft.leverage,
    currency: draft.accountCurrency,
    status: "active",
    createdAt: now,
    phaseConfigId: draft.selectedPresetId || undefined,
  };

  let createdNewTrader: Trader | null = null;
  if (isNewTrader) {
    createdNewTrader = {
      id: traderId,
      tenantId,
      name: traderName,
      email: traderEmail,
      country: traderCountry,
      status: "active",
      joinedAt: now,
      challengePhase: draft.phase,
      accountBalance: draft.initialBalance,
      equity: draft.initialBalance,
      totalPnl: 0,
      winRate: 0,
      trades: 0,
    };
  }

  let linkedOrderId: string | null =
    draft.billingMode === "link-existing-order" && draft.linkedOrderId.trim()
      ? draft.linkedOrderId.trim()
      : null;

  if (draft.billingMode === "create-manual-order") {
    const order = createManualOrder({
      tenantId,
      traderId,
      traderName,
      traderEmail,
      product: draft.challengeName,
      orderType:
        draft.origin === "free-retry"
          ? "Free Retry"
          : "Challenge Purchase",
      accountSizeUsd: draft.initialBalance,
      platform: corePlatform === "MT4" ? "MT5" : corePlatform,
      addons: draft.selectedAddOnIds,
      grossAmount: Math.max(0, draft.feeUsd),
      discountAmount: 0,
      couponCode: draft.origin === "comp-vip" ? "VIP-COMP" : null,
      method: draft.billingMethod,
      txid: draft.paymentReference.trim(),
      autoProvision: true,
      note: `${ACCOUNT_ORIGIN_META[draft.origin].label}${draft.ticketRef.trim() ? ` [${draft.ticketRef.trim()}]` : ""}: ${draft.rationale.trim()}`,
      actor,
    });
    linkedOrderId = order.id;
  }

  for (const addOnId of draft.selectedAddOnIds) {
    purchaseAddOn(traderId, accountId, addOnId, {
      paymentReference: linkedOrderId ?? (draft.paymentReference.trim() || `manual-${accountId}`),
      actor,
    });
  }

  const record: ManualProvisionedAccountRecord = {
    account,
    traderEmail,
    brokerPlatform: draft.brokerPlatform,
    brokerServer: draft.brokerServer,
    managerGroup: draft.managerGroup,
    executionBook: draft.executionBook,
    origin: draft.origin,
    rationale: draft.rationale.trim(),
    ticketRef: draft.ticketRef.trim(),
    challengeName: draft.challengeName,
    modelType: draft.modelType,
    drawdownModel: draft.drawdownModel,
    profitTargetPct: draft.profitTargetPct,
    dailyDrawdownPct: draft.dailyDrawdownPct,
    maxDrawdownPct: draft.maxDrawdownPct,
    traderSplitPct: draft.traderSplitPct,
    payoutFrequency: draft.payoutFrequency,
    kycGate: draft.kycGate,
    linkedOrderId,
    addOnIds: [...draft.selectedAddOnIds],
    credentials,
    createdBy: actor,
    createdAt: now,
  };

  commit({
    records: [record, ...state.records],
    newTraders: createdNewTrader
      ? [createdNewTrader, ...state.newTraders]
      : state.newTraders,
  });

  emitLifecycle({
    entity: { kind: "provisioning", id: accountId },
    name: "provisioning.dispatched",
    actor: "prop-admin",
    key: `${accountId}:dispatched`,
    payload: {
      accountName: traderName,
      brokerType: draft.brokerPlatform,
      initialBalance: draft.initialBalance,
      source: "add-account-wizard",
      origin: draft.origin,
      login: credentials.login,
      server: draft.brokerServer,
    },
  });

  recordAudit({
    action: "account.manual_provision",
    entity: "trading-account",
    entityId: accountId,
    module: "trading",
    severity: draft.origin === "comp-vip" || draft.phase === "funded" ? "warning" : "info",
    summary: `Manually provisioned ${credentials.login} (${draft.brokerPlatform} / ${draft.brokerServer}) — $${draft.initialBalance.toLocaleString()} ${draft.phase} [${ACCOUNT_ORIGIN_META[draft.origin].label}] for ${traderName}. Rationale: ${draft.rationale.trim()}`,
  });

  return record;
}
