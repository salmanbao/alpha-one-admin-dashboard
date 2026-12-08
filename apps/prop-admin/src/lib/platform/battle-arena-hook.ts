"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  ensureTenantArenaConfig,
  getBattleArenaSnapshot,
  getBattleArenaVersion,
  resolveEffectiveArenaPolicy,
  subscribeBattleArena,
  type ArenaAccessRequest,
  type BattleArenaGlobalPolicy,
  type BattleArenaStoreState,
  type BattleEscrowEntry,
  type BattleMatch,
  type EffectiveArenaPolicy,
  type TenantBattleArenaConfig,
} from "@pfaas/platform-core";

export function usePropBattleArenaState(): BattleArenaStoreState {
  const version = useSyncExternalStore(
    subscribeBattleArena,
    getBattleArenaVersion,
    getBattleArenaVersion,
  );
  return useMemo(() => {
    void version;
    return getBattleArenaSnapshot();
  }, [version]);
}

export function usePropArenaPolicy(tenantId: string, tenantName?: string): {
  globalPolicy: BattleArenaGlobalPolicy;
  tenantConfig: TenantBattleArenaConfig;
  effectivePolicy: EffectiveArenaPolicy;
} {
  const state = usePropBattleArenaState();
  return useMemo(() => {
    const tenantConfig = ensureTenantArenaConfig(state, tenantId, tenantName);
    const effectivePolicy = resolveEffectiveArenaPolicy(state.globalPolicy, tenantConfig);
    return {
      globalPolicy: state.globalPolicy,
      tenantConfig,
      effectivePolicy,
    };
  }, [state, tenantId, tenantName]);
}

export function useTenantBattleMatches(tenantId: string): BattleMatch[] {
  const state = usePropBattleArenaState();
  return useMemo(
    () => state.matches.filter((m) => m.tenantId === tenantId),
    [state, tenantId],
  );
}

export function useTenantBattleEscrow(tenantId: string): BattleEscrowEntry[] {
  const state = usePropBattleArenaState();
  return useMemo(
    () => state.escrowLedger.filter((e) => e.tenantId === tenantId),
    [state, tenantId],
  );
}

export function useFirmArenaAccessRequests(tenantId: string): ArenaAccessRequest[] {
  const state = usePropBattleArenaState();
  return useMemo(
    () => state.accessRequests.filter((r) => r.tenantId === tenantId),
    [state, tenantId],
  );
}
