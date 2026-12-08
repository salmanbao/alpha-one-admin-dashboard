"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  ensureTenantArenaConfig,
  getBattleArenaSnapshot,
  getBattleArenaVersion,
  resolveEffectiveArenaPolicy,
  subscribeBattleArena,
  type BattleArenaGlobalPolicy,
  type BattleArenaStoreState,
  type BattleMatch,
  type EffectiveArenaPolicy,
  type TenantBattleArenaConfig,
} from "@pfaas/platform-core";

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
