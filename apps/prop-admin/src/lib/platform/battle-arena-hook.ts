"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  createInitialBattlesSuiteState,
  ensureTenantArenaConfig,
  ensureTenantBattlesConfig,
  getBattleArenaSnapshot,
  getBattleArenaVersion,
  getBattlesSuiteSnapshot,
  getBattlesSuiteVersion,
  resolveEffectiveArenaPolicy,
  resolveEffectiveBattlesPolicy,
  subscribeBattleArena,
  subscribeBattlesSuite,
  type ArenaAccessRequest,
  type BattleArenaGlobalPolicy,
  type BattleArenaStoreState,
  type BattleEscrowEntry,
  type BattleMatch,
  type BattlesGlobalPolicy,
  type BattlesSuiteStoreState,
  type EffectiveArenaPolicy,
  type EffectiveBattlesPolicy,
  type TenantBattleArenaConfig,
  type TenantBattlesSuiteConfig,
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

const SSR_INITIAL_BATTLES_STATE: BattlesSuiteStoreState = createInitialBattlesSuiteState();

export function usePropBattlesSuiteState(): BattlesSuiteStoreState {
  const version = useSyncExternalStore(
    subscribeBattlesSuite,
    getBattlesSuiteVersion,
    () => -1,
  );
  return useMemo(() => {
    if (version < 0) return SSR_INITIAL_BATTLES_STATE;
    return getBattlesSuiteSnapshot();
  }, [version]);
}

export function usePropBattlesSuite(
  tenantId: string,
  tenantName?: string,
): {
  state: BattlesSuiteStoreState;
  globalPolicy: BattlesGlobalPolicy;
  tenantConfig: TenantBattlesSuiteConfig;
  effectivePolicy: EffectiveBattlesPolicy;
} {
  const state = usePropBattlesSuiteState();
  return useMemo(() => {
    const tenantConfig = ensureTenantBattlesConfig(state, tenantId, tenantName);
    const effectivePolicy = resolveEffectiveBattlesPolicy(state.globalPolicy, tenantConfig);
    return {
      state,
      globalPolicy: state.globalPolicy,
      tenantConfig,
      effectivePolicy,
    };
  }, [state, tenantId, tenantName]);
}
