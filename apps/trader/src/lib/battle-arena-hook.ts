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
  type BattleArenaGlobalPolicy,
  type BattleArenaStoreState,
  type BattleMatch,
  type BattlesGlobalPolicy,
  type BattlesSuiteStoreState,
  type EffectiveArenaPolicy,
  type EffectiveBattlesPolicy,
  type TenantBattleArenaConfig,
  type TenantBattlesSuiteConfig,
} from "@pfaas/platform-core";

const SSR_INITIAL_BATTLES_STATE: BattlesSuiteStoreState = createInitialBattlesSuiteState();

export const TRADER_ARENA_TENANT_ID = "tenant-alpha";
export const TRADER_ARENA_TENANT_NAME = "Alpha Capital";

export function useBattleArenaSnapshot(): BattleArenaStoreState {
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

export function useTraderBattleArena(tenantId = TRADER_ARENA_TENANT_ID): {
  globalPolicy: BattleArenaGlobalPolicy;
  tenantConfig: TenantBattleArenaConfig;
  policy: EffectiveArenaPolicy;
  matches: BattleMatch[];
} {
  const state = useBattleArenaSnapshot();
  return useMemo(() => {
    const tenantConfig = ensureTenantArenaConfig(
      state,
      tenantId,
      TRADER_ARENA_TENANT_NAME,
    );
    const policy = resolveEffectiveArenaPolicy(state.globalPolicy, tenantConfig);
    const matches = state.matches.filter((m) => m.tenantId === tenantId);
    return {
      globalPolicy: state.globalPolicy,
      tenantConfig,
      policy,
      matches,
    };
  }, [state, tenantId]);
}

export function useBattlesSuiteSnapshot(): BattlesSuiteStoreState {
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

export function useTraderBattlesSuite(tenantId = TRADER_ARENA_TENANT_ID): {
  state: BattlesSuiteStoreState;
  globalPolicy: BattlesGlobalPolicy;
  tenantConfig: TenantBattlesSuiteConfig;
  policy: EffectiveBattlesPolicy;
} {
  const state = useBattlesSuiteSnapshot();
  return useMemo(() => {
    const tenantConfig = ensureTenantBattlesConfig(
      state,
      tenantId,
      TRADER_ARENA_TENANT_NAME,
    );
    const policy = resolveEffectiveBattlesPolicy(state.globalPolicy, tenantConfig);
    return {
      state,
      globalPolicy: state.globalPolicy,
      tenantConfig,
      policy,
    };
  }, [state, tenantId]);
}
