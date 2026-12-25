"use client";

/**
 * Crypto MPC Treasury Store — persisted custody vault balances, rebalance history,
 * and `treasury.*` maker-checker approval handler.
 */

import { useSyncExternalStore } from "react";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";

export interface CustodyVaultRow {
  id: string;
  asset: "USDC" | "USDT" | "BTC" | "ETH";
  chain: "ARB" | "ERC20" | "TRC20" | "SOL";
  provider: "Fireblocks MPC" | "BitGo Custody";
  hotBalanceUsd: number;
  coldReserveUsd: number;
  pendingPayoutsUsd: number;
  targetCoverageRatio: number;
  status: "balanced" | "low_hot_float" | "overfunded";
  lastSweepAtIso: string;
}

export interface TreasurySweepRecord {
  id: string;
  vaultId: string;
  asset: string;
  chain: string;
  direction: "cold_to_hot" | "hot_to_cold";
  amountUsd: number;
  provider: string;
  actor: string;
  reason: string;
  atIso: string;
}

export interface CryptoTreasuryState {
  vaults: CustodyVaultRow[];
  sweeps: TreasurySweepRecord[];
}

const STORAGE_KEY = "pfaas:platform-admin:crypto-treasury:v1";

const BASE_ISO = "2026-12-25T10:00:00.000Z";

const SEED_STATE: CryptoTreasuryState = {
  vaults: [
    { id: "vlt-arb-usdc", asset: "USDC", chain: "ARB", provider: "Fireblocks MPC", hotBalanceUsd: 420_000, coldReserveUsd: 1_850_000, pendingPayoutsUsd: 185_000, targetCoverageRatio: 2.0, status: "balanced", lastSweepAtIso: BASE_ISO },
    { id: "vlt-erc-usdc", asset: "USDC", chain: "ERC20", provider: "Fireblocks MPC", hotBalanceUsd: 310_000, coldReserveUsd: 1_240_000, pendingPayoutsUsd: 140_000, targetCoverageRatio: 2.0, status: "balanced", lastSweepAtIso: BASE_ISO },
    { id: "vlt-trc-usdt", asset: "USDT", chain: "TRC20", provider: "Fireblocks MPC", hotBalanceUsd: 95_000, coldReserveUsd: 920_000, pendingPayoutsUsd: 128_000, targetCoverageRatio: 1.5, status: "low_hot_float", lastSweepAtIso: BASE_ISO },
    { id: "vlt-sol-usdc", asset: "USDC", chain: "SOL", provider: "BitGo Custody", hotBalanceUsd: 265_000, coldReserveUsd: 640_000, pendingPayoutsUsd: 62_000, targetCoverageRatio: 2.0, status: "overfunded", lastSweepAtIso: BASE_ISO },
  ],
  sweeps: [
    {
      id: "swp-seed-1",
      vaultId: "vlt-arb-usdc",
      asset: "USDC",
      chain: "ARB",
      direction: "cold_to_hot",
      amountUsd: 200_000,
      provider: "Fireblocks MPC",
      actor: "Alex Morgan",
      reason: "Morning payout liquidity replenishment",
      atIso: BASE_ISO,
    },
  ],
};

function computeVaultStatus(hot: number, pending: number, target: number): CustodyVaultRow["status"] {
  if (pending <= 0) return hot > 250_000 ? "overfunded" : "balanced";
  const ratio = hot / pending;
  if (ratio < 1.0) return "low_hot_float";
  if (ratio > target * 1.8) return "overfunded";
  return "balanced";
}

function loadState(): CryptoTreasuryState {
  if (typeof window === "undefined") return SEED_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED_STATE;
    const parsed = JSON.parse(raw) as Partial<CryptoTreasuryState>;
    return {
      vaults: Array.isArray(parsed.vaults) && parsed.vaults.length > 0 ? parsed.vaults : SEED_STATE.vaults,
      sweeps: Array.isArray(parsed.sweeps) ? parsed.sweeps : SEED_STATE.sweeps,
    };
  } catch {
    return SEED_STATE;
  }
}

