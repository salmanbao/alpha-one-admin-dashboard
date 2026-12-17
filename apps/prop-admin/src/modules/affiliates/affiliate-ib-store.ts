"use client";

/**
 * Affiliate / Introducing Broker (IB) Partner Console Store
 *
 * Persisted via `pfaas:demo:affiliate-ib` (registered in DEMO_STORES).
 * Backs:
 *   1. CPA vs. Recurring Revenue-Share vs. Hybrid tier configurations
 *      (bronze / silver / gold / platinum)
 *   2. Multi-tier IB Referral Tree (Tier 1 Master IB → Tier 2 Sub-IB →
 *      Tier 3 Referred Traders)
 *   3. Self-Referral IP Fraud Detection cross-referencing affiliate login/signup
 *      IPs against referred trader IPs (aligned with `ip-records.ts` patterns)
 *   4. Affiliate Withdrawal Approval Queue (Pending / Under Review / Approved /
 *      Held / Rejected) gated by unresolved self-referral fraud alerts.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { emitLifecycle } from "@pfaas/lifecycle";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";

export type IbTierId = "bronze" | "silver" | "gold" | "platinum";
export type CommissionModel = "cpa" | "revshare" | "hybrid";

export interface IbTierConfig {
  id: IbTierId;
  label: string;
  model: CommissionModel;
  cpaUsd: number;
  recurringRevSharePct: number;
  subIbOverridePct: number;
  minMonthlyConversions: number;
  payoutWindowDays: number;
}

export interface IbTraderLeaf {
  id: string;
  name: string;
  challengeTier: string;
  volumeUsd: number;
  commissionUsd: number;
  signupIp: string;
}

export interface IbSubPartnerNode {
  id: string;
  name: string;
  code: string;
  tier: IbTierId;
  volumeUsd: number;
  directCommissionUsd: number;
  masterOverrideUsd: number;
  traders: IbTraderLeaf[];
}

export interface IbMasterNode {
  id: string;
  name: string;
  code: string;
  tier: IbTierId;
  model: CommissionModel;
  totalVolumeUsd: number;
  totalCommissionUsd: number;
  subIbOverrideTotalUsd: number;
  subIbs: IbSubPartnerNode[];
}

export type SelfReferralStatus = "open" | "investigating" | "confirmed_fraud" | "cleared";

export interface SelfReferralFraudAlert {
  id: string;
  affiliateId: string;
  affiliateName: string;
  affiliateCode: string;
  affiliateLoginIp: string;
  referredTraderId: string;
  referredTraderName: string;
  referredAccountLogin: string;
  referredTraderIp: string;
  sharedDeviceFingerprint: string;
  severity: "critical" | "high" | "medium";
  matchedSignals: string[];
  commissionAtRiskUsd: number;
  detectedAt: string;
  status: SelfReferralStatus;
  resolutionNote?: string;
}

export type WithdrawalQueueStatus =
  | "pending"
  | "under_review"
  | "approved"
  | "held"
  | "rejected";

export interface AffiliateWithdrawalRequest {
  id: string;
  affiliateId: string;
  affiliateName: string;
  affiliateCode: string;
  tier: IbTierId;
  amountUsd: number;
  method: "USDT (TRC-20)" | "USDC (ERC-20)" | "SEPA Wire" | "Rise Pay";
  walletOrBank: string;
  requestedAt: string;
  status: WithdrawalQueueStatus;
  linkedFraudAlertId?: string;
  decisionNote?: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface AffiliateIbState {
  tiers: IbTierConfig[];
  referralTree: IbMasterNode[];
  fraudAlerts: SelfReferralFraudAlert[];
  withdrawals: AffiliateWithdrawalRequest[];
}

const tierSchema = z.object({
  id: z.enum(["bronze", "silver", "gold", "platinum"]),
  label: z.string(),
  model: z.enum(["cpa", "revshare", "hybrid"]),
  cpaUsd: z.number(),
  recurringRevSharePct: z.number(),
  subIbOverridePct: z.number(),
  minMonthlyConversions: z.number(),
  payoutWindowDays: z.number(),
});

const fraudAlertSchema = z.object({
  id: z.string(),
  affiliateId: z.string(),
  affiliateName: z.string(),
  affiliateCode: z.string(),
  affiliateLoginIp: z.string(),
  referredTraderId: z.string(),
  referredTraderName: z.string(),
  referredAccountLogin: z.string(),
  referredTraderIp: z.string(),
  sharedDeviceFingerprint: z.string(),
  severity: z.enum(["critical", "high", "medium"]),
  matchedSignals: z.array(z.string()),
  commissionAtRiskUsd: z.number(),
  detectedAt: z.string(),
  status: z.enum(["open", "investigating", "confirmed_fraud", "cleared"]),
  resolutionNote: z.string().optional(),
});

const withdrawalSchema = z.object({
  id: z.string(),
  affiliateId: z.string(),
  affiliateName: z.string(),
  affiliateCode: z.string(),
  tier: z.enum(["bronze", "silver", "gold", "platinum"]),
  amountUsd: z.number(),
  method: z.enum(["USDT (TRC-20)", "USDC (ERC-20)", "SEPA Wire", "Rise Pay"]),
  walletOrBank: z.string(),
  requestedAt: z.string(),
  status: z.enum(["pending", "under_review", "approved", "held", "rejected"]),
  linkedFraudAlertId: z.string().optional(),
  decisionNote: z.string().optional(),
  decidedBy: z.string().optional(),
  decidedAt: z.string().optional(),
});

const ibStateSchema = z.object({
  tiers: z.array(tierSchema),
  referralTree: z.array(z.any()),
  fraudAlerts: z.array(fraudAlertSchema),
  withdrawals: z.array(withdrawalSchema),
});

const DEFAULT_STATE: AffiliateIbState = {
  tiers: [
    {
      id: "bronze",
      label: "Bronze Partner",
      model: "cpa",
      cpaUsd: 45,
      recurringRevSharePct: 10,
      subIbOverridePct: 2,
      minMonthlyConversions: 5,
      payoutWindowDays: 14,
    },
    {
      id: "silver",
      label: "Silver Partner",
      model: "revshare",
      cpaUsd: 65,
      recurringRevSharePct: 15,
      subIbOverridePct: 3.5,
      minMonthlyConversions: 20,
      payoutWindowDays: 14,
    },
    {
      id: "gold",
      label: "Gold IB",
      model: "hybrid",
      cpaUsd: 85,
      recurringRevSharePct: 20,
      subIbOverridePct: 5,
      minMonthlyConversions: 50,
      payoutWindowDays: 7,
    },
    {
      id: "platinum",
      label: "Platinum Master IB",
      model: "hybrid",
      cpaUsd: 120,
      recurringRevSharePct: 28,
      subIbOverridePct: 7.5,
      minMonthlyConversions: 120,
      payoutWindowDays: 3,
    },
  ],
  referralTree: [
    {
      id: "ib-master-1",
      name: "Apex Quant Media",
      code: "APEXVIP",
      tier: "platinum",
      model: "hybrid",
      totalVolumeUsd: 184_500,
      totalCommissionUsd: 34_820,
      subIbOverrideTotalUsd: 6_440,
      subIbs: [
        {
          id: "ib-sub-1",
          name: "Nordic FX Academy",
          code: "NORDIC15",
          tier: "gold",
          volumeUsd: 92_400,
          directCommissionUsd: 16_900,
          masterOverrideUsd: 4_120,
          traders: [
            { id: "tr-101", name: "Liam Smith", challengeTier: "$100K 2-Step", volumeUsd: 38_200, commissionUsd: 4_120, signupIp: "203.0.113.42" },
            { id: "tr-102", name: "Olivia Garcia", challengeTier: "$50K 2-Step", volumeUsd: 29_800, commissionUsd: 3_180, signupIp: "192.168.18.36" },
            { id: "tr-103", name: "Mason Wang", challengeTier: "$200K Pro", volumeUsd: 24_400, commissionUsd: 2_840, signupIp: "192.168.25.49" },
          ],
        },
        {
          id: "ib-sub-2",
          name: "Dubai Scalp Desk",
          code: "DXBSCALP",
          tier: "silver",
          volumeUsd: 54_100,
          directCommissionUsd: 8_420,
          masterOverrideUsd: 2_320,
          traders: [
            { id: "tr-104", name: "Aiden Patel", challengeTier: "$100K Instant", volumeUsd: 31_600, commissionUsd: 3_950, signupIp: "203.0.123.39" },
            { id: "tr-105", name: "Noah Khan", challengeTier: "$25K Turbo", volumeUsd: 22_500, commissionUsd: 1_960, signupIp: "192.168.32.62" },
          ],
        },
      ],
    },
    {
      id: "ib-master-2",
      name: "FinTok Signals Network",
      code: "FINTOK20",
      tier: "gold",
      model: "revshare",
      totalVolumeUsd: 112_800,
      totalCommissionUsd: 21_440,
      subIbOverrideTotalUsd: 2_980,
      subIbs: [
        {
          id: "ib-sub-3",
          name: "LatAm Prop Collective",
          code: "LATAMFX",
          tier: "bronze",
          volumeUsd: 48_600,
          directCommissionUsd: 5_840,
          masterOverrideUsd: 2_980,
          traders: [
            { id: "tr-106", name: "Sophia Silva", challengeTier: "$50K 2-Step", volumeUsd: 27_400, commissionUsd: 2_610, signupIp: "192.168.53.101" },
            { id: "tr-107", name: "Lucas Rossi", challengeTier: "$100K 2-Step", volumeUsd: 21_200, commissionUsd: 1_980, signupIp: "203.0.113.88" },
          ],
        },
      ],
    },
  ],
  fraudAlerts: [
    {
      id: "SRF-2026-01",
      affiliateId: "ib-sub-1",
      affiliateName: "Nordic FX Academy",
      affiliateCode: "NORDIC15",
      affiliateLoginIp: "203.0.113.42",
      referredTraderId: "trader-tenant-alpha-1",
      referredTraderName: "Liam Smith",
      referredAccountLogin: "MT5-882041",
      referredTraderIp: "203.0.113.42",
      sharedDeviceFingerprint: "fp_chrome_win_98a4c2",
      severity: "critical",
      matchedSignals: [
        "Exact IPv4 match (203.0.113.42) — matches ip-records.ts collusion pair",
        "Identical browser canvas fingerprint within 14m of referral click",
        "Same Stripe card BIN (424242) used across partner & trader accounts",
      ],
      commissionAtRiskUsd: 1_840,
      detectedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
      status: "open",
    },
    {
      id: "SRF-2026-02",
      affiliateId: "ib-master-2",
      affiliateName: "FinTok Signals Network",
      affiliateCode: "FINTOK20",
      affiliateLoginIp: "203.0.113.88",
      referredTraderId: "trader-tenant-alpha-5",
      referredTraderName: "Lucas Rossi",
      referredAccountLogin: "MT5-882104",
      referredTraderIp: "203.0.113.88",
      sharedDeviceFingerprint: "fp_safari_mac_44f9e1",
      severity: "high",
      matchedSignals: [
        "Subnet & exact hosting IP overlap (203.0.113.88)",
        "Referral coupon FINTOK20 applied 42 seconds after partner dashboard login",
      ],
      commissionAtRiskUsd: 960,
      detectedAt: new Date(Date.now() - 11 * 3_600_000).toISOString(),
      status: "investigating",
    },
    {
      id: "SRF-2026-03",
      affiliateId: "ib-sub-2",
      affiliateName: "Dubai Scalp Desk",
      affiliateCode: "DXBSCALP",
      affiliateLoginIp: "192.168.32.62",
      referredTraderId: "trader-tenant-alpha-9",
      referredTraderName: "Noah Khan",
      referredAccountLogin: "DX-441092",
      referredTraderIp: "192.168.32.62",
      sharedDeviceFingerprint: "fp_mobile_ios_19b0c7",
      severity: "medium",
      matchedSignals: [
        "Shared residential NAT IP (192.168.32.62) on mobile network",
        "Different KYC jurisdiction & payment rail",
      ],
      commissionAtRiskUsd: 420,
      detectedAt: new Date(Date.now() - 26 * 3_600_000).toISOString(),
      status: "open",
    },
  ],
  withdrawals: [
    {
      id: "AWD-9041",
      affiliateId: "ib-sub-1",
      affiliateName: "Nordic FX Academy",
      affiliateCode: "NORDIC15",
      tier: "gold",
      amountUsd: 4_850,
      method: "USDT (TRC-20)",
      walletOrBank: "TX8f9...k2P4m",
      requestedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
      status: "pending",
      linkedFraudAlertId: "SRF-2026-01",
    },
    {
      id: "AWD-9042",
      affiliateId: "ib-master-1",
      affiliateName: "Apex Quant Media",
      affiliateCode: "APEXVIP",
      tier: "platinum",
      amountUsd: 11_200,
      method: "SEPA Wire",
      walletOrBank: "DE89 •••• 4401",
      requestedAt: new Date(Date.now() - 5 * 3_600_000).toISOString(),
      status: "pending",
    },
    {
      id: "AWD-9043",
      affiliateId: "ib-master-2",
      affiliateName: "FinTok Signals Network",
      affiliateCode: "FINTOK20",
      tier: "gold",
      amountUsd: 3_190,
      method: "USDC (ERC-20)",
      walletOrBank: "0x71C...9A2f",
      requestedAt: new Date(Date.now() - 9 * 3_600_000).toISOString(),
      status: "under_review",
      linkedFraudAlertId: "SRF-2026-02",
    },
    {
      id: "AWD-9044",
      affiliateId: "ib-sub-3",
      affiliateName: "LatAm Prop Collective",
      affiliateCode: "LATAMFX",
      tier: "bronze",
      amountUsd: 1_450,
      method: "Rise Pay",
      walletOrBank: "rise@latamprop.co",
      requestedAt: new Date(Date.now() - 28 * 3_600_000).toISOString(),
      status: "approved",
      decidedBy: "Priya Nair",
      decidedAt: new Date(Date.now() - 20 * 3_600_000).toISOString(),
      decisionNote: "Verified zero self-referral overlap; released on weekly batch.",
    },
  ],
};

const SLOT = "affiliate-ib";
const SERVER_SNAPSHOT = JSON.stringify(DEFAULT_STATE);
const listeners = new Set<() => void>();

let state: AffiliateIbState = loadDemoState(SLOT, ibStateSchema, DEFAULT_STATE) as AffiliateIbState;

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

export function updateIbTierConfig(
  tierId: IbTierId,
  patch: Partial<Omit<IbTierConfig, "id">>,
  actor: string,
): void {
  state = {
    ...state,
    tiers: state.tiers.map((t) => (t.id === tierId ? { ...t, ...patch } : t)),
  };
  recordAudit({
    action: "Updated affiliate IB tier",
    entity: "affiliate-tier",
    entityId: tierId,
    summary: `${actor} updated ${tierId} tier (${patch.model ?? "model unchanged"}, CPA $${patch.cpaUsd ?? "—"}, rev-share ${patch.recurringRevSharePct ?? "—"}%, override ${patch.subIbOverridePct ?? "—"}%)`,
    severity: "info",
    module: "affiliates",
  });
  emitLifecycle({
    entity: { kind: "affiliate", id: tierId },
    name: "affiliate.tier-updated",
    actor: "prop-admin",
    key: `tier:${tierId}:${Date.now()}`,
    payload: { tierId, actor, ...patch },
  });
  emit();
}

export function updateSelfReferralStatus(
  alertId: string,
  status: SelfReferralStatus,
  note: string,
  actor: string,
): void {
  const target = state.fraudAlerts.find((a) => a.id === alertId);
  if (!target) return;
  // Auto-hold pending withdrawals & post clawback note when fraud is confirmed
  const nextWithdrawals =
    status === "confirmed_fraud"
      ? state.withdrawals.map((w) =>
          w.affiliateId === target.affiliateId && w.status === "pending"
            ? {
                ...w,
                status: "held" as const,
                linkedFraudAlertId: alertId,
                decisionNote: `Auto-held due to confirmed self-referral fraud ${alertId} (clawback $${target.commissionAtRiskUsd.toLocaleString()}). ${note}`.trim(),
                decidedAt: new Date().toISOString().slice(0, 10),
                decidedBy: actor,
              }
            : w,
        )
      : status === "cleared"
        ? state.withdrawals.map((w) =>
            w.affiliateId === target.affiliateId && w.linkedFraudAlertId === alertId
              ? { ...w, linkedFraudAlertId: undefined }
              : w,
          )
        : state.withdrawals;
  state = {
    ...state,
    fraudAlerts: state.fraudAlerts.map((a) =>
      a.id === alertId ? { ...a, status, resolutionNote: note.trim() || a.resolutionNote } : a,
    ),
    withdrawals: nextWithdrawals,
  };
  recordAudit({
    action:
      status === "confirmed_fraud"
        ? "Confirmed self-referral fraud & held partner withdrawals"
        : "Updated self-referral fraud alert",
    entity: "affiliate-fraud",
    entityId: alertId,
    summary: `${actor} marked ${alertId} (${target.affiliateName} ↔ ${target.referredTraderName}) as ${status}${
      status === "confirmed_fraud"
        ? ` — clawback $${target.commissionAtRiskUsd.toLocaleString()} & pending withdrawals held`
        : ""
    }. ${note}`,
    severity: status === "confirmed_fraud" ? "critical" : "warning",
    module: "affiliates",
  });
  emit();
}

export function decideAffiliateWithdrawal(
  withdrawalId: string,
  decision: "approved" | "held" | "rejected",
  note: string,
  actor: string,
): void {
  const target = state.withdrawals.find((w) => w.id === withdrawalId);
  if (!target) return;
  state = {
    ...state,
    withdrawals: state.withdrawals.map((w) =>
      w.id === withdrawalId
        ? {
            ...w,
            status: decision,
            decisionNote: note.trim() || `Marked ${decision} by ${actor}`,
            decidedBy: actor,
            decidedAt: new Date().toISOString(),
          }
        : w,
    ),
  };
  recordAudit({
    action: `Affiliate withdrawal ${decision}`,
    entity: "affiliate-withdrawal",
    entityId: withdrawalId,
    summary: `${actor} ${decision} $${target.amountUsd.toLocaleString()} for ${target.affiliateName} (${target.method}). ${note}`,
    severity: decision === "rejected" || decision === "held" ? "warning" : "info",
    module: "affiliates",
  });
  emitLifecycle({
    entity: { kind: "affiliate", id: withdrawalId },
    name: "affiliate.withdrawal-decided",
    actor: "prop-admin",
    key: `aff-wd:${withdrawalId}:${decision}`,
    payload: {
      withdrawalId,
      affiliateId: target.affiliateId,
      affiliateName: target.affiliateName,
      amountUsd: target.amountUsd,
      method: target.method,
      decision,
      note: note.trim() || `Marked ${decision} by ${actor}`,
      actor,
    },
  });
  emit();
}

export function useAffiliateIbState(): AffiliateIbState {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => JSON.stringify(state),
    () => SERVER_SNAPSHOT,
  );
  return JSON.parse(raw) as AffiliateIbState;
}