let cached: CryptoTreasuryState = loadState();
const listeners = new Set<() => void>();
let bound = false;

function subscribe(cb: () => void) {
  if (!bound && typeof window !== "undefined") {
    bound = true;
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY || e.key === null) {
        cached = loadState();
        listeners.forEach((l) => l());
      }
    });
  }
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function write(next: CryptoTreasuryState) {
  cached = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  listeners.forEach((l) => l());
}

export function useCryptoTreasury(): CryptoTreasuryState {
  return useSyncExternalStore(
    subscribe,
    () => cached,
    () => SEED_STATE,
  );
}

export function executeTreasurySweep(input: {
  vaultId: string;
  direction: "cold_to_hot" | "hot_to_cold";
  amountUsd: number;
  reason: string;
  actor: string;
}): { ok: boolean; error?: string; vault?: CustodyVaultRow } {
  const amount = Math.round(input.amountUsd);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Enter a positive sweep amount in USD." };
  }
  const target = cached.vaults.find((v) => v.id === input.vaultId);
  if (!target) return { ok: false, error: "Vault not found." };
  if (input.direction === "cold_to_hot" && target.coldReserveUsd < amount) {
    return { ok: false, error: `Insufficient cold reserve ($${target.coldReserveUsd.toLocaleString()} available).` };
  }
  if (input.direction === "hot_to_cold" && target.hotBalanceUsd < amount) {
    return { ok: false, error: `Insufficient hot wallet balance ($${target.hotBalanceUsd.toLocaleString()} available).` };
  }

  const nowIso = new Date().toISOString();
  const nextHot = input.direction === "cold_to_hot" ? target.hotBalanceUsd + amount : target.hotBalanceUsd - amount;
  const nextCold = input.direction === "cold_to_hot" ? target.coldReserveUsd - amount : target.coldReserveUsd + amount;
  const updated: CustodyVaultRow = {
    ...target,
    hotBalanceUsd: nextHot,
    coldReserveUsd: nextCold,
    status: computeVaultStatus(nextHot, target.pendingPayoutsUsd, target.targetCoverageRatio),
    lastSweepAtIso: nowIso,
  };
  const sweep: TreasurySweepRecord = {
    id: `swp-${Date.now().toString(36)}`,
    vaultId: target.id,
    asset: target.asset,
    chain: target.chain,
    direction: input.direction,
    amountUsd: amount,
    provider: target.provider,
    actor: input.actor,
    reason: input.reason.trim() || "Manual liquidity rebalance",
    atIso: nowIso,
  };
  write({
    vaults: cached.vaults.map((v) => (v.id === target.id ? updated : v)),
    sweeps: [sweep, ...cached.sweeps].slice(0, 50),
  });
  recordAudit({
    actor: input.actor,
    action: "treasury.vault_sweep",
    target: `${target.asset} (${target.chain})`,
    severity: amount > 250_000 ? "critical" : "warning",
    detail: `Swept $${amount.toLocaleString()} (${input.direction === "cold_to_hot" ? "Cold to Hot" : "Hot to Cold"}) via ${target.provider}. Reason: ${sweep.reason}`,
  });
  return { ok: true, vault: updated };
}

export function applyTreasuryApproval(
  request: ApprovalRequest,
): { title: string; description: string } | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";
  if (request.actionKey === "treasury.sweep") {
    const vaultId = typeof payload.vaultId === "string" ? payload.vaultId : undefined;
    const direction = payload.direction === "hot_to_cold" ? "hot_to_cold" : "cold_to_hot";
    const amountUsd = typeof payload.amountUsd === "number" ? payload.amountUsd : 0;
    const reason = typeof payload.reason === "string" ? payload.reason : request.detail ?? "Approved treasury sweep";
    if (!vaultId || amountUsd <= 0) return;
    const res = executeTreasurySweep({ vaultId, direction, amountUsd, reason, actor });
    if (!res.ok) return;
    return {
      title: "Treasury sweep executed",
      description: `$${amountUsd.toLocaleString()} swept via ${res.vault?.provider ?? "MPC custody"}.`,
    };
  }
}
